'use client';

import { EVENT_TYPE_CONFIG } from '@snap5/shared';
import { Crown, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useAuth, useMe } from '@/components/auth/auth-provider';
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { cn } from '@/lib/utils';

/** Guests' and clients' home: every event shared with them. */
export default function SharedPage() {
  return (
    <RequireAuth>
      <Inner />
    </RequireAuth>
  );
}

function Inner() {
  const { data: me } = useMe();
  const { signOut } = useAuth();
  if (!me) return <FullPageSpinner />;
  const name = me.user.displayName?.split(' ')[0];
  return (
    <div className="min-h-screen bg-[#f6f3ee]">
      <header className="container flex h-16 items-center justify-between">
        <Logo />
        <button
          onClick={() => void signOut()}
          aria-label="Sign out"
          className="grid h-9 w-9 place-items-center rounded-full text-ink/50 hover:bg-ink/5"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </header>
      <main className="container py-8">
        <p className="text-sm text-ink/50">Welcome{name ? `, ${name}` : ''}</p>
        <h1 className="font-display text-4xl font-medium tracking-tight">
          Shared with <em>you</em>
        </h1>
        {me.sharedEvents.length === 0 ? (
          <p className="mt-10 rounded-3xl border border-dashed border-ink/15 p-10 text-center text-ink/60">
            Nothing here yet. When someone invites you to their photos, they’ll appear here.
          </p>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {me.sharedEvents.map((e) => {
              const cfg = EVENT_TYPE_CONFIG[e.type];
              return (
                <Link
                  key={e.id}
                  href={`/events/${e.id}`}
                  className="group relative isolate flex h-64 flex-col justify-end overflow-hidden rounded-3xl p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lift"
                >
                  <EventBackground
                    type={e.type}
                    className="transition-transform duration-1000 group-hover:scale-105"
                  />
                  <div
                    className={cn(
                      'absolute inset-0',
                      cfg.theme.dark
                        ? 'bg-gradient-to-t from-black/60 to-transparent'
                        : 'bg-gradient-to-t from-white/85 to-transparent',
                    )}
                  />
                  <div className={cn('relative', cfg.theme.dark ? 'text-white' : 'text-ink')}>
                    <p className="text-xs uppercase tracking-[0.2em] opacity-70">
                      {cfg.emoji} {cfg.label}
                    </p>
                    <p className="mt-1 font-display text-3xl">{e.title}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm opacity-75">
                      {e.role === 'host' && <Crown className="h-3.5 w-3.5" />}
                      {e.byType === 'studio' ? `Photos by ${e.by}` : `Shared by ${e.by}`}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
