import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, desc, eq, events, invoices, orders, sql, subscriptions, workspaces } from '@snap5/db';
import { gstBreakdown, PLANS, type CreateOrderInput, type VerifyPaymentInput } from '@snap5/shared';
import { randomBytes } from 'node:crypto';
import { ENV, type Env } from '../config/env';
import { DbService } from '../db/db.module';
import { PermissionService, UUID_RE } from '../permissions/permission.service';
import { RazorpayClient, sign, verifyHmac } from './razorpay';

/** Local-dev stand-in secret used only when no Razorpay keys are configured. */
const DEV_SECRET = 'snap5-dev-payments-only';

@Injectable()
export class BillingService {
  private readonly log = new Logger('Billing');
  private readonly rzp: RazorpayClient | null;

  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.rzp =
      env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET
        ? new RazorpayClient(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET)
        : null;
  }

  get devMode() {
    return !this.rzp && (this.env.NODE_ENV !== 'production' || this.env.DEPLOY_ENV === 'staging');
  }
  private get secret() {
    return this.env.RAZORPAY_KEY_SECRET ?? DEV_SECRET;
  }

  /** Current plan, usage and invoices (owner only). */
  async overview(userId: string, workspaceId: string) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    return this.db.asUser(userId, async (tx) => {
      const [ws] = await tx
        .select({ type: workspaces.type })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      const subs = await tx
        .select({
          id: subscriptions.id,
          planId: subscriptions.planId,
          eventId: subscriptions.eventId,
          storageBytes: subscriptions.storageBytes,
          startsAt: subscriptions.startsAt,
          endsAt: subscriptions.endsAt,
          status: subscriptions.status,
        })
        .from(subscriptions)
        .where(eq(subscriptions.workspaceId, workspaceId))
        .orderBy(desc(subscriptions.endsAt));
      const inv = await tx
        .select({
          id: invoices.id,
          number: invoices.number,
          kind: invoices.kind,
          totalPaise: invoices.totalPaise,
          issuedAt: invoices.issuedAt,
        })
        .from(invoices)
        .where(eq(invoices.workspaceId, workspaceId))
        .orderBy(desc(invoices.issuedAt));
      const [usage] = await DbService.rows<{ b: string }>(
        tx,
        sql`select app.workspace_usage_bytes(${workspaceId}::uuid) as b`,
      );
      const [plan] = await DbService.rows<{
        storage_bytes: string;
        ever_paid: boolean;
        ends_at: string | null;
        created_at: string;
      }>(tx, sql`select * from app.workspace_plan(${workspaceId}::uuid)`);
      return {
        workspaceType: ws!.type,
        plans: PLANS.filter((p) => p.audience === ws!.type),
        subscriptions: subs,
        invoices: inv,
        usedBytes: Number(usage?.b ?? 0),
        paidBytes: Number(plan?.storage_bytes ?? 0),
        everPaid: plan?.ever_paid ?? false,
        trialStartedAt: plan?.created_at ?? null,
        devPayments: this.devMode,
        razorpayKeyId: this.env.RAZORPAY_KEY_ID ?? null,
      };
    });
  }

  /** Owner starts a purchase; the price always comes from our catalog, never the client. */
  async createOrder(userId: string, workspaceId: string, input: CreateOrderInput) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    const plan = PLANS.find((p) => p.id === input.planId);
    if (!plan) throw new BadRequestException('Unknown plan');
    const order = await this.db.asUser(userId, async (tx) => {
      const [ws] = await tx
        .select({ type: workspaces.type })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      if (plan.audience !== ws!.type)
        throw new BadRequestException('That plan is not available for this account');
      if (input.eventId) {
        if (ws!.type !== 'personal')
          throw new BadRequestException('Studio plans are pooled across events');
        const [e] = await tx
          .select({ id: events.id })
          .from(events)
          .where(and(eq(events.id, input.eventId), eq(events.workspaceId, workspaceId)));
        if (!e) throw new NotFoundException();
      }
      const [o] = await tx
        .insert(orders)
        .values({
          workspaceId,
          eventId: input.eventId ?? null,
          planId: plan.id,
          amountPaise: plan.pricePaise,
          createdBy: userId,
        })
        .returning({ id: orders.id, amountPaise: orders.amountPaise });
      return o!;
    });
    let razorpayOrderId: string;
    if (this.rzp) {
      const r = await this.rzp.createOrder(order.amountPaise, order.id, {
        orderId: order.id,
        workspaceId,
      });
      if (r.amount !== order.amountPaise || r.currency !== 'INR')
        throw new ServiceUnavailableException('Payment provider mismatch');
      razorpayOrderId = r.id;
    } else if (this.devMode) {
      razorpayOrderId = `order_dev_${randomBytes(8).toString('hex')}`;
    } else {
      throw new ServiceUnavailableException('Payments are not configured');
    }
    await this.db.asUser(userId, (tx) =>
      tx.update(orders).set({ razorpayOrderId }).where(eq(orders.id, order.id)),
    );
    return {
      orderId: order.id,
      razorpayOrderId,
      amountPaise: order.amountPaise,
      currency: 'INR',
      keyId: this.env.RAZORPAY_KEY_ID ?? null,
      plan: { id: plan.id, name: plan.name },
      devMode: this.devMode,
    };
  }

  /**
   * Checkout callback from the browser. Trust nothing the client sends:
   *  1. the signature must be HMAC(order_id|payment_id, key_secret)
   *  2. the order must be the caller's own
   *  3. (real mode) Razorpay's API must confirm the payment is captured, for
   *     this order, in INR, for exactly our amount
   */
  async verify(userId: string, input: VerifyPaymentInput) {
    if (
      !verifyHmac(
        `${input.razorpay_order_id}|${input.razorpay_payment_id}`,
        input.razorpay_signature,
        this.secret,
      )
    ) {
      throw new BadRequestException('Payment could not be verified');
    }
    const [o] = await this.db.asUser(userId, (tx) =>
      tx.select().from(orders).where(eq(orders.razorpayOrderId, input.razorpay_order_id)),
    );
    if (!o) throw new NotFoundException();
    if (this.rzp) {
      const p = await this.rzp.getPayment(input.razorpay_payment_id);
      if (
        p.order_id !== input.razorpay_order_id ||
        p.amount !== o.amountPaise ||
        p.currency !== 'INR' ||
        p.status !== 'captured'
      ) {
        throw new BadRequestException('Payment could not be verified');
      }
    }
    await this.fulfil(o.id, o.planId, input.razorpay_payment_id, o.amountPaise);
    return { ok: true, orderId: o.id };
  }

  /**
   * Razorpay webhook (no user session). The raw body's HMAC must match the
   * webhook secret; the amount must equal our order amount.
   */
  async webhook(rawBody: Buffer | undefined, signature: string | undefined) {
    const secret = this.env.RAZORPAY_WEBHOOK_SECRET ?? (this.devMode ? DEV_SECRET : undefined);
    if (!rawBody || !signature || !secret || !verifyHmac(rawBody, signature, secret))
      throw new ForbiddenException();
    const evt = JSON.parse(rawBody.toString('utf8')) as {
      event: string;
      payload?: {
        payment?: {
          entity?: {
            id: string;
            order_id: string;
            amount: number;
            currency: string;
            status: string;
          };
        };
      };
    };
    if (evt.event !== 'payment.captured' && evt.event !== 'order.paid')
      return { ignored: evt.event };
    const p = evt.payload?.payment?.entity;
    if (!p || p.currency !== 'INR') return { ignored: 'no payment' };
    const [o] = await this.db.asAnonymous((tx) =>
      DbService.rows<{ id: string; plan_id: string; amount_paise: number }>(
        tx,
        sql`select * from app.order_by_razorpay_id(${p.order_id})`,
      ),
    );
    if (!o) return { ignored: 'unknown order' };
    if (p.amount !== o.amount_paise) {
      this.log.error(`webhook amount mismatch for order ${o.id}`);
      throw new BadRequestException('Amount mismatch');
    }
    await this.fulfil(o.id, o.plan_id, p.id, p.amount);
    return { ok: true };
  }

  /**
   * Grant the plan via app.fulfill_order() — idempotent and amount-checked in
   * the database. Storage and period come from OUR catalog, never the payload.
   */
  private async fulfil(orderId: string, planId: string, paymentId: string, amount: number) {
    const plan = PLANS.find((p) => p.id === planId);
    if (!plan) throw new BadRequestException('Unknown plan');
    await this.db.asAnonymous(async (tx) => {
      const [buyer] = await DbService.rows<{
        workspace_name: string;
        workspace_type: string;
        gstin: string | null;
        event_title: string | null;
      }>(tx, sql`select * from app.order_buyer(${orderId}::uuid)`);
      if (!buyer) throw new NotFoundException();
      const studio = buyer.workspace_type === 'studio';
      const tax = gstBreakdown(amount, this.env.SELLER_STATE_CODE, studio ? buyer.gstin : null);
      const invoice = {
        kind: studio ? 'tax_invoice' : 'receipt',
        buyerName: buyer.workspace_name,
        buyerGstin: studio ? (buyer.gstin ?? '') : '',
        description: `${plan.name} plan — ${plan.storageGb >= 1024 ? `${plan.storageGb / 1024} TB` : `${plan.storageGb} GB`} for ${plan.months} months${buyer.event_title ? ` (${buyer.event_title})` : ''}`,
        ...tax,
      };
      await tx.execute(
        sql`select app.fulfill_order(${orderId}::uuid, ${paymentId}, ${amount}, ${plan.storageGb * 1024 ** 3}, ${plan.months}, ${JSON.stringify(invoice)}::jsonb)`,
      );
    });
  }

  /** Dev only (no Razorpay keys, not production): simulate a successful checkout. */
  async simulatePaid(userId: string, orderId: string) {
    if (!this.devMode) throw new NotFoundException();
    if (!UUID_RE.test(orderId)) throw new NotFoundException();
    const [o] = await this.db.asUser(userId, (tx) =>
      tx.select().from(orders).where(eq(orders.id, orderId)),
    );
    if (!o?.razorpayOrderId) throw new NotFoundException();
    const paymentId = `pay_dev_${randomBytes(8).toString('hex')}`;
    return this.verify(userId, {
      razorpay_order_id: o.razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: sign(`${o.razorpayOrderId}|${paymentId}`, DEV_SECRET),
    });
  }

  async invoice(userId: string, invoiceId: string) {
    if (!UUID_RE.test(invoiceId)) throw new NotFoundException();
    const [inv] = await this.db.asUser(userId, (tx) =>
      tx.select().from(invoices).where(eq(invoices.id, invoiceId)),
    );
    if (!inv) throw new NotFoundException(); // RLS: owner only
    return {
      ...inv,
      seller: {
        name: this.env.SELLER_NAME,
        gstin: this.env.SELLER_GSTIN ?? null,
        address: this.env.SELLER_ADDRESS,
        stateCode: this.env.SELLER_STATE_CODE,
      },
      sac: '998315',
    };
  }
}
