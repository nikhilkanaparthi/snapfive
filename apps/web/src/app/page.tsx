import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Audiences } from '@/components/landing/audiences';
import { EventShowcase } from '@/components/landing/event-showcase';
import { Features } from '@/components/landing/features';
import { Hero } from '@/components/landing/hero';
import { Pricing } from '@/components/landing/pricing';
import { Security } from '@/components/landing/security';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';

export default async function HomePage() {
  const t = await getTranslations();
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <EventShowcase />
        <Features />
        <Audiences />
        <Security />
        <Pricing />
        <section className="container pb-28">
          <div className="relative isolate overflow-hidden rounded-[2.5rem] px-8 py-20 text-center text-white shadow-lift">
            <EventBackground type="festival" />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="font-display text-4xl font-medium tracking-tight text-balance sm:text-5xl">
                {t.rich('landing.ctaTitle', { em: (c) => <em>{c}</em> })}
              </h2>
              <p className="mt-4 text-lg text-white/75">{t('landing.ctaBody')}</p>
              <Button asChild variant="gold" size="lg" className="mt-9">
                <Link href="/onboarding">
                  {t('common.getStarted')} <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
