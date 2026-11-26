import { EVENT_TYPE_CONFIG, PLANS, formatInr, type EventType } from '@snap5/shared';
import {
  Bell,
  CalendarDays,
  FolderOpen,
  Images,
  LayoutGrid,
  Plus,
  Settings,
  Shield,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Studio dashboard preview', robots: { index: false } };

// Illustrative preview data (wired to the API in Sprint 2).
const EVENTS: {
  title: string;
  client: string;
  type: EventType;
  date: string;
  photos: number;
  guests: number;
  status: 'Delivered' | 'Uploading' | 'Draft';
}[] = [
  {
    title: 'Riya & Kabir',
    client: 'Riya Malhotra',
    type: 'wedding',
    date: '14 Feb',
    photos: 2840,
    guests: 214,
    status: 'Delivered',
  },
  {
    title: 'Northwind Offsite',
    client: 'Northwind Pvt Ltd',
    type: 'corporate',
    date: '18 Jan',
    photos: 1320,
    guests: 160,
    status: 'Delivered',
  },
  {
    title: 'Iyer Family Diwali',
    client: 'Lakshmi Iyer',
    type: 'festival',
    date: '1 Nov',
    photos: 390,
    guests: 26,
    status: 'Uploading',
  },
  {
    title: "Aarav's 5th",
    client: 'Neha Sharma',
    type: 'birthday',
    date: '2 Mar',
    photos: 412,
    guests: 38,
    status: 'Delivered',
  },
  {
    title: 'Annual Day 2026',
    client: 'Greenwood High',
    type: 'school',
    date: '20 Dec',
    photos: 1875,
    guests: 420,
    status: 'Draft',
  },
  {
    title: 'Reunion Night',
    client: 'Batch of 2016',
    type: 'custom',
    date: '9 Aug',
    photos: 720,
    guests: 64,
    status: 'Delivered',
  },
];

export default async function DashboardPage() {
  const t = await getTranslations('studio');
  const plan = PLANS.find((p) => p.audience === 'studio')!;
  const usedGb = 612;
  const pct = Math.round((usedGb / plan.storageGb) * 100);
  const nav = [
    { icon: LayoutGrid, label: 'Events', active: true },
    { icon: UserRound, label: t('clients') },
    { icon: Users, label: t('team') },
    { icon: Shield, label: t('plan') },
    { icon: Trash2, label: 'Trash' },
    { icon: Settings, label: 'Branding' },
  ];

  return (
    <div className="flex min-h-screen bg-[#f6f3ee]">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-ink/5 bg-ink p-5 text-ivory md:flex">
        <Logo light />
        <div className="mt-8 rounded-2xl bg-white/5 p-3">
          <p className="text-xs text-ivory/50">{t('workspace')}</p>
          <p className="font-medium">Lumen Studio</p>
        </div>
        <nav className="mt-6 space-y-1">
          {nav.map(({ icon: Icon, label, active }) => (
            <span
              key={label}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm',
                active ? 'bg-white/10 text-white' : 'text-ivory/60',
              )}
            >
              <Icon className="h-4 w-4" /> {label}
            </span>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl bg-gradient-to-br from-gold/25 to-transparent p-4 text-sm">
          <p className="font-medium">
            {t('plan')} · {plan.storageGb / 1024} TB
          </p>
          <p className="mt-1 text-ivory/60">Renews in 214 days</p>
        </div>
      </aside>

      <main className="flex-1 p-6 lg:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-ink/50">Good evening, Arjun</p>
            <h1 className="font-display text-4xl font-medium tracking-tight">Your events</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
              Preview data
            </span>
            <button
              className="grid h-10 w-10 place-items-center rounded-full bg-white shadow-sm"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
            </button>
            <Button>
              <Plus className="h-4 w-4" /> New event
            </Button>
          </div>
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-4">
          <div className="flex items-center gap-5 rounded-3xl bg-white p-6 shadow-sm lg:col-span-2">
            <div className="relative h-24 w-24 shrink-0">
              <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="#0c0a0912" strokeWidth="3.5" />
                <circle
                  cx="18"
                  cy="18"
                  r="15.5"
                  fill="none"
                  stroke="url(#g)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(pct / 100) * 97.4} 97.4`}
                />
                <defs>
                  <linearGradient id="g">
                    <stop offset="0" stopColor="#e8d3a2" />
                    <stop offset="1" stopColor="#9c7a3a" />
                  </linearGradient>
                </defs>
              </svg>
              <span className="absolute inset-0 grid place-items-center font-display text-xl">
                {pct}%
              </span>
            </div>
            <div>
              <p className="text-sm text-ink/50">{t('plan')} storage (pooled)</p>
              <p className="mt-1 font-display text-3xl">
                {usedGb} GB <span className="text-base text-ink/40">/ 1 TB</span>
              </p>
              <p className="mt-1 text-sm text-ink/50">
                {formatInr(plan.pricePaise)} / year · originals only count
              </p>
            </div>
          </div>
          {[
            { icon: CalendarDays, label: 'Active events', value: '6' },
            { icon: Images, label: 'Photos delivered', value: '7,557' },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="rounded-3xl bg-white p-6 shadow-sm">
              <Icon className="h-5 w-5 text-gold-dark" />
              <p className="mt-4 font-display text-3xl">{value}</p>
              <p className="text-sm text-ink/50">{label}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <Bell className="h-4 w-4" /> “Reunion Night” hosting ends in 7 days. Extend now or it
          moves to read-only grace.
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {EVENTS.map((e) => {
            const cfg = EVENT_TYPE_CONFIG[e.type];
            return (
              <Link
                key={e.title}
                href={`/demo/${e.type}`}
                className="group overflow-hidden rounded-3xl bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lift"
              >
                <div
                  className={cn(
                    'relative isolate h-40 overflow-hidden',
                    cfg.theme.dark ? 'text-white' : 'text-ink',
                  )}
                >
                  <EventBackground
                    type={e.type}
                    className="transition-transform duration-1000 group-hover:scale-110"
                  />
                  <span
                    className={cn(
                      'absolute left-4 top-4 rounded-full px-2.5 py-1 text-xs',
                      cfg.theme.dark ? 'glass' : 'glass-light',
                    )}
                  >
                    {cfg.emoji} {cfg.label}
                  </span>
                  <span
                    className={cn(
                      'absolute right-4 top-4 rounded-full px-2.5 py-1 text-xs font-medium',
                      e.status === 'Delivered'
                        ? 'bg-emerald-500 text-white'
                        : e.status === 'Uploading'
                          ? 'bg-sky-500 text-white'
                          : 'bg-white text-ink',
                    )}
                  >
                    {e.status}
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-display text-xl">{e.title}</h3>
                      <p className="text-sm text-ink/50">
                        {t('host')}: {e.client}
                      </p>
                    </div>
                    <span className="text-sm text-ink/40">{e.date}</span>
                  </div>
                  <div className="mt-4 flex items-center gap-4 text-sm text-ink/60">
                    <span className="inline-flex items-center gap-1.5">
                      <FolderOpen className="h-4 w-4" /> {e.photos.toLocaleString('en-IN')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-4 w-4" /> {e.guests} {t('guests').toLowerCase()}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}
