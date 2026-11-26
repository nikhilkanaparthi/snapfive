'use client';

import { ZIP_TTL_HOURS } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FolderDown, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, ApiError, formatBytes } from '@/lib/api';

interface ExportItem {
  id: string;
  status: 'queued' | 'building' | 'ready' | 'failed' | 'expired';
  quality: 'original' | 'web';
  albumId: string | null;
  createdAt: string;
  expiresAt: string;
}
interface ExportDetail extends ExportItem {
  photoCount: number;
  totalBytes: number | null;
  parts: { url: string; bytes: number; count: number }[];
}

/**
 * Album/event ZIPs are built in the background, split into parts, and the
 * links work only for you and expire after ZIP_TTL_HOURS.
 */
export function DownloadsPanel({
  eventId,
  album,
  onClose,
}: {
  eventId: string;
  album: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const key = ['downloads', eventId];
  const { data: list } = useQuery({
    queryKey: key,
    queryFn: () => api<ExportItem[]>(`/events/${eventId}/downloads`),
    refetchInterval: (q) =>
      q.state.data?.some((e) => e.status === 'queued' || e.status === 'building') ? 3000 : false,
  });
  const start = useMutation({
    mutationFn: (albumId?: string) =>
      api(`/events/${eventId}/downloads`, { method: 'POST', body: albumId ? { albumId } : {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="h-full w-full max-w-md overflow-y-auto bg-ivory p-7 text-ink shadow-lift [animation:fade-up_.25s_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl">Download</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-sm text-ink/60">
          We prepare a ZIP in the background. Links work only for you and expire after{' '}
          {ZIP_TTL_HOURS} hours.
        </p>
        <div className="mt-6 grid gap-2">
          {album && (
            <Button
              variant="outline"
              onClick={() => start.mutate(album.id)}
              disabled={start.isPending}
            >
              <FolderDown className="h-4 w-4" /> Download “{album.name}”
            </Button>
          )}
          <Button onClick={() => start.mutate(undefined)} disabled={start.isPending}>
            {start.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Download className="h-4 w-4" /> Download everything
              </>
            )}
          </Button>
          {start.error && (
            <p className="text-sm text-rose-600">
              {start.error instanceof ApiError
                ? start.error.message
                : (start.error as Error).message}
            </p>
          )}
        </div>
        <ul className="mt-8 space-y-3">
          {list?.map((e) => (
            <ExportRow key={e.id} item={e} />
          ))}
          {list && !list.length && <li className="text-sm text-ink/50">No downloads yet.</li>}
        </ul>
      </aside>
    </div>
  );
}

function ExportRow({ item }: { item: ExportItem }) {
  // Parts get a fresh short-lived signed URL each time we ask.
  const { data, refetch, isFetching } = useQuery({
    queryKey: ['download', item.id],
    queryFn: () => api<ExportDetail>(`/downloads/${item.id}`),
    enabled: item.status === 'ready',
    staleTime: 60_000,
  });
  return (
    <li className="rounded-2xl border border-ink/10 bg-white p-4 text-sm">
      <div className="flex items-center justify-between">
        <span className="font-medium">
          {item.albumId ? 'Album' : 'Whole event'} ·{' '}
          {item.quality === 'original' ? 'originals' : 'web size'}
        </span>
        <span className="text-xs text-ink/50">
          {item.status === 'ready'
            ? `until ${new Date(item.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
            : item.status}
        </span>
      </div>
      {(item.status === 'queued' || item.status === 'building') && (
        <p className="mt-2 flex items-center gap-2 text-ink/60">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Preparing your ZIP…
        </p>
      )}
      {item.status === 'failed' && (
        <p className="mt-2 text-rose-600">Something went wrong. Please try again.</p>
      )}
      {data?.parts.map((p, i) => (
        <a
          key={i}
          href={p.url}
          onClick={() => setTimeout(() => void refetch(), 1000)}
          className="mt-2 flex items-center justify-between rounded-xl bg-ink/[0.04] px-3 py-2 hover:bg-gold/15"
        >
          <span className="flex items-center gap-2">
            <Download className="h-3.5 w-3.5" /> Part {i + 1} · {p.count} photos
          </span>
          <span className="text-ink/50">{formatBytes(p.bytes)}</span>
        </a>
      ))}
      {isFetching && <Loader2 className="mt-2 h-3.5 w-3.5 animate-spin text-ink/40" />}
    </li>
  );
}
