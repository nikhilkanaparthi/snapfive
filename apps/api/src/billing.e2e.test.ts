/** Sprint 5 end-to-end: plans + Razorpay verification, invoices, ZIP downloads, lifecycle access. */
import { eq, eventMembers, events, photos, zipExports } from '@snap5/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sign } from './billing/razorpay';
import { DB_HANDLE, type DbHandle } from './db/db.module';
import { createTestApp, type TestApp } from './test/test-app';

let t: TestApp;
let raw: DbHandle['db'];
const owner = { uid: 'bo', phone: '+919840000001' };
const staff = { uid: 'bs', phone: '+919840000002' };
const guest = { uid: 'bg', phone: '+919840000003' };
const guestDl = { uid: 'bd', phone: '+919840000004' };
const outsider = { uid: 'bx', phone: '+919840000009' };
let ws: string;
let ev: string;
let album: string;
const DEV = 'snap5-dev-payments-only';

const uid = async (who: object) =>
  (
    await t
      .http()
      .get('/me')
      .set(t.as(who as never))
      .expect(200)
  ).body.user.id as string;

beforeAll(async () => {
  t = await createTestApp();
  raw = t.app.get<DbHandle>(DB_HANDLE).db;
  ws = (
    await t
      .http()
      .post('/workspaces')
      .set(t.as(owner))
      .send({ type: 'studio', name: 'Bill Studio', phone: owner.phone, gstin: '29AAPFU0939F1ZV' })
      .expect(201)
  ).body.id;
  const si = await t
    .http()
    .post(`/workspaces/${ws}/staff-invites`)
    .set(t.as(owner))
    .send({ phone: staff.phone })
    .expect(201);
  await t
    .http()
    .post('/staff-invites/accept')
    .set(t.as(staff))
    .send({ token: si.body.link.split('#token=')[1] })
    .expect(201);
  ev = (
    await t
      .http()
      .post(`/workspaces/${ws}/events`)
      .set(t.as(owner))
      .send({ type: 'wedding', title: 'Billing Wedding' })
      .expect(201)
  ).body.id;
  album = (await t.http().get(`/events/${ev}`).set(t.as(owner)).expect(200)).body.albums[0].id;
  for (const [who, dl] of [
    [guest, false],
    [guestDl, true],
  ] as const)
    await raw.insert(eventMembers).values({
      eventId: ev,
      workspaceId: ws,
      userId: await uid(who),
      role: 'viewer',
      canDownload: dl,
    });
  const up = await t
    .http()
    .post(`/events/${ev}/uploads`)
    .set(t.as(owner))
    .send({ albumId: album, filename: 'a.jpg', size: 2000, contentType: 'image/jpeg' })
    .expect(201);
  await t
    .http()
    .post(`/uploads/${up.body.photoId}/complete`)
    .set(t.as(owner))
    .send({ uploadId: up.body.uploadId, parts: [{ PartNumber: 1, ETag: 'e' }] })
    .expect(201);
  await raw.update(photos).set({ status: 'ready' }).where(eq(photos.id, up.body.photoId));
});
afterAll(() => t?.app.close());

describe('plans & payments', () => {
  let order: { orderId: string; razorpayOrderId: string; amountPaise: number };
  it('billing is owner-only', async () => {
    await t.http().get(`/workspaces/${ws}/billing`).set(t.as(staff)).expect(403);
    await t
      .http()
      .post(`/workspaces/${ws}/orders`)
      .set(t.as(staff))
      .send({ planId: 'studio-1t-12m' })
      .expect(403);
    const r = await t.http().get(`/workspaces/${ws}/billing`).set(t.as(owner)).expect(200);
    expect(r.body.plans.map((p: { id: string }) => p.id)).toEqual(['studio-1t-12m']);
    expect(r.body.devPayments).toBe(true);
  });
  it('the price comes from our catalog; the client cannot set it or pick the wrong audience', async () => {
    await t
      .http()
      .post(`/workspaces/${ws}/orders`)
      .set(t.as(owner))
      .send({ planId: 'studio-1t-12m', amountPaise: 100 })
      .expect(400);
    await t
      .http()
      .post(`/workspaces/${ws}/orders`)
      .set(t.as(owner))
      .send({ planId: 'event-25g-6m' })
      .expect(400);
    const r = await t
      .http()
      .post(`/workspaces/${ws}/orders`)
      .set(t.as(owner))
      .send({ planId: 'studio-1t-12m' })
      .expect(201);
    expect(r.body.amountPaise).toBe(1_499_900);
    order = r.body;
  });
  it('rejects a forged checkout signature', async () => {
    await t
      .http()
      .post('/payments/verify')
      .set(t.as(owner))
      .send({
        razorpay_order_id: order.razorpayOrderId,
        razorpay_payment_id: 'pay_x1',
        razorpay_signature: 'a'.repeat(64),
      })
      .expect(400);
    // signed with the wrong secret
    await t
      .http()
      .post('/payments/verify')
      .set(t.as(owner))
      .send({
        razorpay_order_id: order.razorpayOrderId,
        razorpay_payment_id: 'pay_x1',
        razorpay_signature: sign(`${order.razorpayOrderId}|pay_x1`, 'attacker'),
      })
      .expect(400);
  });
  it('a valid checkout grants the plan and a GST tax invoice; replays are harmless', async () => {
    const body = {
      razorpay_order_id: order.razorpayOrderId,
      razorpay_payment_id: 'pay_ok1',
      razorpay_signature: sign(`${order.razorpayOrderId}|pay_ok1`, DEV),
    };
    await t.http().post('/payments/verify').set(t.as(owner)).send(body).expect(201);
    await t.http().post('/payments/verify').set(t.as(owner)).send(body).expect(201);
    const b = await t.http().get(`/workspaces/${ws}/billing`).set(t.as(owner)).expect(200);
    expect(b.body.subscriptions).toHaveLength(1);
    expect(b.body.paidBytes).toBe(1024 ** 4);
    expect(b.body.invoices).toHaveLength(1);
    const inv = await t
      .http()
      .get(`/invoices/${b.body.invoices[0].id}`)
      .set(t.as(owner))
      .expect(200);
    expect(inv.body).toMatchObject({
      kind: 'tax_invoice',
      buyerGstin: '29AAPFU0939F1ZV',
      totalPaise: 1_499_900,
      igstPaise: 0,
      sac: '998315',
    });
    expect(inv.body.taxablePaise + inv.body.cgstPaise + inv.body.sgstPaise).toBe(1_499_900);
    await t.http().get(`/invoices/${b.body.invoices[0].id}`).set(t.as(staff)).expect(404);
  });
  it('webhooks need a valid HMAC over the raw body and the exact amount', async () => {
    const o = (
      await t
        .http()
        .post(`/workspaces/${ws}/orders`)
        .set(t.as(owner))
        .send({ planId: 'studio-1t-12m' })
        .expect(201)
    ).body;
    const payload = (amount: number) =>
      JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_wh1',
              order_id: o.razorpayOrderId,
              amount,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      });
    const hook = (body: string, sig: string) =>
      t
        .http()
        .post('/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-signature', sig)
        .send(body);
    await hook(payload(o.amountPaise), 'b'.repeat(64)).expect(403);
    await hook(payload(100), sign(payload(100), DEV)).expect(400);
    await hook(payload(o.amountPaise), sign(payload(o.amountPaise), DEV)).expect(200);
    await hook(payload(o.amountPaise), sign(payload(o.amountPaise), DEV)).expect(200); // retry: idempotent
    const b = await t.http().get(`/workspaces/${ws}/billing`).set(t.as(owner)).expect(200);
    expect(b.body.subscriptions).toHaveLength(2);
    // renewal stacks on top of the first plan
    const [later, first] = b.body.subscriptions;
    expect(Date.parse(later.startsAt)).toBe(Date.parse(first.endsAt));
  });
  it("a staff member cannot verify the owner's order", async () => {
    const o = (
      await t
        .http()
        .post(`/workspaces/${ws}/orders`)
        .set(t.as(owner))
        .send({ planId: 'studio-1t-12m' })
        .expect(201)
    ).body;
    await t
      .http()
      .post('/payments/verify')
      .set(t.as(staff))
      .send({
        razorpay_order_id: o.razorpayOrderId,
        razorpay_payment_id: 'pay_s1',
        razorpay_signature: sign(`${o.razorpayOrderId}|pay_s1`, DEV),
      })
      .expect(404);
  });
});

describe('ZIP downloads', () => {
  let exportId: string;
  it('guests without permission cannot; guests with permission get web-size, no step-up', async () => {
    await t.http().post(`/events/${ev}/downloads`).set(t.as(guest)).send({}).expect(403);
    const r = await t
      .http()
      .post(`/events/${ev}/downloads`)
      .set(t.as({ ...guestDl, signedInAgo: 3600 }))
      .send({ albumId: album })
      .expect(201);
    expect(r.body).toMatchObject({ quality: 'web', photoCount: 1, status: 'queued' });
    expect(t.queue.jobs.at(-1)).toMatchObject({
      queue: 'zip-build',
      data: { exportId: r.body.id },
    });
    exportId = r.body.id;
  });
  it('whole-event originals need a recent sign-in', async () => {
    const stale = await t
      .http()
      .post(`/events/${ev}/downloads`)
      .set(t.as({ ...owner, signedInAgo: 900 }))
      .send({})
      .expect(401);
    expect(stale.body.code).toBe('recent_auth_required');
    const r = await t.http().post(`/events/${ev}/downloads`).set(t.as(owner)).send({}).expect(201);
    expect(r.body.quality).toBe('original');
  });
  it('links belong to the requester only', async () => {
    await t.http().get(`/downloads/${exportId}`).set(t.as(owner)).expect(404);
    await t.http().get(`/downloads/${exportId}`).set(t.as(outsider)).expect(404);
    const q = await t.http().get(`/downloads/${exportId}`).set(t.as(guestDl)).expect(200);
    expect(q.body).toMatchObject({ status: 'queued', parts: [] });
    await raw
      .update(zipExports)
      .set({
        status: 'ready',
        parts: [{ key: `tenants/${ws}/events/${ev}/zip/x_part1.zip`, bytes: 10, count: 1 }],
      })
      .where(eq(zipExports.id, exportId));
    const ready = await t.http().get(`/downloads/${exportId}`).set(t.as(guestDl)).expect(200);
    expect(ready.body.parts[0].url).toContain('/zip/');
  });
  it('a revoked guest can no longer fetch their ZIP links', async () => {
    await raw
      .update(eventMembers)
      .set({ revokedAt: new Date() })
      .where(eq(eventMembers.userId, await uid(guestDl)));
    await t.http().get(`/downloads/${exportId}`).set(t.as(guestDl)).expect(404);
  });
  it('expired exports hand out no links', async () => {
    const r = await t
      .http()
      .post(`/events/${ev}/downloads`)
      .set(t.as(owner))
      .send({ albumId: album })
      .expect(201);
    await raw
      .update(zipExports)
      .set({
        status: 'ready',
        parts: [{ key: 'k', bytes: 1, count: 1 }],
        expiresAt: new Date(Date.now() - 1000),
      })
      .where(eq(zipExports.id, r.body.id));
    const g = await t.http().get(`/downloads/${r.body.id}`).set(t.as(owner)).expect(200);
    expect(g.body).toMatchObject({ status: 'expired', parts: [] });
  });
});

describe('lifecycle access', () => {
  it('grace is read-only; archived hides the event from everyone but the owner', async () => {
    await raw.update(events).set({ status: 'grace' }).where(eq(events.id, ev));
    await t.http().get(`/events/${ev}`).set(t.as(staff)).expect(200);
    await t
      .http()
      .post(`/events/${ev}/uploads`)
      .set(t.as(owner))
      .send({ albumId: album, filename: 'b.jpg', size: 10, contentType: 'image/jpeg' })
      .expect(409);
    await raw.update(events).set({ status: 'archived' }).where(eq(events.id, ev));
    await t.http().get(`/events/${ev}`).set(t.as(staff)).expect(404);
    await t.http().get(`/events/${ev}`).set(t.as(guest)).expect(404);
    await t.http().get(`/events/${ev}`).set(t.as(owner)).expect(200);
  });
});
