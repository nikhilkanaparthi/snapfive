'use client';

import { EVENT_TYPE_CONFIG, EVENT_TYPES } from '@snap5/shared';
import { ArrowRight, Eye, LogOut, Mail, Phone, Plus, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { useAuth, useMe } from '@/components/auth/auth-provider';
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';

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
    <Home name={me.user.displayName ?? personal.name} phone={me.user.phone} email={me.user.email} />
  );
}

function Home({
  name,
  phone,
  email,
}: {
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
          {/* Empty state */}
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
                <Button disabled title={t('comingSoon')}>
                  <Plus className="h-4 w-4" /> {t('createEvent')}
                  <span className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] uppercase tracking-wider">
                    {t('comingSoon')}
                  </span>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/demo/host">
                    <Eye className="h-4 w-4" /> {t('previewLink')}
                  </Link>
                </Button>
              </div>
            </div>
          </section>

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
