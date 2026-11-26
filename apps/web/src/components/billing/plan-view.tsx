'use client';

import { APP_NAME, formatInr, GRACE_DAYS, TRIAL_DAYS, type PlanConfig } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FileText, Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, formatBytes } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Billing {
  workspaceType: 'studio' | 'personal';
  plans: PlanConfig[];
  subscriptions: {
    id: string;
    planId: string;
    eventId: string | null;
    storageBytes: number;
    startsAt: string;
    endsAt: string;
    status: string;
  }[];
  invoices: { id: string; number: string; kind: string; totalPaise: number; issuedAt: string }[];
  usedBytes: number;
  paidBytes: number;
  everPaid: boolean;
  trialStartedAt: string | null;
  devPayments: boolean;
  razorpayKeyId: string | null;
}
interface OrderResp {
  orderId: string;
  razorpayOrderId: string;
  amountPaise: number;
  keyId: string | null;
  plan: { id: string; name: string };
  devMode: boolean;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Razorpay'));
    document.body.appendChild(s);
  });
}

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

export function PlanView({ workspaceId, eventId }: { workspaceId: string; eventId?: string }) {
  const qc = useQueryClient();
  const key = ['billing', workspaceId];
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api<Billing>(`/workspaces/${workspaceId}/billing`),
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const buy = useMutation({
    mutationFn: async (planId: string) => {
      const o = await api<OrderResp>(`/workspaces/${workspaceId}/orders`, {
        method: 'POST',
        body: { planId, ...(eventId ? { eventId } : {}) },
      });
      if (o.devMode) {
        if (
          !window.confirm(
            `Dev mode (no Razorpay keys): simulate paying ${formatInr(o.amountPaise)} for ${o.plan.name}?`,
          )
        )
          return;
        await api(`/dev/orders/${o.orderId}/simulate-paid`, { method: 'POST' });
        return;
      }
      await loadCheckout();
      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: o.keyId,
          amount: o.amountPaise,
          currency: 'INR',
          order_id: o.razorpayOrderId,
          name: APP_NAME,
          description: `${o.plan.name} plan`,
          theme: { color: '#c9a45c' },
          handler: async (resp: Record<string, string>) => {
            try {
              // The server re-verifies the signature and the payment with Razorpay.
              await api('/payments/verify', { method: 'POST', body: resp });
              resolve();
            } catch (e) {
              reject(e);
            }
          },
          modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
        });
        rzp.open();
      });
    },
    onSuccess: () => {
      setMsg({ ok: true, text: 'Payment received — your plan is active.' });
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['events', workspaceId] });
    },
    onError: (e) =>
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : (e as Error).message }),
  });

  if (isLoading || !data) return <Loader2 className="h-6 w-6 animate-spin text-gold-dark" />;
  const current = data.subscriptions.find((s) => s.status === 'active' || s.status === 'grace');
  const latestEnd = data.subscriptions.length
    ? data.subscriptions
        .map((s) => s.endsAt)
        .sort()
        .at(-1)!
    : null;
  const trialEnds = data.trialStartedAt
    ? new Date(Date.parse(data.trialStartedAt) + TRIAL_DAYS * 86_400_000)
    : null;
  const limit =
    data.paidBytes || (!data.everPaid && trialEnds && trialEnds > new Date() ? 2 * 1024 ** 3 : 0);
  const pct = limit ? Math.min(100, Math.round((data.usedBytes / limit) * 100)) : 100;
  const label = data.workspaceType === 'studio' ? 'Studio plan' : 'Event plan';

  return (
    <div className="pb-24">
      <h1 className="font-display text-4xl font-medium tracking-tight">{label}</h1>
      <p className="mt-2 text-ink/60">
        Prepaid storage for a fixed period. Reminders 30, 7 and 1 day before it ends, then{' '}
        {GRACE_DAYS} days read-only before archiving.
      </p>

      <section className="mt-8 grid gap-4 lg:grid-cols-3">
        <div className="rounded-3xl bg-ink p-6 text-ivory lg:col-span-2">
          <p className="text-xs uppercase tracking-[0.18em] text-gold-light">Current</p>
          {current ? (
            <>
              <p className="mt-2 font-display text-3xl">
                {data.plans.find((p) => p.id === current.planId)?.name ?? current.planId}
              </p>
              <p className="mt-1 text-ivory/70">
                {current.status === 'grace' ? 'Read-only since' : 'Active until'}{' '}
                {fmtDate(latestEnd!)}
              </p>
            </>
          ) : !data.everPaid && trialEnds && trialEnds > new Date() ? (
            <>
              <p className="mt-2 font-display text-3xl">Free trial</p>
              <p className="mt-1 text-ivory/70">2 GB until {fmtDate(trialEnds.toISOString())}</p>
            </>
          ) : (
            <>
              <p className="mt-2 font-display text-3xl">No active plan</p>
              <p className="mt-1 text-ivory/70">Choose a plan to keep uploading and sharing.</p>
            </>
          )}
          <div className="mt-6">
            <div className="flex justify-between text-sm text-ivory/70">
              <span>{formatBytes(data.usedBytes)} used</span>
              <span>{limit ? formatBytes(limit) : '—'}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className={cn('h-full rounded-full', pct > 90 ? 'bg-rose-400' : 'bg-gold')}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
        <div className="rounded-3xl bg-white p-6 shadow-sm">
          <p className="flex items-center gap-2 font-medium">
            <FileText className="h-4 w-4 text-gold-dark" />{' '}
            {data.workspaceType === 'studio' ? 'Tax invoices' : 'Receipts'}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {data.invoices.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/invoices/${i.id}`}
                  className="flex justify-between hover:text-gold-dark"
                >
                  <span>{i.number}</span>
                  <span className="text-ink/50">{formatInr(i.totalPaise)}</span>
                </Link>
              </li>
            ))}
            {!data.invoices.length && <li className="text-ink/50">None yet.</li>}
          </ul>
        </div>
      </section>

      <section className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {data.plans.map((p) => (
          <div
            key={p.id}
            className={cn(
              'flex flex-col rounded-[1.75rem] border bg-white p-7',
              p.featured ? 'border-gold shadow-lift' : 'border-ink/10',
            )}
          >
            <p className="font-display text-3xl">{p.name}</p>
            <p className="mt-4 font-display text-5xl">{formatInr(p.pricePaise)}</p>
            <p className="text-sm text-ink/60">
              {p.storageGb >= 1024 ? `${p.storageGb / 1024} TB` : `${p.storageGb} GB`} · {p.months}{' '}
              months · incl. GST
            </p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {p.highlights.map((h) => (
                <li key={h} className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-gold" /> {h}
                </li>
              ))}
            </ul>
            <Button
              className="mt-6"
              variant={p.featured ? 'gold' : 'primary'}
              onClick={() => {
                setMsg(null);
                buy.mutate(p.id);
              }}
              disabled={buy.isPending}
            >
              {buy.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> {current ? 'Renew / extend' : 'Buy'}
                </>
              )}
            </Button>
          </div>
        ))}
      </section>
      {data.devPayments && (
        <p className="mt-4 text-xs text-amber-700">
          Dev mode: no Razorpay keys configured, so purchases are simulated locally.
        </p>
      )}
      {msg && (
        <p
          role="status"
          className={cn('mt-4 text-sm', msg.ok ? 'text-emerald-700' : 'text-rose-600')}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
