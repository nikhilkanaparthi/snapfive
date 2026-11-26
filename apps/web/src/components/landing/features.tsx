import {
  Download,
  FolderLock,
  MessageCircle,
  Palette,
  RotateCcw,
  Smartphone,
  Ticket,
  Wallet,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { cn } from '@/lib/utils';

const ITEMS = [
  { key: 'invite', icon: Ticket, span: 'lg:col-span-2', tone: 'from-amber-50 to-rose-50' },
  { key: 'whatsapp', icon: MessageCircle, span: '', tone: 'from-emerald-50 to-teal-50' },
  { key: 'albums', icon: FolderLock, span: '', tone: 'from-violet-50 to-fuchsia-50' },
  { key: 'originals', icon: Download, span: '', tone: 'from-sky-50 to-indigo-50' },
  { key: 'brand', icon: Palette, span: 'lg:col-span-2', tone: 'from-orange-50 to-amber-50' },
  { key: 'upi', icon: Wallet, span: '', tone: 'from-lime-50 to-emerald-50' },
  { key: 'trash', icon: RotateCcw, span: '', tone: 'from-stone-50 to-zinc-100' },
  { key: 'heic', icon: Smartphone, span: 'lg:col-span-2', tone: 'from-cyan-50 to-sky-50' },
] as const;

export async function Features() {
  const t = await getTranslations('landing');
  return (
    <section id="features" className="scroll-mt-24 bg-white py-28">
      <div className="container">
        <div className="max-w-2xl">
          <h2 className="font-display text-4xl font-medium tracking-tight text-balance sm:text-5xl">
            {t.rich('featuresTitle', { em: (c) => <em>{c}</em> })}
          </h2>
          <p className="mt-4 text-lg text-ink/65">{t('featuresSubtitle')}</p>
        </div>
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ITEMS.map(({ key, icon: Icon, span, tone }) => (
            <div
              key={key}
              className={cn(
                'group relative overflow-hidden rounded-3xl border border-ink/5 bg-gradient-to-br p-7 transition-shadow hover:shadow-lift',
                tone,
                span,
              )}
            >
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-ink/5 transition-transform group-hover:scale-110">
                <Icon className="h-5 w-5 text-gold-dark" />
              </span>
              <h3 className="mt-5 text-lg font-semibold">{t(`features.${key}.title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/65">
                {t(`features.${key}.body`)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
