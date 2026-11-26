'use client';

import { TRASH_RETENTION_DAYS } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, FolderOpen, Image as ImageIcon, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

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
  const restore = useMutation({
    mutationFn: (b: { kind: 'event' | 'album' | 'photo'; ids: string[] }) =>
      api(`/workspaces/${workspace.id}/trash/restore`, { method: 'POST', body: b }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['events', workspace.id] });
    },
  });
  const empty = data && !data.events.length && !data.albums.length && !data.photos.length;

  const Row = ({
    icon: Icon,
    title,
    sub,
    deletedAt,
    onRestore,
  }: {
    icon: typeof ImageIcon;
    title: string;
    sub: string;
    deletedAt: string;
    onRestore: () => void;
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
      <Button variant="outline" size="sm" onClick={onRestore} disabled={restore.isPending}>
        <RotateCcw className="h-4 w-4" /> Restore
      </Button>
    </li>
  );

  return (
    <>
      <h1 className="font-display text-4xl font-medium tracking-tight">Trash</h1>
      <p className="mt-2 text-ink/60">
        Only you can see and restore deleted items. They’re removed for good after{' '}
        {TRASH_RETENTION_DAYS} days.
      </p>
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
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
