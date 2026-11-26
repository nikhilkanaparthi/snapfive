'use client';

import {
  APP_NAME,
  EVENT_TYPE_CONFIG,
  EVENT_TYPES,
  phoneSchema,
  type EventType,
  type WorkspaceType,
} from '@snap5/shared';
import { ArrowLeft, ArrowRight, Camera, Check, Heart, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NEXT_STEPS: Record<WorkspaceType, string[]> = {
  studio: [
    'Logo, colour & subdomain',
    'GSTIN (optional)',
    'Invite your team',
    'Add your first client',
    'Choose a studio plan',
    'Upload & deliver to client',
  ],
  personal: ['Choose an event plan', 'Upload your photos', 'Invite people'],
};

export function OnboardingFlow() {
  const t = useTranslations('onboarding');
  const params = useSearchParams();
  const preset = params.get('as');
  const [kind, setKind] = useState<WorkspaceType | null>(
    preset === 'studio' || preset === 'personal' ? preset : null,
  );
  const [step, setStep] = useState(kind ? 1 : 0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [city, setCity] = useState('');
  const [eventName, setEventName] = useState('');
  const [eventType, setEventType] = useState<EventType>('wedding');
  const [touched, setTouched] = useState(false);

  const ns = useTranslations(kind ?? 'personal');
  const phoneOk = phoneSchema.safeParse(phone.replace(/[\s-]/g, '')).success;
  const detailsOk = name.trim().length >= 2 && phoneOk;
  const cfg = EVENT_TYPE_CONFIG[eventType];
  const bgType: EventType =
    step >= 2
      ? eventType
      : kind === 'studio'
        ? 'corporate'
        : kind === 'personal'
          ? 'wedding'
          : 'custom';
  const total = 3;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      {/* Themed visual panel */}
      <aside
        className={cn(
          'relative isolate hidden overflow-hidden lg:block',
          EVENT_TYPE_CONFIG[bgType].theme.dark ? 'text-white' : 'text-ink',
        )}
      >
        <div key={bgType} className="absolute inset-0 [animation:fade-up_1s_ease-out_both]">
          <EventBackground type={bgType} />
        </div>
        <div className="relative flex h-full flex-col justify-between p-10">
          <Logo light={EVENT_TYPE_CONFIG[bgType].theme.dark} />
          {step >= 2 ? (
            <div className="anim-fade-up max-w-md">
              <p className="text-xs uppercase tracking-[0.3em] opacity-70">
                {cfg.emoji} {cfg.label} · {t('preview')}
              </p>
              <p className="mt-3 font-display text-5xl font-medium leading-tight">
                {eventName || 'Your event'}
              </p>
              <p className="mt-3 opacity-75">
                {kind === 'studio'
                  ? ns('byline', { name: name || 'your studio' })
                  : ns('byline', { name: name || 'you' })}
              </p>
              <div className="mt-6 flex flex-wrap gap-1.5">
                {cfg.albumTemplates.map((a) => (
                  <span
                    key={a}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs',
                      cfg.theme.dark ? 'glass' : 'glass-light',
                    )}
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="max-w-sm font-display text-4xl font-medium leading-tight">
              Private galleries, crafted for the moments that matter.
            </p>
          )}
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col bg-ivory px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Logo />
          </div>
          {step > 0 && (
            <div
              className="ml-auto flex items-center gap-1.5"
              aria-label={`Step ${step} of ${total}`}
            >
              {Array.from({ length: total }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 rounded-full transition-all',
                    i < step ? 'w-8 bg-gold' : 'w-4 bg-ink/10',
                  )}
                />
              ))}
            </div>
          )}
        </div>

        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center py-10">
          {step === 0 && (
            <section key="s0" className="anim-fade-up">
              <h1 className="font-display text-4xl font-medium tracking-tight">
                {t('question', { app: APP_NAME })}
              </h1>
              <p className="mt-3 text-ink/60">{t('hint')}</p>
              <div className="mt-10 grid gap-4">
                {(
                  [
                    ['studio', Camera, t('studioDesc')],
                    ['personal', Heart, t('personalDesc')],
                  ] as const
                ).map(([k, Icon, desc]) => (
                  <ChoiceCard
                    key={k}
                    kind={k}
                    icon={Icon}
                    desc={desc}
                    selected={kind === k}
                    onSelect={() => {
                      setKind(k);
                      setStep(1);
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {step === 1 && kind && (
            <section key="s1" className="anim-fade-up">
              <h1 className="font-display text-4xl font-medium tracking-tight">
                {t(`detailsTitle.${kind}`)}
              </h1>
              <form
                className="mt-10 space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  setTouched(true);
                  if (detailsOk) setStep(2);
                }}
              >
                <Field
                  label={t(`name.${kind}`)}
                  value={name}
                  onChange={setName}
                  autoFocus
                  placeholder={kind === 'studio' ? 'Lumen Studio' : 'Asha Menon'}
                />
                <Field
                  label={t('phone')}
                  value={phone}
                  onChange={setPhone}
                  inputMode="tel"
                  placeholder="+91 98765 43210"
                  error={touched && !phoneOk ? 'Use +91 followed by 10 digits' : undefined}
                />
                {kind === 'studio' && (
                  <Field label={t('city')} value={city} onChange={setCity} placeholder="Jaipur" />
                )}
                <Nav
                  onBack={() => setStep(0)}
                  backLabel={t('back')}
                  nextLabel={t('continue')}
                  disabled={touched && !detailsOk}
                />
              </form>
            </section>
          )}

          {step === 2 && kind && (
            <section key="s2" className="anim-fade-up">
              <h1 className="font-display text-4xl font-medium tracking-tight">
                {t('eventTitle')}
              </h1>
              <form
                className="mt-10 space-y-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (eventName.trim().length >= 2) setStep(3);
                }}
              >
                <Field
                  label={t('eventName')}
                  value={eventName}
                  onChange={setEventName}
                  autoFocus
                  placeholder={eventType === 'wedding' ? 'Riya & Kabir' : 'Aarav turns 5'}
                />
                <div>
                  <p className="mb-3 text-sm font-medium">{t('eventType')}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {EVENT_TYPES.map((et) => (
                      <button
                        type="button"
                        key={et}
                        onClick={() => setEventType(et)}
                        className={cn(
                          'relative isolate h-20 overflow-hidden rounded-2xl text-left text-sm font-medium ring-2 transition',
                          et === eventType ? 'ring-gold' : 'ring-transparent hover:ring-ink/10',
                          EVENT_TYPE_CONFIG[et].theme.dark ? 'text-white' : 'text-ink',
                        )}
                      >
                        <EventBackground type={et} />
                        <span className="relative flex h-full flex-col justify-end p-3">
                          <span className="text-lg leading-none">
                            {EVENT_TYPE_CONFIG[et].emoji}
                          </span>
                          <span className="mt-1">{EVENT_TYPE_CONFIG[et].label}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-ink/10 bg-white p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-ink/50">{t('albums')}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {cfg.albumTemplates.map((a) => (
                      <span key={a} className="rounded-full bg-ink/5 px-3 py-1 text-sm">
                        {a}
                      </span>
                    ))}
                  </div>
                </div>
                <Nav
                  onBack={() => setStep(1)}
                  backLabel={t('back')}
                  nextLabel={t('continue')}
                  disabled={eventName.trim().length < 2}
                />
              </form>
            </section>
          )}

          {step === 3 && kind && (
            <section key="s3" className="anim-fade-up">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-gold-light to-gold-dark text-ink">
                <Sparkles className="h-6 w-6" />
              </span>
              <h1 className="mt-6 font-display text-4xl font-medium tracking-tight">
                {t('doneTitle')}
              </h1>
              <p className="mt-3 text-ink/60">{t('doneBody')}</p>
              <ol className="mt-8 space-y-3">
                {[
                  `${ns('workspace')}: ${name}`,
                  `${cfg.emoji} ${eventName} · ${cfg.albumTemplates.length} albums`,
                ].map((s) => (
                  <li key={s} className="flex items-center gap-3 text-sm">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    {s}
                  </li>
                ))}
                {NEXT_STEPS[kind].map((s, i) => (
                  <li key={s} className="flex items-center gap-3 text-sm text-ink/60">
                    <span className="grid h-6 w-6 place-items-center rounded-full border border-ink/15 text-xs">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
              <div className="mt-10 flex flex-wrap gap-3">
                <Button asChild variant="gold">
                  <Link href={`/demo/${eventType}`}>
                    Preview your gallery <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={kind === 'studio' ? '/dashboard' : '/host'}>
                    {kind === 'studio' ? 'Open studio dashboard' : 'Open my events'}
                  </Link>
                </Button>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function ChoiceCard({
  kind,
  icon: Icon,
  desc,
  selected,
  onSelect,
}: {
  kind: WorkspaceType;
  icon: typeof Camera;
  desc: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations(kind);
  return (
    <button
      onClick={onSelect}
      className={cn(
        'group relative isolate flex items-center gap-5 overflow-hidden rounded-3xl border bg-white p-6 text-left transition hover:-translate-y-0.5 hover:shadow-lift',
        selected ? 'border-gold' : 'border-ink/10',
      )}
    >
      <span
        className={cn(
          'grid h-14 w-14 shrink-0 place-items-center rounded-2xl transition-colors',
          kind === 'studio' ? 'bg-ink text-gold-light' : 'bg-rose-50 text-rose-500',
        )}
      >
        <Icon className="h-6 w-6" />
      </span>
      <span className="flex-1">
        <span className="block text-lg font-semibold">{t('cta')}</span>
        <span className="mt-1 block text-sm text-ink/60">{desc}</span>
      </span>
      <ArrowRight className="h-5 w-5 text-ink/30 transition group-hover:translate-x-1 group-hover:text-ink" />
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  ...rest
}: { label: string; value: string; onChange: (v: string) => void; error?: string } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'value'
>) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'mt-2 h-12 w-full rounded-2xl border bg-white px-4 outline-none transition focus:border-gold focus:ring-4 focus:ring-gold/15',
          error ? 'border-rose-400' : 'border-ink/10',
        )}
      />
      {error && <span className="mt-1.5 block text-xs text-rose-500">{error}</span>}
    </label>
  );
}

function Nav({
  onBack,
  backLabel,
  nextLabel,
  disabled,
}: {
  onBack: () => void;
  backLabel: string;
  nextLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between pt-4">
      <Button type="button" variant="ghost" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> {backLabel}
      </Button>
      <Button type="submit" disabled={disabled}>
        {nextLabel} <ArrowRight className="h-4 w-4" />
      </Button>
    </div>
  );
}
