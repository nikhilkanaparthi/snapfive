import { PLANS, formatInr } from '@snap5/shared';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const storage = (gb: number) => (gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`);

export async function Pricing() {
  const t = await getTranslations('landing');
  return (
    <section id="pricing" className="container scroll-mt-24 py-28">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="font-display text-4xl font-medium tracking-tight sm:text-5xl">
          {t.rich('pricingTitle', { em: (c) => <em>{c}</em> })}
        </h2>
        <p className="mt-4 text-lg text-ink/65">{t('pricingSubtitle')}</p>
      </div>
      <div className="mt-14 grid gap-5 lg:grid-cols-3">
        {PLANS.map((p) => (
          <div
            key={p.id}
            className={cn(
              'relative flex flex-col rounded-[1.75rem] border p-8',
              p.featured ? 'border-gold bg-ink text-ivory shadow-lift' : 'border-ink/10 bg-white',
            )}
          >
            {p.featured && (
              <span className="absolute -top-3 left-8 rounded-full bg-gold px-3 py-0.5 text-xs font-semibold text-ink">
                Most loved
              </span>
            )}
            <p
              className={cn(
                'text-sm uppercase tracking-[0.18em]',
                p.featured ? 'text-gold-light' : 'text-ink/50',
              )}
            >
              {p.audience === 'studio' ? 'For studios' : 'For your event'}
            </p>
            <h3 className="mt-2 font-display text-3xl">{p.name}</h3>
            <p className="mt-6 flex items-baseline gap-2">
              <span className="font-display text-5xl">{formatInr(p.pricePaise)}</span>
              <span className="text-sm opacity-60">{t('perPeriod', { months: p.months })}</span>
            </p>
            <p className="mt-1 text-sm opacity-70">{storage(p.storageGb)} storage</p>
            <ul className="mt-7 flex-1 space-y-3 text-sm">
              {p.highlights.map((h) => (
                <li key={h} className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-gold" /> {h}
                </li>
              ))}
            </ul>
            <Button asChild variant={p.featured ? 'gold' : 'outline'} className="mt-8 w-full">
              <Link href={`/onboarding?as=${p.audience}`}>Choose {p.name}</Link>
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
