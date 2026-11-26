import { APP_NAME, EVENT_TYPE_CONFIG, EVENT_TYPES } from '@snap5/shared';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { EventBackground } from '@/components/backgrounds/event-background';
import { cn } from '@/lib/utils';

export async function EventShowcase() {
  const t = await getTranslations('landing');
  return (
    <section id="events" className="container scroll-mt-24 py-28">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="font-display text-4xl font-medium tracking-tight text-balance sm:text-5xl">
          {t.rich('eventsTitle', { em: (c) => <em>{c}</em> })}
        </h2>
        <p className="mt-4 text-lg text-ink/65">{t('eventsSubtitle', { app: APP_NAME })}</p>
      </div>
      <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {EVENT_TYPES.map((type, i) => {
          const cfg = EVENT_TYPE_CONFIG[type];
          return (
            <Link
              key={type}
              href={`/demo/${type}`}
              className={cn(
                'group relative isolate flex h-80 flex-col justify-end overflow-hidden rounded-[1.75rem] p-6 shadow-lift transition-transform duration-500 hover:-translate-y-1.5',
                cfg.theme.dark ? 'text-white' : 'text-ink',
                i === 0 && 'lg:col-span-2',
              )}
            >
              <EventBackground
                type={type}
                className="transition-transform duration-[1.5s] group-hover:scale-105"
              />
              <div
                className={cn(
                  'absolute inset-0 -z-0',
                  cfg.theme.dark
                    ? 'bg-gradient-to-t from-black/60 via-black/10 to-transparent'
                    : 'bg-gradient-to-t from-white/80 via-white/20 to-transparent',
                )}
              />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <span className="text-3xl">{cfg.emoji}</span>
                  <span
                    className={cn(
                      'grid h-10 w-10 place-items-center rounded-full transition-all group-hover:rotate-45',
                      cfg.theme.dark ? 'glass' : 'glass-light',
                    )}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>
                <h3 className="mt-3 font-display text-3xl font-medium">{cfg.label}</h3>
                <p className="mt-1 text-sm opacity-75">{cfg.tagline}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {cfg.albumTemplates.map((a) => (
                    <span
                      key={a}
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-xs',
                        cfg.theme.dark ? 'bg-white/15' : 'bg-ink/10',
                      )}
                    >
                      {a}
                    </span>
                  ))}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
