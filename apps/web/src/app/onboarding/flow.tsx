'use client';

import { APP_NAME, createWorkspaceSchema, type EventType, type WorkspaceType } from '@snap5/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Camera, Check, Heart, Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useAuth, useMe } from '@/components/auth/auth-provider';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { PhoneInput } from '@/components/ui/phone-input';
import { api, ApiError, type WorkspaceSummary } from '@/lib/api';
import { cn } from '@/lib/utils';

const NEXT_STEPS: Record<WorkspaceType, string[]> = {
  studio: [
    'Invite your team',
    'Logo, colour & subdomain',
    'Add your first client & event',
    'Upload & deliver to client',
  ],
  personal: ['Create your event', 'Upload your photos', 'Invite people'],
};
const BG: Record<WorkspaceType | 'none', EventType> = {
  studio: 'corporate',
  personal: 'wedding',
  none: 'custom',
};

export function OnboardingFlow() {
  const t = useTranslations('onboarding');
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const { user, loading } = useAuth();
  const { data: me } = useMe();

  const preset = params.get('as');
  const [kind, setKind] = useState<WorkspaceType | null>(
    preset === 'studio' || preset === 'personal' ? preset : null,
  );
  const [created, setCreated] = useState<WorkspaceSummary | null>(null);
  const [name, setName] = useState('');
  // E.164 once the number is valid for the chosen country, otherwise ''.
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [touched, setTouched] = useState(false);
  const ns = useTranslations(kind ?? 'personal');

  // A chosen path needs an account; come back here after signing in.
  useEffect(() => {
    if (kind && !loading && !user)
      router.push(`/sign-in?next=${encodeURIComponent(`/onboarding?as=${kind}`)}`);
  }, [kind, loading, user, router]);

  // Prefill from the verified identity.
  useEffect(() => {
    if (user?.phoneNumber) setPhone((p) => p || user.phoneNumber!);
    if (user?.displayName && kind === 'personal') setName((n) => n || user.displayName!);
  }, [user, kind]);

  // Already set up? Skip straight to the right home.
  const existing = kind && me?.workspaces.find((w) => w.type === kind);
  useEffect(() => {
    if (existing && !created) router.replace(kind === 'studio' ? '/dashboard' : '/host');
  }, [existing, created, kind, router]);

  const create = useMutation({
    mutationFn: (body: unknown) => api<WorkspaceSummary>('/workspaces', { method: 'POST', body }),
    onSuccess: async (ws) => {
      setCreated(ws);
      await qc.invalidateQueries({ queryKey: ['me'] });
    },
  });

  const payload = {
    type: kind,
    name: name.trim(),
    phone,
    ...(kind === 'studio' && city.trim() ? { city: city.trim() } : {}),
  };
  const parsed = createWorkspaceSchema.safeParse(payload);
  const fieldError = (path: string) =>
    touched && !parsed.success
      ? parsed.error.issues.find((i) => i.path[0] === path)?.message
      : undefined;

  const step = created ? 2 : kind ? 1 : 0;
  const bg = BG[kind ?? 'none'];
  const dark = true; // every event mood is a dark, living background

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside
        className={cn(
          'relative isolate hidden overflow-hidden lg:block',
          dark ? 'text-white' : 'text-ink',
        )}
      >
        <div key={bg} className="absolute inset-0 [animation:fade-up_1s_ease-out_both]">
          <EventBackground type={bg} />
        </div>
        <div className="relative flex h-full flex-col justify-between p-10">
          <Logo light={dark} />
          <p className="max-w-sm font-display text-4xl font-medium leading-tight">
            {kind === 'studio'
              ? 'Deliver every gallery under your own name.'
              : kind === 'personal'
                ? 'Share every moment with just your people.'
                : 'Private galleries, crafted for the moments that matter.'}
          </p>
        </div>
      </aside>

      <main className="flex flex-col bg-ivory px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Logo />
          </div>
          {step > 0 && (
            <div className="ml-auto flex items-center gap-1.5" aria-label={`Step ${step} of 2`}>
              {[1, 2].map((i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 rounded-full transition-all',
                    i <= step ? 'w-8 bg-gold' : 'w-4 bg-ink/10',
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
                    onSelect={() => setKind(k)}
                  />
                ))}
              </div>
            </section>
          )}

          {step === 1 && kind && (
            <section key="s1" className="anim-fade-up">
              {!user ? (
                <Loader2 className="h-6 w-6 animate-spin text-gold-dark" />
              ) : (
                <>
                  <h1 className="font-display text-4xl font-medium tracking-tight">
                    {t(`detailsTitle.${kind}`)}
                  </h1>
                  <form
                    className="mt-10 space-y-5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setTouched(true);
                      if (parsed.success) create.mutate(parsed.data);
                    }}
                  >
                    <Field
                      label={t(`name.${kind}`)}
                      value={name}
                      onChange={setName}
                      autoFocus
                      error={fieldError('name')}
                      placeholder={kind === 'studio' ? 'Lumen Studio' : 'Asha Menon'}
                    />
                    <div>
                      <PhoneInput
                        label={t('phone')}
                        value={user?.phoneNumber ?? undefined}
                        onChange={(v) => setPhone(v.e164)}
                        invalid={touched && !phone}
                      />
                    </div>
                    {kind === 'studio' && (
                      <Field
                        label={t('city')}
                        value={city}
                        onChange={setCity}
                        placeholder="Jaipur"
                        error={fieldError('city')}
                      />
                    )}
                    {create.error && (
                      <p role="alert" className="text-sm text-rose-600">
                        {create.error instanceof ApiError &&
                        create.error.body?.code === 'beta_closed'
                          ? `${APP_NAME} is in private beta. If someone invited you to their event, open the link they sent — otherwise we’ll let you in soon!`
                          : create.error instanceof ApiError
                            ? create.error.message
                            : 'Something went wrong'}
                      </p>
                    )}
                    <div className="flex items-center justify-between pt-4">
                      <Button type="button" variant="ghost" onClick={() => setKind(null)}>
                        <ArrowLeft className="h-4 w-4" /> {t('back')}
                      </Button>
                      <Button type="submit" disabled={create.isPending}>
                        {create.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            {t('continue')} <ArrowRight className="h-4 w-4" />
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </>
              )}
            </section>
          )}

          {step === 2 && kind && created && (
            <section key="s2" className="anim-fade-up">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-gold-light to-gold-dark text-ink">
                <Sparkles className="h-6 w-6" />
              </span>
              <h1 className="mt-6 font-display text-4xl font-medium tracking-tight">
                {t('doneTitle')}
              </h1>
              <p className="mt-3 text-ink/60">{t('doneBody')}</p>
              <ol className="mt-8 space-y-3">
                <li className="flex items-center gap-3 text-sm">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  {ns('workspace')}: {created.name}
                </li>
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
                  <Link href={kind === 'studio' ? '/dashboard/team' : '/host'}>
                    {kind === 'studio' ? 'Invite your team' : 'Open my events'}{' '}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                {kind === 'studio' && (
                  <Button asChild variant="outline">
                    <Link href="/dashboard">Open studio dashboard</Link>
                  </Button>
                )}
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
  onSelect,
}: {
  kind: WorkspaceType;
  icon: typeof Camera;
  desc: string;
  onSelect: () => void;
}) {
  const t = useTranslations(kind);
  return (
    <button
      onClick={onSelect}
      className="group relative isolate flex items-center gap-5 overflow-hidden rounded-3xl border border-ink/10 bg-white p-6 text-left transition hover:-translate-y-0.5 hover:shadow-lift"
    >
      <span
        className={cn(
          'grid h-14 w-14 shrink-0 place-items-center rounded-2xl',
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
