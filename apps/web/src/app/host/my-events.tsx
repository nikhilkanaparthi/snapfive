'use client';

import { EVENT_TYPE_CONFIG, EVENT_TYPES } from '@snap5/shared';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Sparkles,
  ArrowRight,
  Eye,
  Images,
  Loader2,
  LogOut,
  Mail,
  Phone,
  Plus,
  Trash2,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useAuth, useMe } from '@/components/auth/auth-provider';
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { NewEventDialog } from '@/components/events/new-event-dialog';
import { Button } from '@/components/ui/button';
import { api, formatBytes, type EventSummary, type Quota } from '@/lib/api';

/** Signed-in home for a personal account ("I'm sharing my own event"). */
export function MyEvents() {
  return (
    <RequireAuth>
      <Loader />
    </RequireAuth>
  );
}

function Loader() {
  const { data: me, isLoading } = useMe();
  const router = useRouter();
  const personal = me?.workspaces.find((w) => w.type === 'personal');
  useEffect(() => {
    if (!me || personal) return;
    // Studio people belong on the studio dashboard; new people finish onboarding.
    router.replace(
      me.workspaces.some((w) => w.type === 'studio') ? '/dashboard' : '/onboarding?as=personal',
    );
  }, [me, personal, router]);
  if (isLoading || !me || !personal) return <FullPageSpinner />;
  return (
    <Home
      workspaceId={personal.id}
      name={me.user.displayName ?? personal.name}
      phone={me.user.phone}
      email={me.user.email}
    />
  );
}

function Home({
  workspaceId,
  name,
  phone,
  email,
}: {
  workspaceId: string;
  name: string;
  phone: string | null;
  email: string | null;
}) {
  const t = useTranslations('host');
  const p = useTranslations('personal');
  const ta = useTranslations('auth');
  const { signOut } = useAuth();
  const first = name.split(' ')[0];

  return (
    <div className="min-h-screen bg-[#f6f3ee]">
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-[#f6f3ee]/85 backdrop-blur-xl">
        <div className="container flex h-16 items-center justify-between">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-ink/60 sm:inline">{p('workspace')}</span>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-rose-200 to-amber-200 text-sm font-semibold">
              {initials(name)}
            </span>
            <button
              onClick={() => void signOut()}
              aria-label={ta('signOut')}
              title={ta('signOut')}
              className="grid h-9 w-9 place-items-center rounded-full text-ink/50 hover:bg-ink/5 hover:text-ink"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="container py-8">
        <p className="text-sm text-ink/50">{t('greeting', { name: first })}</p>
        <h1 className="font-display text-4xl font-medium tracking-tight">{p('events')}</h1>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <EventsPanel workspaceId={workspaceId} />

          {/* Account */}
          <section className="h-fit rounded-3xl bg-white p-6 shadow-sm">
            <h3 className="font-display text-2xl">{t('account')}</h3>
            <ul className="mt-4 space-y-3 text-sm">
              <li className="flex items-center gap-3">
                <UserRound className="h-4 w-4 text-gold-dark" /> {name}
              </li>
              {phone && (
                <li className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-gold-dark" /> {phone}
                </li>
              )}
              {email && (
                <li className="flex items-center gap-3">
                  <Mail className="h-4 w-4 text-gold-dark" /> {email}
                </li>
              )}
            </ul>
            <Link
              href="/host/trash"
              className="mt-5 inline-flex items-center gap-2 text-sm text-ink/60 hover:text-ink"
            >
              <Trash2 className="h-4 w-4" /> Trash
            </Link>
            <Link
              href="/host/plan"
              className="ml-5 mt-5 inline-flex items-center gap-2 text-sm text-ink/60 hover:text-ink"
            >
              <Sparkles className="h-4 w-4" /> Event plan
            </Link>
            <Link
              href="/host/activity"
              className="ml-5 mt-5 inline-flex items-center gap-2 text-sm text-ink/60 hover:text-ink"
            >
              <Activity className="h-4 w-4" /> Activity
            </Link>
            <div className="mt-6 border-t border-ink/5 pt-5">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
                Event themes
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {EVENT_TYPES.map((type) => (
                  <Link
                    key={type}
                    href={`/demo/${type}`}
                    className="group relative isolate h-16 overflow-hidden rounded-xl text-xs font-medium"
                  >
                    <EventBackground type={type} />
                    <span
                      className={`relative flex h-full items-end p-2 ${EVENT_TYPE_CONFIG[type].theme.dark ? 'text-white' : 'text-ink'}`}
                    >
                      {EVENT_TYPE_CONFIG[type].emoji} {EVENT_TYPE_CONFIG[type].label}
                    </span>
                  </Link>
                ))}
              </div>
              <Link
                href="/demo/wedding"
                className="mt-4 inline-flex items-center gap-1 text-sm text-ink/60 hover:text-ink"
              >
                Explore demo galleries <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function initials(s: string) {
  return (
    s
      .replace(/^\+\d{2}/, '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '•'
  );
}

function EventsPanel({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations('host');
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['events', workspaceId],
    queryFn: () =>
      api<{ events: EventSummary[]; quota: Quota }>(`/workspaces/${workspaceId}/events`),
  });
  const create = (
    <NewEventDialog workspaceId={workspaceId} studio={false} onClose={() => setCreating(false)} />
  );

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-gold-dark" />;
  if (!data?.events.length)
    return (
      <section className="relative isolate overflow-hidden rounded-[2rem] text-ink shadow-lift">
        <EventBackground type="wedding" />
        <div className="absolute inset-0 bg-gradient-to-r from-white/70 via-white/30 to-transparent" />
        <div className="relative flex min-h-[340px] flex-col justify-end p-8">
          <span className="glass-light w-fit rounded-full px-3 py-1 text-xs text-ink/70">
            {t('noEvents')}
          </span>
          <h2 className="mt-4 max-w-md font-display text-4xl font-medium leading-tight">
            {t('emptyTitle')}
          </h2>
          <p className="mt-3 max-w-md text-ink/70">{t('emptyBody')}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> {t('createEvent')}
            </Button>
            <Button asChild variant="outline">
              <Link href="/demo/host">
                <Eye className="h-4 w-4" /> {t('previewLink')}
              </Link>
            </Button>
          </div>
        </div>
        {creating && create}
      </section>
    );
  return (
    <section>
      <div className="grid gap-4 sm:grid-cols-2">
        {data.events.map((e) => {
          const cfg = EVENT_TYPE_CONFIG[e.type];
          return (
            <Link
              key={e.id}
              href={`/events/${e.id}`}
              className="group relative isolate flex h-56 flex-col justify-end overflow-hidden rounded-3xl p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lift"
            >
              <EventBackground
                type={e.type}
                className="transition-transform duration-1000 group-hover:scale-105"
              />
              <div
                className={`absolute inset-0 ${cfg.theme.dark ? 'bg-gradient-to-t from-black/60 to-transparent' : 'bg-gradient-to-t from-white/80 to-transparent'}`}
              />
              <div className={`relative ${cfg.theme.dark ? 'text-white' : 'text-ink'}`}>
                <p className="text-xs uppercase tracking-[0.2em] opacity-70">
                  {cfg.emoji} {cfg.label}
                </p>
                <p className="mt-1 font-display text-3xl">{e.title}</p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm opacity-75">
                  <Images className="h-4 w-4" /> {e.photoCount} photos
                </p>
              </div>
            </Link>
          );
        })}
        <button
          onClick={() => setCreating(true)}
          className="grid h-56 place-items-center rounded-3xl border border-dashed border-ink/20 text-ink/50 transition hover:border-gold hover:text-ink"
        >
          <span className="text-center">
            <Plus className="mx-auto h-6 w-6" />
            <span className="mt-2 block text-sm">{t('createEvent')}</span>
          </span>
        </button>
      </div>
      <p className="mt-4 text-sm text-ink/50">
        Storage: {formatBytes(data.quota.usedBytes)} of {formatBytes(data.quota.limitBytes)} used
      </p>
      {creating && create}
    </section>
  );
}
