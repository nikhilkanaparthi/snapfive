'use client';

import { EVENT_TYPE_CONFIG } from '@snap5/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, FolderOpen, Images, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { EventBackground } from '@/components/backgrounds/event-background';
import { NewEventDialog } from '@/components/events/new-event-dialog';
import { Button } from '@/components/ui/button';
import { api, formatBytes, type EventSummary, type Quota } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useStudio } from './shell';

export default function DashboardPage() {
  const t = useTranslations('studio');
  const { workspace } = useStudio();
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['events', workspace.id],
    queryFn: () =>
      api<{ events: EventSummary[]; quota: Quota }>(`/workspaces/${workspace.id}/events`),
  });
  const quota = data?.quota;
  const pct = quota ? Math.min(100, Math.round((quota.usedBytes / quota.limitBytes) * 100)) : 0;
  const photos = data?.events.reduce((n, e) => n + e.photoCount, 0) ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl font-medium tracking-tight">Your events</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> New event
        </Button>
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
              {quota ? formatBytes(quota.usedBytes) : '—'}{' '}
              <span className="text-base text-ink/40">
                / {quota ? formatBytes(quota.limitBytes) : '—'}
              </span>
            </p>
            <p className="mt-1 text-sm text-ink/50">Original photos count towards storage</p>
          </div>
        </div>
        <Stat
          icon={CalendarDays}
          label="Active events"
          value={String(data?.events.length ?? '—')}
        />
        <Stat icon={Images} label="Photos" value={data ? photos.toLocaleString('en-IN') : '—'} />
      </div>

      {isLoading ? (
        <Loader2 className="mt-10 h-6 w-6 animate-spin text-gold-dark" />
      ) : data && data.events.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-ink/15 p-12 text-center">
          <p className="font-display text-3xl">Create your first event</p>
          <p className="mt-2 text-ink/60">Albums are set up for you based on the event type.</p>
          <Button className="mt-6" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New event
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 pb-24 sm:grid-cols-2 xl:grid-cols-3">
          {data?.events.map((e) => {
            const cfg = EVENT_TYPE_CONFIG[e.type];
            return (
              <Link
                key={e.id}
                href={`/events/${e.id}`}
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
                  {e.status !== 'active' && (
                    <span className="absolute right-4 top-4 rounded-full bg-amber-400 px-2.5 py-1 text-xs font-medium text-ink">
                      Read-only
                    </span>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-xl">{e.title}</h3>
                      <p className="truncate text-sm text-ink/50">
                        {e.clientName ? `${t('host')}: ${e.clientName}` : 'No client yet'}
                      </p>
                    </div>
                    {e.eventDate && (
                      <span className="shrink-0 text-sm text-ink/40">
                        {new Date(e.eventDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-center gap-4 text-sm text-ink/60">
                    <span className="inline-flex items-center gap-1.5">
                      <Images className="h-4 w-4" /> {e.photoCount.toLocaleString('en-IN')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <FolderOpen className="h-4 w-4" /> {e.albumCount} albums
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {creating && (
        <NewEventDialog
          workspaceId={workspace.id}
          studio={workspace.type === 'studio'}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Images; label: string; value: string }) {
  return (
    <div className="rounded-3xl bg-white p-6 shadow-sm">
      <Icon className="h-5 w-5 text-gold-dark" />
      <p className="mt-4 font-display text-3xl">{value}</p>
      <p className="text-sm text-ink/50">{label}</p>
    </div>
  );
}
