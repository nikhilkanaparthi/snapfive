'use client';

import { APP_NAME, EVENT_TYPE_CONFIG, EVENT_TYPES, type EventType } from '@snap5/shared';
import { ArrowRight, Lock, ShieldCheck, Timer } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { EventBackground } from '@/components/backgrounds/event-background';
import { PhotoTile } from '@/components/gallery/photo-tile';
import { Button } from '@/components/ui/button';
import { DEMO_EVENTS } from '@/lib/demo';
import { cn } from '@/lib/utils';

export function Hero() {
  const t = useTranslations();
  const [[prev, active], setLayers] = useState<[EventType | null, EventType]>([null, 'wedding']);
  const setActive = (next: EventType | ((cur: EventType) => EventType)) =>
    setLayers(([, cur]) => {
      const n = typeof next === 'function' ? next(cur) : next;
      return n === cur ? [null, cur] : [cur, n];
    });
  const [paused, setPaused] = useState(false);
  const cfg = EVENT_TYPE_CONFIG[active];
  const demo = DEMO_EVENTS[active];

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setActive((cur) => EVENT_TYPES[(EVENT_TYPES.indexOf(cur) + 1) % EVENT_TYPES.length]!);
    }, 6000);
    return () => clearInterval(id);
  }, [paused]);

  const dark = cfg.theme.dark;
  return (
    <section className="relative isolate min-h-[100svh] overflow-hidden">
      {/* Only the outgoing and incoming layers are mounted, to keep animation cost low. */}
      {prev && <EventBackground key={`prev-${prev}`} type={prev} />}
      <div key={active} className="absolute inset-0 [animation:fade-up_1.2s_ease-out_both]">
        <EventBackground type={active} />
      </div>
      <div
        className={cn(
          'absolute inset-0 transition-colors duration-1000',
          dark ? 'bg-black/25' : 'bg-white/10',
        )}
      />

      <div className="container relative grid min-h-[100svh] items-center gap-12 pb-16 pt-32 lg:grid-cols-[1.1fr_0.9fr]">
        <div className={cn('transition-colors duration-700', dark ? 'text-white' : 'text-ink')}>
          <p
            className={cn(
              'anim-fade-up inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium uppercase tracking-[0.18em]',
              dark ? 'glass text-white/90' : 'glass-light text-ink/70',
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> {t('landing.eyebrow')}
          </p>
          <h1
            className="anim-fade-up mt-6 max-w-2xl font-display text-5xl font-medium leading-[1.04] tracking-tight text-balance sm:text-6xl lg:text-7xl"
            style={{ '--delay': '0.1s' } as React.CSSProperties}
          >
            {t.rich('landing.title', { em: (c) => <em>{c}</em> })}
          </h1>
          <p
            className={cn(
              'anim-fade-up mt-6 max-w-xl text-lg leading-relaxed',
              dark ? 'text-white/75' : 'text-ink/70',
            )}
            style={{ '--delay': '0.2s' } as React.CSSProperties}
          >
            {t('landing.subtitle', { app: APP_NAME })}
          </p>
          <div
            className="anim-fade-up mt-9 flex flex-wrap items-center gap-3"
            style={{ '--delay': '0.3s' } as React.CSSProperties}
          >
            <Button asChild variant="gold" size="lg">
              <Link href="/onboarding">
                {t('common.getStarted')} <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant={dark ? 'glass' : 'outline'} size="lg">
              <Link href={`/demo/${active}`}>{t('common.liveDemo')}</Link>
            </Button>
          </div>
          <div
            className="anim-fade-up mt-10 flex flex-wrap gap-2"
            style={{ '--delay': '0.4s' } as React.CSSProperties}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            {EVENT_TYPES.map((type) => (
              <button
                key={type}
                onClick={() => setActive(type)}
                aria-pressed={type === active}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-sm transition-all',
                  type === active
                    ? dark
                      ? 'bg-white text-ink'
                      : 'bg-ink text-ivory'
                    : dark
                      ? 'glass text-white/80 hover:text-white'
                      : 'glass-light text-ink/70 hover:text-ink',
                )}
              >
                <span className="mr-1.5">{EVENT_TYPE_CONFIG[type].emoji}</span>
                {EVENT_TYPE_CONFIG[type].label}
              </button>
            ))}
          </div>
          <p
            className={cn(
              'mt-6 flex items-center gap-2 text-sm',
              dark ? 'text-white/60' : 'text-ink/55',
            )}
          >
            <Lock className="h-3.5 w-3.5" /> {t('landing.trust')}
          </p>
        </div>

        {/* Floating gallery preview */}
        <div className="relative hidden lg:block">
          <div key={active} className="anim-fade-up relative mx-auto w-full max-w-md">
            <div className="absolute -inset-6 rounded-[2.5rem] bg-white/20 blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/40 bg-white/80 p-3 shadow-lift backdrop-blur-xl">
              <div className="relative h-40 overflow-hidden rounded-[1.4rem]">
                <EventBackground type={active} />
                <div
                  className={cn(
                    'absolute inset-0 flex flex-col justify-end p-5',
                    cfg.theme.dark ? 'text-white' : 'text-ink',
                  )}
                >
                  <p className="text-[11px] uppercase tracking-[0.2em] opacity-70">
                    {cfg.label} · {demo.date}
                  </p>
                  <p className="font-display text-2xl font-medium">{demo.title}</p>
                </div>
              </div>
              <div className="mt-3 flex gap-1.5 overflow-hidden px-1">
                {cfg.albumTemplates.slice(0, 4).map((a, i) => (
                  <span
                    key={a}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs',
                      i === 0 ? 'bg-ink text-ivory' : 'bg-ink/5 text-ink/70',
                    )}
                  >
                    {a}
                  </span>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {Array.from({ length: 6 }, (_, i) => (
                  <PhotoTile
                    key={i}
                    theme={cfg.theme}
                    seed={i + active.length * 13}
                    ratio="1 / 1"
                    className="rounded-xl"
                  />
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between px-1 pb-1 text-xs text-ink/60">
                <span>
                  {demo.workspace === 'studio' ? `Photos by ${demo.by}` : `Shared by ${demo.by}`}
                </span>
                <span>{demo.photos.toLocaleString('en-IN')} photos</span>
              </div>
            </div>
            <div className="absolute -left-10 top-[17.5rem] flex items-center gap-2 rounded-2xl border border-white/50 bg-white/90 px-3.5 py-2.5 text-xs shadow-lift backdrop-blur">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                <Lock className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-medium text-ink">Invite-only</p>
                <p className="text-ink/55">{demo.guests} people invited</p>
              </div>
            </div>
            <div className="absolute -right-8 bottom-16 flex items-center gap-2 rounded-2xl border border-white/50 bg-white/90 px-3.5 py-2.5 text-xs shadow-lift backdrop-blur">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-amber-100 text-amber-700">
                <Timer className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-medium text-ink">Signed link</p>
                <p className="text-ink/55">expires in 10 min</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
