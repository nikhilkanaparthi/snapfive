import { APP_NAME } from '@snap5/shared';
import { ShieldCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

export async function Security() {
  const t = await getTranslations('landing');
  return (
    <section
      id="security"
      className="relative isolate scroll-mt-24 overflow-hidden bg-ink py-28 text-ivory"
    >
      <div className="absolute left-1/2 top-0 -z-10 h-[40rem] w-[60rem] -translate-x-1/2 rounded-full bg-gold/10 blur-[120px]" />
      <div className="container grid items-center gap-14 lg:grid-cols-2">
        <div>
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-gold-light to-gold-dark text-ink">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <h2 className="mt-8 font-display text-4xl font-medium tracking-tight text-balance sm:text-5xl">
            <span className="gold-text">{t('securityTitle')}</span>
          </h2>
          <p className="mt-5 max-w-lg text-lg text-ivory/65">
            {t('securitySubtitle', { app: APP_NAME })}
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {(t.raw('security') as string[]).map((item, i) => (
            <li
              key={item}
              className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-sm text-ivory/80 backdrop-blur"
            >
              <span className="font-display text-2xl text-gold">0{i + 1}</span>
              <p className="mt-2 leading-relaxed">{item}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
