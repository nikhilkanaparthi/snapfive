'use client';

import { TRASH_RETENTION_DAYS } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api';

interface Trash {
  events: { id: string; title: string; deletedAt: string }[];
  albums: { id: string; name: string; eventTitle: string; deletedAt: string }[];
  photos: {
    id: string;
    filename: string | null;
    eventTitle: string;
    albumName: string;
    deletedAt: string;
  }[];
}

const daysLeft = (iso: string) =>
  Math.max(0, TRASH_RETENTION_DAYS - Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

/** Owner-only trash for any workspace (studio dashboard and personal /host). */
export function TrashView({
  workspace,
}: {
  workspace: { id: string; role: 'owner' | 'studio_staff' };
}) {
  const qc = useQueryClient();
  const key = ['trash', workspace.id];
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api<Trash>(`/workspaces/${workspace.id}/trash`),
    enabled: workspace.role === 'owner',
  });
  const [error, setError] = useState<string | null>(null);
  const done = () => {
    setError(null);
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ['events', workspace.id] });
  };
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : (e as Error).message);
  type Target = { kind: 'event' | 'album' | 'photo'; ids: string[] };
  const restore = useMutation({
    mutationFn: (b: Target) =>
      api(`/workspaces/${workspace.id}/trash/restore`, { method: 'POST', body: b }),
    onSuccess: done,
    onError: fail,
  });
  // Permanent: the server asks for a recent sign-in and removes the files.
  const purge = useMutation({
    mutationFn: (b: Target | 'all') =>
      b === 'all'
        ? api(`/workspaces/${workspace.id}/trash/empty`, { method: 'POST' })
        : api(`/workspaces/${workspace.id}/trash/purge`, { method: 'POST', body: b }),
    onSuccess: done,
    onError: fail,
  });
  const busy = restore.isPending || purge.isPending;
  const deleteForever = (t: Target, name: string) => {
    if (window.confirm(`Delete “${name}” forever? This can’t be undone.`)) purge.mutate(t);
  };
  const empty = data && !data.events.length && !data.albums.length && !data.photos.length;

  const Row = ({
    icon: Icon,
    title,
    sub,
    deletedAt,
    onRestore,
    onPurge,
  }: {
    icon: typeof ImageIcon;
    title: string;
    sub: string;
    deletedAt: string;
    onRestore: () => void;
    onPurge: () => void;
  }) => (
    <li className="flex items-center gap-4 py-3.5">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink/5">
        <Icon className="h-4 w-4 text-ink/50" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{title}</p>
        <p className="truncate text-sm text-ink/50">
          {sub} · deleted permanently in {daysLeft(deletedAt)} days
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onRestore} disabled={busy}>
        <RotateCcw className="h-4 w-4" /> Restore
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onPurge}
        disabled={busy}
        aria-label={`Delete ${title} forever`}
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 className="h-4 w-4" />
        <span className="hidden sm:inline">Delete forever</span>
      </Button>
    </li>
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-medium tracking-tight">Trash</h1>
        {data && !empty && (
          <Button
            variant="outline"
            onClick={() => {
              if (
                window.confirm(
                  'Empty the trash? Everything in it is deleted forever. This can’t be undone.',
                )
              )
                purge.mutate('all');
            }}
            disabled={busy}
            className="border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
          >
            {purge.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}{' '}
            Empty trash
          </Button>
        )}
      </div>
      <p className="mt-2 text-ink/60">
        Only you can see and restore deleted items. Items in trash don’t use your storage. They’re
        removed for good after {TRASH_RETENTION_DAYS} days, or straight away with “Delete forever”.
      </p>
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-rose-500/10 px-4 py-2 text-sm text-rose-600">
          {error}
        </p>
      )}
      <section className="mt-8 rounded-3xl bg-white p-6 pb-4 shadow-sm">
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-gold-dark" />
        ) : empty ? (
          <p className="py-10 text-center text-ink/50">Trash is empty.</p>
        ) : (
          <ul className="divide-y divide-ink/5">
            {data?.events.map((e) => (
              <Row
                key={e.id}
                icon={CalendarDays}
                title={e.title}
                sub="Event"
                deletedAt={e.deletedAt}
                onRestore={() => restore.mutate({ kind: 'event', ids: [e.id] })}
                onPurge={() => deleteForever({ kind: 'event', ids: [e.id] }, e.title)}
              />
            ))}
            {data?.albums.map((a) => (
              <Row
                key={a.id}
                icon={FolderOpen}
                title={a.name}
                sub={`Album in ${a.eventTitle}`}
                deletedAt={a.deletedAt}
                onRestore={() => restore.mutate({ kind: 'album', ids: [a.id] })}
                onPurge={() => deleteForever({ kind: 'album', ids: [a.id] }, a.name)}
              />
            ))}
            {data?.photos.map((p) => (
              <Row
                key={p.id}
                icon={ImageIcon}
                title={p.filename ?? 'Photo'}
                sub={`${p.eventTitle} · ${p.albumName}`}
                deletedAt={p.deletedAt}
                onRestore={() => restore.mutate({ kind: 'photo', ids: [p.id] })}
                onPurge={() => deleteForever({ kind: 'photo', ids: [p.id] }, p.filename ?? 'Photo')}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
