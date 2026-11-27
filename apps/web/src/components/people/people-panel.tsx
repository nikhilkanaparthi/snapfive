'use client';

import { APP_NAME, createInviteSchema } from '@snap5/shared';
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
  Plus,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PhoneInput } from '@/components/ui/phone-input';
import { api, ApiError, type AlbumSummary, type People, type Person } from '@/lib/api';
import { cn } from '@/lib/utils';

type Channel = 'whatsapp' | 'sms' | 'email' | 'link';
const ROLE = { host: 'Host', viewer: 'Guest' } as const;
const errMsg = (e: unknown) =>
  e instanceof ApiError
    ? e.message
    : e && typeof e === 'object' && 'issues' in e
      ? (e as { issues: { message: string }[] }).issues[0]!.message
      : (e as Error).message;

export function PeoplePanel({
  eventId,
  eventTitle,
  albums,
  onClose,
}: {
  eventId: string;
  eventTitle: string;
  albums: AlbumSummary[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const key = ['people', eventId];
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api<People>(`/events/${eventId}/people`),
  });
  const set = (v: People) => qc.setQueryData(key, v);
  const [tab, setTab] = useState<'people' | 'groups'>('people');
  const [err, setErr] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: object }) =>
      api<People>(`/events/${eventId}/members/${id}`, { method: 'PATCH', body }),
    onSuccess: set,
    onError: (e) => setErr(errMsg(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/events/${eventId}/members/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e) => setErr(errMsg(e)),
  });
  const revokeInvite = useMutation({
    mutationFn: (id: string) => api(`/events/${eventId}/invites/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="h-full w-full max-w-xl overflow-y-auto bg-ivory p-7 text-ink shadow-lift [animation:fade-up_.25s_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl">People</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-ink/5 p-1 text-sm">
          {(['people', 'groups'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                'rounded-xl py-2 capitalize transition',
                tab === t ? 'bg-white shadow-sm' : 'text-ink/60',
              )}
            >
              {t === 'people' ? 'People' : 'Guest groups'}
            </button>
          ))}
        </div>
        {isLoading || !data ? (
          <Loader2 className="mt-8 h-5 w-5 animate-spin text-gold-dark" />
        ) : tab === 'people' ? (
          <>
            <InviteForm
              eventId={eventId}
              eventTitle={eventTitle}
              albums={albums}
              people={data}
              onDone={() => qc.invalidateQueries({ queryKey: key })}
            />
            <p className="mt-8 text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
              On this event · {data.members.length}
            </p>
            <ul className="mt-3 space-y-2">
              {data.members.map((m) => (
                <MemberRow
                  key={m.memberId}
                  m={m}
                  people={data}
                  albums={albums}
                  onChange={(body) => update.mutate({ id: m.memberId, body })}
                  onRemove={() => {
                    if (
                      window.confirm(
                        `Remove ${m.name ?? m.phone ?? m.email}? They lose access immediately.`,
                      )
                    )
                      revoke.mutate(m.memberId);
                  }}
                />
              ))}
              {!data.members.length && (
                <li className="rounded-2xl border border-dashed border-ink/15 p-5 text-center text-sm text-ink/50">
                  No one yet — invite your first guests above.
                </li>
              )}
            </ul>
            {data.invites.length > 0 && (
              <>
                <p className="mt-8 text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
                  Pending invites
                </p>
                <ul className="mt-3 space-y-2">
                  {data.invites.map((i) => (
                    <li
                      key={i.id}
                      className="flex items-center gap-3 rounded-2xl bg-ink/[0.03] px-4 py-3 text-sm"
                    >
                      <Link2 className="h-4 w-4 text-ink/40" />
                      <span className="flex-1 truncate">
                        {i.target} · {ROLE[i.role]}
                      </span>
                      <span className="text-ink/40">{i.channel}</span>
                      <button
                        onClick={() => revokeInvite.mutate(i.id)}
                        aria-label="Revoke invite"
                        className="text-ink/50 hover:text-rose-600"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <Groups eventId={eventId} albums={albums} people={data} onSaved={set} />
        )}
        {err && (
          <p role="alert" className="mt-4 text-sm text-rose-600">
            {err}
          </p>
        )}
      </aside>
    </div>
  );
}

function InviteForm({
  eventId,
  eventTitle,
  albums,
  people,
  onDone,
}: {
  eventId: string;
  eventTitle: string;
  albums: AlbumSummary[];
  people: People;
  onDone: () => void;
}) {
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [value, setValue] = useState(''); // phone: E.164 once valid
  const [inputKey, setInputKey] = useState(0);
  const [role, setRole] = useState<'host' | 'viewer'>('viewer');
  const [access, setAccess] = useState<'all' | 'selected' | 'group'>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [groupId, setGroupId] = useState('');
  const [dl, setDl] = useState(false);
  const [result, setResult] = useState<{ link: string; target: string; channel: Channel } | null>(
    null,
  );
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const send = useMutation({
    mutationFn: () => {
      const isEmail = channel === 'email';
      if (!isEmail && !value)
        throw new Error('Enter a valid mobile number for the selected country');
      const body = createInviteSchema.parse({
        role,
        ...(isEmail ? { email: value } : { phone: value }),
        channel,
        ...(role === 'viewer' && access === 'selected' ? { albumIds: picked } : {}),
        ...(role === 'viewer' && access === 'group' && groupId ? { groupId } : {}),
        canDownload: role === 'viewer' ? dl : true,
      });
      return api<{ link: string; target: string; channel: Channel }>(`/events/${eventId}/invites`, {
        method: 'POST',
        body,
      });
    },
    onSuccess: (r) => {
      setResult(r);
      setValue('');
      setInputKey((k) => k + 1);
      onDone();
    },
    onError: (e) => setErr(errMsg(e)),
  });

  if (result)
    return (
      <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm">
        <p className="flex items-center gap-2 font-medium text-emerald-900">
          <Check className="h-4 w-4" />{' '}
          {result.channel === 'link' ? 'Invite link ready' : `Invite sent by ${result.channel}`}
        </p>
        <p className="mt-1 text-emerald-900/70">
          Works once, only for {result.target}, expires in 7 days.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(result.link);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{' '}
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          {result.target.startsWith('+') && (
            <Button asChild size="sm" className="bg-[#128C7E] hover:bg-[#0f7a6e]">
              <a
                target="_blank"
                rel="noopener noreferrer"
                href={`https://wa.me/${result.target.replace(/\D/g, '')}?text=${encodeURIComponent(`You're invited to see photos from “${eventTitle}” on ${APP_NAME}: ${result.link}`)}`}
              >
                <MessageCircle className="h-4 w-4" /> Open WhatsApp
              </a>
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setResult(null)}>
            <Plus className="h-4 w-4" /> Invite another
          </Button>
        </div>
      </div>
    );

  return (
    <form
      className="mt-6 space-y-3 rounded-3xl bg-white p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        send.mutate();
      }}
    >
      <p className="font-medium">Invite people</p>
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-ink/5 p-1 text-xs">
        {(
          [
            ['whatsapp', MessageCircle, 'WhatsApp'],
            ['sms', Phone, 'SMS'],
            ['email', Mail, 'Email'],
            ['link', Link2, 'Link'],
          ] as const
        ).map(([c, Icon, l]) => (
          <button
            type="button"
            key={c}
            onClick={() => {
              setChannel(c);
              setValue('');
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1 rounded-xl py-2',
              channel === c ? 'bg-white shadow-sm' : 'text-ink/60',
            )}
          >
            <Icon className="h-3.5 w-3.5" /> {l}
          </button>
        ))}
      </div>
      {channel === 'email' ? (
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="name@example.com"
          inputMode="email"
          className="h-11 w-full rounded-2xl border border-ink/10 px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
        />
      ) : (
        <PhoneInput key={inputKey} onChange={(v) => setValue(v.e164)} />
      )}
      {people.assignableRoles.length > 1 && (
        <div className="flex gap-2 text-sm">
          {people.assignableRoles.map((r) => (
            <button
              type="button"
              key={r}
              onClick={() => setRole(r)}
              className={cn(
                'flex-1 rounded-xl border px-3 py-2',
                role === r ? 'border-gold bg-gold/10' : 'border-ink/10',
              )}
            >
              {r === 'host' ? (
                <>
                  <Crown className="mr-1 inline h-3.5 w-3.5" /> Host (client)
                </>
              ) : (
                'Guest'
              )}
            </button>
          ))}
        </div>
      )}
      {role === 'viewer' && (
        <>
          <select
            value={access}
            onChange={(e) => setAccess(e.target.value as typeof access)}
            className="h-11 w-full rounded-2xl border border-ink/10 bg-white px-3 text-sm"
          >
            <option value="all">Can see all albums</option>
            <option value="selected">Only selected albums…</option>
            {people.groups.length > 0 && <option value="group">Part of a guest group…</option>}
          </select>
          {access === 'selected' && (
            <div className="flex flex-wrap gap-1.5">
              {albums.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  onClick={() =>
                    setPicked((p) =>
                      p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p, a.id],
                    )
                  }
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs',
                    picked.includes(a.id) ? 'border-gold bg-gold/15' : 'border-ink/10',
                  )}
                >
                  {a.name}
                </button>
              ))}
            </div>
          )}
          {access === 'group' && (
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="h-11 w-full rounded-2xl border border-ink/10 bg-white px-3 text-sm"
            >
              <option value="">Choose a group</option>
              {people.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={dl}
              onChange={(e) => setDl(e.target.checked)}
              className="h-4 w-4 accent-[#c9a45c]"
            />{' '}
            Allow downloads (web size)
          </label>
        </>
      )}
      <Button type="submit" className="w-full" disabled={send.isPending}>
        {send.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : channel === 'link' ? (
          'Create invite link'
        ) : (
          'Send invite'
        )}
      </Button>
      {err && <p className="text-sm text-rose-600">{err}</p>}
    </form>
  );
}

function MemberRow({
  m,
  people,
  albums,
  onChange,
  onRemove,
}: {
  m: Person;
  people: People;
  albums: AlbumSummary[];
  onChange: (b: object) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const label = m.name ?? m.phone ?? m.email ?? 'Guest';
  const group = people.groups.find((g) => g.id === m.groupId);
  const scope =
    m.role === 'host'
      ? 'All albums'
      : m.albumAccess === 'all'
        ? 'All albums'
        : group
          ? group.name
          : `${m.albumIds.length} album${m.albumIds.length === 1 ? '' : 's'}`;
  return (
    <li className="rounded-2xl border border-ink/10 bg-white">
      <div className="flex items-center gap-3 p-3">
        <span
          className={cn(
            'grid h-10 w-10 place-items-center rounded-full text-sm font-semibold',
            m.role === 'host'
              ? 'bg-ink text-gold-light'
              : 'bg-gradient-to-br from-amber-100 to-rose-100',
          )}
        >
          {m.role === 'host' ? <Crown className="h-4 w-4" /> : label.slice(0, 1).toUpperCase()}
        </span>
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <p className="truncate text-sm font-medium">
            {label} {m.isYou && <span className="text-ink/40">(you)</span>}
          </p>
          <p className="truncate text-xs text-ink/50">
            {ROLE[m.role]} · {scope}
            {m.role === 'viewer' && m.canDownload ? ' · downloads' : ''}
          </p>
        </button>
        {!m.isYou && (
          <button
            onClick={onRemove}
            aria-label="Remove access"
            className="grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-rose-50 hover:text-rose-600"
          >
            <UserMinus className="h-4 w-4" />
          </button>
        )}
      </div>
      {open && !m.isYou && (
        <div className="space-y-3 border-t border-ink/5 p-3 text-sm">
          {people.assignableRoles.length > 1 && (
            <select
              value={m.role}
              onChange={(e) => onChange({ role: e.target.value })}
              className="h-10 w-full rounded-xl border border-ink/10 bg-white px-3"
            >
              {people.assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE[r]}
                </option>
              ))}
            </select>
          )}
          {m.role === 'viewer' && (
            <>
              <select
                value={m.groupId ? `g:${m.groupId}` : m.albumAccess}
                className="h-10 w-full rounded-xl border border-ink/10 bg-white px-3"
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'all') onChange({ albumAccess: 'all', groupId: null });
                  else if (v === 'selected') onChange({ albumAccess: 'selected', groupId: null });
                  else onChange({ albumAccess: 'selected', groupId: v.slice(2), albumIds: [] });
                }}
              >
                <option value="all">All albums</option>
                <option value="selected">Selected albums</option>
                {people.groups.map((g) => (
                  <option key={g.id} value={`g:${g.id}`}>
                    Group: {g.name}
                  </option>
                ))}
              </select>
              {m.albumAccess === 'selected' && !m.groupId && (
                <div className="flex flex-wrap gap-1.5">
                  {albums.map((a) => {
                    const on = m.albumIds.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        onClick={() =>
                          onChange({
                            albumIds: on
                              ? m.albumIds.filter((x) => x !== a.id)
                              : [...m.albumIds, a.id],
                          })
                        }
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs',
                          on ? 'border-gold bg-gold/15' : 'border-ink/10',
                        )}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={m.canDownload}
                  onChange={(e) => onChange({ canDownload: e.target.checked })}
                  className="h-4 w-4 accent-[#c9a45c]"
                />{' '}
                Can download (web size)
              </label>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Groups({
  eventId,
  albums,
  people,
  onSaved,
}: {
  eventId: string;
  albums: AlbumSummary[];
  people: People;
  onSaved: (p: People) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (v: { id?: string; name: string; albumIds: string[] }) =>
      api<People>(`/events/${eventId}/groups${v.id ? `/${v.id}` : ''}`, {
        method: v.id ? 'PUT' : 'POST',
        body: { name: v.name, albumIds: v.albumIds },
      }),
    onSuccess: (p) => {
      onSaved(p);
      setName('');
      setPicked([]);
    },
    onError: (e) => setErr(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/events/${eventId}/groups/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['people', eventId] }),
  });
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  return (
    <div className="mt-6 space-y-4">
      <p className="text-sm text-ink/60">
        Group guests (like “Bride’s family”) and choose which albums each group sees. Changes apply
        instantly.
      </p>
      {people.groups.map((g) => (
        <div key={g.id} className="rounded-2xl border border-ink/10 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 font-medium">
              <Users className="h-4 w-4 text-gold-dark" /> {g.name}{' '}
              <span className="text-xs text-ink/40">
                {people.members.filter((m) => m.groupId === g.id).length} people
              </span>
            </p>
            <button
              onClick={() => remove.mutate(g.id)}
              aria-label="Delete group"
              className="text-ink/40 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {albums.map((a) => {
              const on = g.albumIds.includes(a.id);
              return (
                <button
                  key={a.id}
                  onClick={() =>
                    save.mutate({ id: g.id, name: g.name, albumIds: toggle(g.albumIds, a.id) })
                  }
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs',
                    on ? 'border-gold bg-gold/15' : 'border-ink/10',
                  )}
                >
                  {a.name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <form
        className="rounded-2xl border border-dashed border-ink/20 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErr(null);
          if (name.trim()) save.mutate({ name: name.trim(), albumIds: picked });
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New group name"
          maxLength={60}
          className="h-10 w-full rounded-xl border border-ink/10 bg-white px-3 text-sm"
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {albums.map((a) => (
            <button
              type="button"
              key={a.id}
              onClick={() => setPicked(toggle(picked, a.id))}
              className={cn(
                'rounded-full border px-3 py-1 text-xs',
                picked.includes(a.id) ? 'border-gold bg-gold/15' : 'border-ink/10',
              )}
            >
              {a.name}
            </button>
          ))}
        </div>
        <Button size="sm" className="mt-3" type="submit" disabled={save.isPending}>
          <Plus className="h-4 w-4" /> Create group
        </Button>
        {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      </form>
    </div>
  );
}
