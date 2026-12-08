'use client';

import { createEventSchema, EVENT_TYPE_CONFIG, EVENT_TYPES, type EventType } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { api, ApiError, type Client } from '@/lib/api';
import { cn } from '@/lib/utils';

export function NewEventDialog({
  workspaceId,
  studio,
  onClose,
}: {
  workspaceId: string;
  studio: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [type, setType] = useState<EventType>('wedding');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [clientId, setClientId] = useState('');
  const [newClient, setNewClient] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const clients = useQuery({
    queryKey: ['clients', workspaceId],
    queryFn: () => api<Client[]>(`/workspaces/${workspaceId}/clients`),
    enabled: studio,
  });
  const cfg = EVENT_TYPE_CONFIG[type];

  const create = useMutation({
    mutationFn: async () => {
      let cid = clientId || undefined;
      if (studio && clientId === '__new') {
        const c = await api<Client>(`/workspaces/${workspaceId}/clients`, {
          method: 'POST',
          body: { name: newClient.trim() },
        });
        cid = c.id;
      }
      const body = createEventSchema.parse({
        type,
        title: title.trim(),
        ...(date ? { eventDate: date } : {}),
        ...(cid ? { clientId: cid } : {}),
        useAlbumTemplates: true,
      });
      return api<{ id: string }>(`/workspaces/${workspaceId}/events`, { method: 'POST', body });
    },
    onSuccess: (ev) => {
      void qc.invalidateQueries({ queryKey: ['events', workspaceId] });
      router.push(`/events/${ev.id}`);
    },
    onError: (e) =>
      setErr(
        e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong',
      ),
  });

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="grid w-full max-w-4xl overflow-hidden rounded-[2rem] bg-ivory shadow-lift [animation:fade-up_.25s_ease-out] md:grid-cols-[1fr_1.1fr]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={cn(
            'relative isolate hidden min-h-[520px] md:block',
            cfg.theme.dark ? 'text-white' : 'text-ink',
          )}
        >
          <div key={type} className="absolute inset-0 [animation:fade-up_.8s_ease-out_both]">
            <EventBackground type={type} />
          </div>
          <div className="relative flex h-full flex-col justify-end p-8">
            <p className="text-xs uppercase tracking-[0.3em] opacity-70">
              {cfg.emoji} {cfg.label}
            </p>
            <p className="mt-3 font-display text-4xl font-medium leading-tight">
              {title || 'Your event'}
            </p>
            <div className="mt-5 flex flex-wrap gap-1.5">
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
        </div>
        <form
          className="p-7"
          onSubmit={(e) => {
            e.preventDefault();
            setErr(null);
            create.mutate();
          }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-3xl">New event</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-4 text-sm font-medium">What kind of event?</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {EVENT_TYPES.map((et) => (
              <button
                type="button"
                key={et}
                onClick={() => setType(et)}
                className={cn(
                  'relative isolate h-16 overflow-hidden rounded-2xl text-left text-xs font-medium ring-2 transition',
                  et === type ? 'ring-gold' : 'ring-transparent hover:ring-ink/10',
                  EVENT_TYPE_CONFIG[et].theme.dark ? 'text-white' : 'text-ink',
                )}
              >
                <EventBackground type={et} />
                <span className="relative flex h-full items-end p-2.5">
                  {EVENT_TYPE_CONFIG[et].emoji} {EVENT_TYPE_CONFIG[et].label}
                </span>
              </button>
            ))}
          </div>
          <label className="mt-5 block">
            <span className="text-sm font-medium">Event name</span>
            <input
              autoFocus
              required
              minLength={2}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'wedding'
                  ? 'Riya & Kabir'
                  : type === 'birthday'
                    ? 'Aarav turns 5'
                    : 'Annual offsite'
              }
              className="mt-2 h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
          </label>
          <label className="mt-4 block">
            <span className="text-sm font-medium">
              Date <span className="text-ink/40">(optional)</span>
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-2 h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
          </label>
          {studio && (
            <div className="mt-4">
              <span className="text-sm font-medium">
                Client <span className="text-ink/40">(optional)</span>
              </span>
              <Select
                aria-label="Client"
                className="mt-2"
                value={clientId}
                onValueChange={setClientId}
                options={[
                  { value: '', label: 'No client yet' },
                  ...(clients.data ?? []).map((c) => ({ value: c.id, label: c.name })),
                  {
                    value: '__new',
                    label: 'New client…',
                    icon: <Plus className="h-4 w-4" />,
                    separator: true,
                  },
                ]}
              />
              {clientId === '__new' && (
                <input
                  required
                  minLength={2}
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value)}
                  placeholder="Client name"
                  className="mt-2 h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
                />
              )}
            </div>
          )}
          {err && (
            <p role="alert" className="mt-4 text-sm text-rose-600">
              {err}
            </p>
          )}
          <Button type="submit" className="mt-6 w-full" disabled={create.isPending}>
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create event'}
          </Button>
        </form>
      </div>
    </div>
  );
}
