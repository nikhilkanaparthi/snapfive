import { Camera, Check, Heart } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Button } from '@/components/ui/button';

export async function Audiences() {
  const [studio, personal] = await Promise.all([
    getTranslations('studio'),
    getTranslations('personal'),
  ]);
  const cards = [
    { ns: studio, key: 'studio', icon: Camera, bg: 'corporate' as const, dark: true },
    { ns: personal, key: 'personal', icon: Heart, bg: 'wedding' as const, dark: false },
  ];
  return (
    <section className="container grid gap-5 py-28 lg:grid-cols-2">
      {cards.map(({ ns, key, icon: Icon, bg, dark }) => (
        <div
          key={key}
          className={`relative isolate overflow-hidden rounded-[2rem] p-10 shadow-lift ${dark ? 'text-white' : 'text-ink'}`}
        >
          <EventBackground type={bg} />
          <div className={`absolute inset-0 ${dark ? 'bg-black/30' : 'bg-white/35'}`} />
          <div className="relative">
            <span
              className={`grid h-12 w-12 place-items-center rounded-2xl ${dark ? 'glass' : 'glass-light'}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <h3 className="mt-6 font-display text-3xl font-medium">{ns('audienceTitle')}</h3>
            <p className="mt-3 max-w-md opacity-75">{ns('audienceBody')}</p>
            <ul className="mt-6 space-y-2.5">
              {(ns.raw('points') as string[]).map((p) => (
                <li key={p} className="flex items-center gap-2.5 text-sm">
                  <Check className="h-4 w-4 text-gold" /> {p}
                </li>
              ))}
            </ul>
            <Button asChild variant={dark ? 'gold' : 'primary'} className="mt-8">
              <Link href={`/onboarding?as=${key}`}>{ns('cta')}</Link>
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}
