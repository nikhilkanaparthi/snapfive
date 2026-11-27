'use client';

import { APP_NAME, createStaffInviteSchema } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  UserMinus,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PhoneInput } from '@/components/ui/phone-input';
import { api, ApiError, type CreatedInvite, type Team } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useStudio } from '../shell';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export default function TeamPage() {
  const t = useTranslations('team');
  const { workspace } = useStudio();
  const qc = useQueryClient();
  const key = ['team', workspace.id];
  const {
    data: team,
    isLoading,
    error,
  } = useQuery({
    queryKey: key,
    queryFn: () => api<Team>(`/workspaces/${workspace.id}/team`),
  });
  const isOwner = team?.viewerRole === 'owner';

  const remove = useMutation({
    mutationFn: (userId: string) =>
      api(`/workspaces/${workspace.id}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const revoke = useMutation({
    mutationFn: (inviteId: string) =>
      api(`/workspaces/${workspace.id}/staff-invites/${inviteId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <>
      <h1 className="font-display text-4xl font-medium tracking-tight">{t('title')}</h1>
      <p className="mt-2 max-w-2xl text-ink/60">{t('subtitle')}</p>

      <div className="mt-8 grid gap-6 pb-24 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-3xl bg-white p-6 shadow-sm">
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-gold-dark" />
          ) : error ? (
            <p className="text-sm text-rose-600">{(error as Error).message}</p>
          ) : (
            <>
              <ul className="divide-y divide-ink/5">
                {team!.members.map((m) => {
                  const label = m.name ?? m.phone ?? m.email ?? '—';
                  return (
                    <li key={m.userId} className="flex items-center gap-4 py-4">
                      <span
                        className={cn(
                          'grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-semibold',
                          m.role === 'owner'
                            ? 'bg-ink text-gold-light'
                            : 'bg-gradient-to-br from-amber-100 to-rose-100',
                        )}
                      >
                        {m.role === 'owner' ? <Crown className="h-4 w-4" /> : initials(label)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {label} {m.isYou && <span className="text-ink/40">({t('you')})</span>}
                        </p>
                        <p className="truncate text-sm text-ink/50">
                          {[
                            m.name ? (m.phone ?? m.email) : null,
                            `${m.role === 'owner' ? t('owner') : t('staff')} · ${fmtDate(m.joinedAt)}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {isOwner && m.role !== 'owner' && (
                        <button
                          onClick={() => {
                            if (window.confirm(t('removeConfirm', { name: label })))
                              remove.mutate(m.userId);
                          }}
                          disabled={remove.isPending}
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-ink/50 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <UserMinus className="h-4 w-4" /> {t('remove')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              {isOwner && team!.invites.length > 0 && (
                <div className="mt-6 border-t border-ink/5 pt-5">
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
                    {t('pending')}
                  </p>
                  <ul className="mt-3 space-y-2">
                    {team!.invites.map((i) => (
                      <li
                        key={i.id}
                        className="flex items-center gap-3 rounded-2xl bg-ink/[0.03] px-4 py-3 text-sm"
                      >
                        <Link2 className="h-4 w-4 text-ink/40" />
                        <span className="flex-1 truncate">{i.target}</span>
                        <span className="text-ink/40">
                          {t('expires', { date: fmtDate(i.expiresAt) })}
                        </span>
                        <button
                          onClick={() => revoke.mutate(i.id)}
                          className="text-ink/50 hover:text-rose-600"
                          aria-label={t('revoke')}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(remove.error || revoke.error) && (
                <p className="mt-4 text-sm text-rose-600">
                  {((remove.error ?? revoke.error) as Error).message}
                </p>
              )}
            </>
          )}
        </section>

        {team &&
          (isOwner ? (
            <InviteCard workspaceId={workspace.id} studio={workspace.name} />
          ) : (
            <OwnerOnlyCard />
          ))}
      </div>
    </>
  );
}

function InviteCard({ workspaceId, studio }: { workspaceId: string; studio: string }) {
  const t = useTranslations('team');
  const qc = useQueryClient();
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [value, setValue] = useState(''); // phone: E.164 once valid
  const [inputKey, setInputKey] = useState(0);
  const [result, setResult] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (body: { phone?: string; email?: string }) =>
      api<CreatedInvite>(`/workspaces/${workspaceId}/staff-invites`, { method: 'POST', body }),
    onSuccess: (r) => {
      setResult(r);
      setValue('');
      setInputKey((k) => k + 1);
      qc.invalidateQueries({ queryKey: ['team', workspaceId] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : (e as Error).message),
  });

  function submit() {
    setError(null);
    if (mode === 'phone' && !value)
      return setError('Enter a valid mobile number for the selected country');
    const parsed = createStaffInviteSchema.safeParse({ [mode]: value });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Invalid');
    create.mutate(parsed.data);
  }

  const share = result ? t('whatsappText', { studio, app: APP_NAME, link: result.link }) : '';

  return (
    <section className="h-fit rounded-3xl bg-white p-6 shadow-sm">
      <h2 className="font-display text-2xl">{t('inviteTitle')}</h2>
      <p className="mt-1 text-sm text-ink/60">{t('inviteBody')}</p>

      {result ? (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="flex items-center gap-2 font-medium text-emerald-900">
            <Check className="h-4 w-4" /> {t('linkReady')}
          </p>
          <p className="mt-1 text-sm text-emerald-900/70">
            {t('linkNote', { target: result.target })}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(result.link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{' '}
              {copied ? t('copied') : t('copy')}
            </Button>
            {result.target.startsWith('+') ? (
              <Button asChild className="bg-[#128C7E] hover:bg-[#0f7a6e]">
                <a
                  href={`https://wa.me/${result.target.replace(/\D/g, '')}?text=${encodeURIComponent(share)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-4 w-4" /> {t('shareWhatsApp')}
                </a>
              </Button>
            ) : (
              <Button asChild>
                <a
                  href={`mailto:${result.target}?subject=${encodeURIComponent(`Join ${studio} on ${APP_NAME}`)}&body=${encodeURIComponent(share)}`}
                >
                  <Mail className="h-4 w-4" /> {t('shareEmail')}
                </a>
              </Button>
            )}
            <button
              onClick={() => setResult(null)}
              className="mt-1 text-sm text-ink/50 hover:text-ink"
            >
              + Add another
            </button>
          </div>
        </div>
      ) : (
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink/5 p-1 text-sm">
            {(['phone', 'email'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setValue('');
                  setError(null);
                }}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-xl py-2 transition',
                  mode === m ? 'bg-white shadow-sm' : 'text-ink/60',
                )}
              >
                {m === 'phone' ? <Phone className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
                {m === 'phone' ? t('byPhone') : t('byEmail')}
              </button>
            ))}
          </div>
          {mode === 'phone' ? (
            <PhoneInput key={inputKey} onChange={(v) => setValue(v.e164)} />
          ) : (
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              inputMode="email"
              placeholder="editor@studio.in"
              className="h-12 w-full rounded-2xl border border-ink/10 px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
          )}
          <Button type="submit" className="w-full" disabled={create.isPending}>
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t('send')}
          </Button>
          <p className="flex items-start gap-2 text-xs text-ink/50">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            You may be asked to verify it’s you first: team members can see every client’s photos.
          </p>
          {error && (
            <p role="alert" className="text-sm text-rose-600">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

function OwnerOnlyCard() {
  const t = useTranslations('team');
  return (
    <section className="h-fit rounded-3xl border border-dashed border-ink/15 p-6 text-sm text-ink/60">
      <ShieldCheck className="h-5 w-5 text-gold-dark" />
      <p className="mt-3">{t('ownerOnly')}</p>
    </section>
  );
}

function initials(s: string) {
  return s
    .replace(/^\+\d{2}/, '')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
