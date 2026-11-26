'use client';

import { EVENT_TYPE_CONFIG, PLANS, can, formatInr, type Action } from '@snap5/shared';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Download,
  Eye,
  FolderLock,
  Images,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Receipt,
  Send,
  Trash2,
  Upload,
  UserMinus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { EventBackground } from '@/components/backgrounds/event-background';
import { PhotoTile } from '@/components/gallery/photo-tile';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Via = 'direct' | 'studio';
type Channel = 'whatsapp' | 'sms' | 'email';

// Illustrative preview data — wired to the API in Sprints 2–4.
const EVENT = {
  type: 'festival' as const,
  title: 'Iyer Family Diwali',
  date: '1 Nov 2026 · Chennai',
};
const ALBUMS = [
  { name: 'Puja', photos: 96, shared: 26 },
  { name: 'Celebrations', photos: 184, shared: 26 },
  { name: 'Family', photos: 72, shared: 9 },
  { name: 'Night lights', photos: 38, shared: 26 },
];
const PEOPLE = [
  {
    name: 'Meera Iyer',
    contact: '+91 98•••• 4410',
    via: 'whatsapp',
    status: 'joined',
    albums: 4,
    dl: true,
  },
  {
    name: 'Karthik Raman',
    contact: 'karthik@•••.com',
    via: 'email',
    status: 'joined',
    albums: 4,
    dl: true,
  },
  {
    name: 'Anjali & Vivek',
    contact: '+91 99•••• 1207',
    via: 'whatsapp',
    status: 'joined',
    albums: 2,
    dl: false,
  },
  {
    name: 'Suresh Uncle',
    contact: '+91 94•••• 3381',
    via: 'sms',
    status: 'invited',
    albums: 4,
    dl: false,
  },
  {
    name: 'Divya N.',
    contact: 'divya@•••.in',
    via: 'email',
    status: 'expired',
    albums: 1,
    dl: false,
  },
] as const;
const ACTIVITY = [
  { who: 'Meera Iyer', what: 'downloaded 12 photos from Puja', when: '2h ago' },
  { who: 'Anjali & Vivek', what: 'joined the event', when: '5h ago' },
  { who: 'You', what: 'uploaded 38 photos to Night lights', when: 'Yesterday' },
  { who: 'You', what: 'invited 6 people on WhatsApp', when: 'Yesterday' },
];

export function HostDashboard({ via }: { via: Via }) {
  const t = useTranslations('host');
  const p = useTranslations(via === 'studio' ? 'studio' : 'personal');
  const cfg = EVENT_TYPE_CONFIG[EVENT.type];
  const plan = PLANS.find((x) => x.id === 'event-25g-6m')!;
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [contact, setContact] = useState('');
  const [sent, setSent] = useState(false);

  // Direct host = owner of a personal workspace. Studio client = host role in a studio workspace.
  const ctx =
    via === 'direct'
      ? ({ role: 'owner', workspaceType: 'personal' } as const)
      : ({ role: 'host', workspaceType: 'studio', hostCanUpload: false } as const);
  const allowed = (a: Action) => can(ctx, a);
  // A studio's client invites guests; "Deliver to client" is the studio's own wording.
  const inviteLabel = via === 'direct' ? p('deliver') : t('inviteGuests');
  const usedGb = 9.4;
  const pct = Math.round((usedGb / plan.storageGb) * 100);
  const totalPhotos = ALBUMS.reduce((n, a) => n + a.photos, 0);

  return (
    <div className="min-h-screen bg-[#f6f3ee]">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-[#f6f3ee]/85 backdrop-blur-xl">
        <div className="container flex h-16 items-center justify-between">
          <Logo />
          <div className="flex rounded-full bg-white p-1 text-sm shadow-sm">
            {(['direct', 'studio'] as const).map((v) => (
              <Link
                key={v}
                href={v === 'direct' ? '/demo/host' : '/demo/host?via=studio'}
                className={cn(
                  'rounded-full px-3.5 py-1.5 transition',
                  v === via ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink',
                )}
              >
                {v === 'direct' ? 'My own event' : 'Invited by a studio'}
              </Link>
            ))}
          </div>
          <div className="hidden items-center gap-3 sm:flex">
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
              Preview data
            </span>
            <span className="text-sm text-ink/60">
              {via === 'direct' ? p('workspace') : 'Lakshmi Iyer'}
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-rose-200 to-amber-200 text-sm font-semibold">
              LI
            </span>
          </div>
        </div>
      </header>

      <main className="container py-8">
        <p className="text-sm text-ink/50">{t('greeting', { name: 'Lakshmi' })}</p>
        <h1 className="font-display text-4xl font-medium tracking-tight">
          {via === 'direct' ? p('events') : t('yourEvent')}
        </h1>

        {/* Event hero */}
        <section className="relative isolate mt-6 overflow-hidden rounded-[2rem] text-white shadow-lift">
          <EventBackground type={EVENT.type} />
          <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/20 to-transparent" />
          <div className="relative flex min-h-[300px] flex-col justify-between gap-8 p-8 pb-20 md:flex-row md:items-end">
            <div>
              <span className="glass inline-flex rounded-full px-3 py-1 text-xs">
                {cfg.emoji} {cfg.label} · {EVENT.date}
              </span>
              <h2 className="mt-4 font-display text-5xl font-medium">{EVENT.title}</h2>
              <p className="mt-2 text-white/75">
                {via === 'direct'
                  ? `${p('host')} · ${p('byline', { name: 'Lakshmi Iyer' })}`
                  : `${p('host')} · ${t('studioDelivered', { studio: 'Lumen Studio' })}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="gold">
                <Link href={`/demo/${EVENT.type}`}>
                  <Eye className="h-4 w-4" /> {t('openGallery')}
                </Link>
              </Button>
              <Button
                variant="glass"
                disabled={!allowed('photo.upload')}
                title={allowed('photo.upload') ? undefined : t('uploadOff')}
              >
                <Upload className="h-4 w-4" /> {t('upload')}
              </Button>
              <Button
                variant="glass"
                disabled={!allowed('member.invite')}
                onClick={() =>
                  document.getElementById('invite')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                <Send className="h-4 w-4" /> {inviteLabel}
              </Button>
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon={Images} label={t('photos')} value={totalPhotos.toLocaleString('en-IN')} />
          <Stat icon={Users} label={p('guests')} value={String(PEOPLE.length + 21)} />
          {via === 'direct' ? (
            <>
              <div className="flex items-center gap-4 rounded-3xl bg-white p-6 shadow-sm">
                <Ring pct={pct} />
                <div>
                  <p className="text-sm text-ink/50">{t('storage')}</p>
                  <p className="font-display text-2xl">
                    {usedGb} GB <span className="text-base text-ink/40">/ {plan.storageGb} GB</span>
                  </p>
                </div>
              </div>
              <Stat icon={CalendarDays} label={t('daysLeft')} value="161" />
            </>
          ) : (
            <div className="rounded-3xl bg-ink p-6 text-ivory shadow-sm sm:col-span-2">
              <p className="font-display text-xl">
                {t('studioDelivered', { studio: 'Lumen Studio' })}
              </p>
              <p className="mt-1 text-sm text-ivory/60">{t('studioPays')}</p>
              <Button variant="gold" size="sm" className="mt-4">
                <Phone className="h-4 w-4" /> {t('contactStudio')}
              </Button>
            </div>
          )}
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            {/* Albums */}
            <section className="rounded-3xl bg-white p-6 shadow-sm">
              <h3 className="font-display text-2xl">{t('albums')}</h3>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {ALBUMS.map((a, i) => (
                  <Link
                    key={a.name}
                    href={`/demo/${EVENT.type}`}
                    className="group overflow-hidden rounded-2xl border border-ink/5"
                  >
                    <div className="grid grid-cols-3 gap-0.5 overflow-hidden">
                      {[0, 1, 2].map((k) => (
                        <PhotoTile
                          key={k}
                          theme={cfg.theme}
                          seed={i * 10 + k + 3}
                          ratio="1 / 1"
                          className="transition-transform duration-700 group-hover:scale-105"
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between p-4">
                      <div>
                        <p className="font-medium">{a.name}</p>
                        <p className="text-sm text-ink/50">
                          {a.photos} {t('photos').toLowerCase()}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs',
                          a.shared < 26
                            ? 'bg-violet-50 text-violet-700'
                            : 'bg-emerald-50 text-emerald-700',
                        )}
                      >
                        {a.shared < 26 ? (
                          <FolderLock className="h-3 w-3" />
                        ) : (
                          <Users className="h-3 w-3" />
                        )}{' '}
                        {a.shared} people
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            {/* People */}
            <section className="rounded-3xl bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl">{p('guests')}</h3>
                <span className="text-sm text-ink/50">{PEOPLE.length + 21} total</span>
              </div>
              <ul className="mt-4 divide-y divide-ink/5">
                {PEOPLE.map((m) => (
                  <li key={m.name} className="flex items-center gap-4 py-3.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-100 to-rose-100 text-sm font-semibold">
                      {m.name
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{m.name}</p>
                      <p className="truncate text-sm text-ink/50">{m.contact}</p>
                    </div>
                    <span className="hidden text-sm text-ink/60 md:inline">
                      {m.albums === 4 ? t('allAlbums') : t('nAlbums', { n: m.albums })}
                    </span>
                    <span
                      className={cn(
                        'hidden items-center gap-1 text-xs sm:inline-flex',
                        m.dl ? 'text-ink/70' : 'text-ink/30',
                      )}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {m.dl ? 'On' : 'Off'}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-1 text-xs font-medium',
                        m.status === 'joined'
                          ? 'bg-emerald-50 text-emerald-700'
                          : m.status === 'invited'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-stone-100 text-stone-500',
                      )}
                    >
                      {t(`status.${m.status}`)}
                    </span>
                    <button
                      aria-label={t('revoke')}
                      title={t('revoke')}
                      className="grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="space-y-6">
            {/* Invite */}
            <section id="invite" className="scroll-mt-24 rounded-3xl bg-white p-6 shadow-sm">
              <h3 className="font-display text-2xl">{inviteLabel}</h3>
              <p className="mt-1 text-sm text-ink/50">{t('inviteVia')}</p>
              <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-ink/5 p-1 text-sm">
                {(
                  [
                    ['whatsapp', MessageCircle, 'WhatsApp'],
                    ['sms', Phone, 'SMS'],
                    ['email', Mail, 'Email'],
                  ] as const
                ).map(([c, Icon, label]) => (
                  <button
                    key={c}
                    onClick={() => {
                      setChannel(c);
                      setSent(false);
                    }}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 rounded-xl py-2 transition',
                      channel === c ? 'bg-white shadow-sm' : 'text-ink/60',
                    )}
                  >
                    <Icon className="h-4 w-4" /> {label}
                  </button>
                ))}
              </div>
              <form
                className="mt-4 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (contact.trim()) {
                    setSent(true);
                    setContact('');
                  }
                }}
              >
                <input
                  value={contact}
                  onChange={(e) => {
                    setContact(e.target.value);
                    setSent(false);
                  }}
                  placeholder={t(`invitePlaceholder.${channel}`)}
                  inputMode={channel === 'email' ? 'email' : 'tel'}
                  className="h-12 w-full rounded-2xl border border-ink/10 px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
                />
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {ALBUMS.map((a) => (
                    <span key={a.name} className="rounded-full bg-ink/5 px-2.5 py-1">
                      {a.name}
                    </span>
                  ))}
                </div>
                <Button type="submit" className="w-full" disabled={!allowed('member.invite')}>
                  {sent ? (
                    <>
                      <Check className="h-4 w-4" /> Invite queued (preview)
                    </>
                  ) : (
                    <>
                      {t('sendInvite')} <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
                <p className="text-xs leading-relaxed text-ink/50">{t('inviteNote')}</p>
              </form>
            </section>

            {/* Plan / studio */}
            {via === 'direct' && (
              <section className="rounded-3xl bg-gradient-to-br from-ink to-ink-700 p-6 text-ivory shadow-sm">
                <p className="text-xs uppercase tracking-[0.18em] text-gold-light">{p('plan')}</p>
                <p className="mt-2 font-display text-2xl">
                  {plan.name} · {plan.storageGb} GB
                </p>
                <p className="mt-1 text-sm text-ivory/60">
                  {t('planEnds', { date: '1 May 2027' })} · {formatInr(plan.pricePaise)}
                </p>
                <div className="mt-5 flex gap-2">
                  <Button variant="gold" size="sm">
                    {t('extend')}
                  </Button>
                  <Button variant="glass" size="sm">
                    <Receipt className="h-4 w-4" /> {p('invoice')}
                  </Button>
                </div>
              </section>
            )}

            {/* Activity */}
            <section className="rounded-3xl bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl">{t('activity')}</h3>
                <MoreHorizontal className="h-5 w-5 text-ink/30" />
              </div>
              <ol className="mt-4 space-y-4">
                {ACTIVITY.map((a, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-gold" />
                    <p className="flex-1">
                      <span className="font-medium">{a.who}</span>{' '}
                      <span className="text-ink/60">{a.what}</span>
                    </p>
                    <span className="shrink-0 text-ink/40">{a.when}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Trash: owner only */}
            {allowed('content.restore') && (
              <section className="flex items-center gap-4 rounded-3xl border border-dashed border-ink/15 p-5 text-sm">
                <Trash2 className="h-5 w-5 text-ink/40" />
                <div className="flex-1">
                  <p className="font-medium">{t('trash')} · 3</p>
                  <p className="text-ink/50">{t('trashNote')}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-ink/30" />
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Images; label: string; value: string }) {
  return (
    <div className="rounded-3xl bg-white p-6 shadow-sm">
      <Icon className="h-5 w-5 text-gold-dark" />
      <p className="mt-4 font-display text-3xl">{value}</p>
      <p className="text-sm text-ink/50">{label}</p>
    </div>
  );
}

function Ring({ pct }: { pct: number }) {
  return (
    <div className="relative h-16 w-16 shrink-0">
      <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="#0c0a0912" strokeWidth="3.5" />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          fill="none"
          stroke="#c9a45c"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * 97.4} 97.4`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-medium">{pct}%</span>
    </div>
  );
}
