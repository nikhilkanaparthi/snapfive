'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Activity, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

interface Row {
  id: string;
  action: string;
  entity_type: string;
  meta: Record<string, unknown> | null;
  created_at: string;
  actor_name: string | null;
  actor_contact: string | null;
}

const LABEL: Record<string, string> = {
  'workspace.create': 'created the workspace',
  'staff.invite': 'invited a team member',
  'staff.join': 'joined the team',
  'staff.remove': 'removed a team member',
  'staff.invite_revoke': 'revoked a team invite',
  'client.create': 'added a client',
  'client.delete': 'removed a client',
  'event.create': 'created an event',
  'event.delete': 'moved an event to trash',
  'event.restore': 'restored an event',
  'album.delete': 'moved an album to trash',
  'album.restore': 'restored an album',
  'photo.delete': 'moved photos to trash',
  'photo.restore': 'restored photos',
  'member.invite': 'sent an invite',
  'member.join': 'joined an event',
  'member.update': 'changed someone’s access',
  'member.revoke': 'removed someone’s access',
  'invite.revoke': 'revoked an invite',
  'group.create': 'created a guest group',
  'group.update': 'changed a guest group',
};

/** Owner-only activity log: every delete, restore, invite and access change. */
export function ActivityView({ workspaceId }: { workspaceId: string }) {
  const q = useInfiniteQuery({
    queryKey: ['audit', workspaceId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Row[]>(
        `/workspaces/${workspaceId}/audit${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => (last.length === 100 ? last[99]!.created_at : null),
  });
  const rows = q.data?.pages.flat() ?? [];
  return (
    <>
      <h1 className="font-display text-4xl font-medium tracking-tight">Activity</h1>
      <p className="mt-2 text-ink/60">
        Every delete, restore, invite and access change — visible only to you.
      </p>
      <section className="mt-8 rounded-3xl bg-white p-6 shadow-sm">
        {q.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-gold-dark" />
        ) : (
          <ol className="space-y-4">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-3 text-sm">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold/15">
                  <Activity className="h-3.5 w-3.5 text-gold-dark" />
                </span>
                <p className="flex-1">
                  <span className="font-medium">
                    {r.actor_name ?? r.actor_contact ?? 'Someone'}
                  </span>{' '}
                  <span className="text-ink/70">{LABEL[r.action] ?? r.action}</span>
                  {typeof r.meta?.target === 'string' && (
                    <span className="text-ink/50"> · {r.meta.target}</span>
                  )}
                </p>
                <time className="shrink-0 text-ink/40">
                  {new Date(r.created_at).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </li>
            ))}
            {!rows.length && <li className="text-ink/50">No activity yet.</li>}
          </ol>
        )}
        {q.hasNextPage && (
          <Button variant="outline" className="mt-6" onClick={() => void q.fetchNextPage()}>
            Load more
          </Button>
        )}
      </section>
    </>
  );
}
