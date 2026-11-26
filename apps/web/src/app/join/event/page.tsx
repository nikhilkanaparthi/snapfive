'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api';

const KEY = 'snap5.eventInvite';

/**
 * The invite token arrives in the URL #fragment, so it is never sent to any
 * server in a request line or Referer. We move it to sessionStorage and strip
 * it from the address bar straight away.
 */
export default function JoinEventPage() {
  const t = useTranslations('joinEvent');
  const router = useRouter();
  const qc = useQueryClient();
  const { user, loading } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const m = /token=([A-Za-z0-9_-]{43})/.exec(window.location.hash);
    if (m) {
      try {
        sessionStorage.setItem(KEY, m[1]!);
      } catch {
        /* storage blocked: keep it in memory only */
      }
      history.replaceState(null, '', window.location.pathname);
      setToken(m[1]!);
      return;
    }
    try {
      setToken(sessionStorage.getItem(KEY));
    } catch {
      setToken(null);
    }
  }, []);

  async function accept() {
    if (!token) return;
    setState('busy');
    setError(null);
    try {
      const r = await api<{ eventId: string }>('/invites/accept', {
        method: 'POST',
        body: { token },
      });
      try {
        sessionStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
      setState('done');
      await qc.invalidateQueries({ queryKey: ['me'] });
      setTimeout(() => router.replace(`/events/${r.eventId}`), 900);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
      setState('idle');
    }
  }

  return (
    <main className="relative isolate grid min-h-screen place-items-center p-6 text-white">
      <div className="absolute inset-0 bg-black/30" />
      <EventBackground type="wedding" />
      <div className="relative w-full max-w-md rounded-[2rem] border border-white/15 bg-white/10 p-8 shadow-glass backdrop-blur-xl">
        <Logo light />
        <span className="mt-8 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-gold-light to-gold-dark text-ink">
          {state === 'done' ? <CheckCircle2 className="h-6 w-6" /> : <Users className="h-6 w-6" />}
        </span>
        <h1 className="mt-5 font-display text-3xl">{t('title')}</h1>
        <p className="mt-2 text-white/70">
          {state === 'done' ? t('joined') : token ? t('body') : t('missing')}
        </p>
        {token && state !== 'done' && (
          <div className="mt-8">
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : user ? (
              <Button
                variant="gold"
                className="w-full"
                onClick={accept}
                disabled={state === 'busy'}
              >
                {state === 'busy' ? <Loader2 className="h-4 w-4 animate-spin" /> : t('accept')}
              </Button>
            ) : (
              <Button asChild variant="gold" className="w-full">
                <Link href="/sign-in?next=/join/event">Sign in to continue</Link>
              </Button>
            )}
            {error && (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-rose-500/20 px-3 py-2 text-sm text-rose-100"
              >
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
