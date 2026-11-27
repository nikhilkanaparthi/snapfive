'use client';

import {
  AlertTriangle,
  Check,
  ChevronDown,
  CloudOff,
  FolderUp,
  ImagePlus,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { UploadItem, Uploader } from './use-uploader';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

function eta(s: number | null) {
  if (s === null || !Number.isFinite(s)) return 'Calculating…';
  if (s < 60) return `${Math.max(1, Math.round(s))} sec left`;
  if (s < 3600) return `${Math.round(s / 60)} min left`;
  return `${(s / 3600).toFixed(1)} hr left`;
}

function Ring({
  percent,
  size = 40,
  stroke = 3,
  className,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className={cn('-rotate-90', className)} aria-hidden>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.2}
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - percent / 100)}
        style={{ transition: 'stroke-dashoffset 400ms ease' }}
      />
    </svg>
  );
}

/** Full-page "drop to upload" overlay, active while files are dragged over the page. */
export function DropOverlay({
  albumName,
  onDrop,
}: {
  albumName: string;
  onDrop: (files: File[]) => void;
}) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current++;
      setActive(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setActive(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setActive(false);
      onDrop(await filesFromDrop(e.dataTransfer!));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [onDrop]);
  if (!active) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center bg-ink/60 p-6 backdrop-blur-md [animation:fade-up_.2s_ease-out]">
      <div className="w-full max-w-lg rounded-[2rem] border-2 border-dashed border-gold-light/70 bg-ink/40 p-12 text-center text-white">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-gold-light to-gold-dark text-ink">
          <UploadCloud className="h-8 w-8" />
        </span>
        <p className="mt-6 font-display text-4xl">Drop to upload</p>
        <p className="mt-2 text-white/70">
          into <span className="font-medium text-gold-light">{albumName}</span>
        </p>
      </div>
    </div>
  );
}

/** Reads dropped files, including whole folders (Chrome/Edge/Safari). */
async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items ?? [])
    .map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null))
    .filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return Array.from(dt.files);
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(
        await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)),
      );
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) =>
          reader.readEntries(res, rej),
        );
        if (!batch.length) break;
        for (const child of batch) await walk(child);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

/** The upload sheet: pick album, add photos/folders, watch progress. */
export function UploadSheet({
  up,
  albums,
  albumId,
  onAlbumChange,
  onMinimize,
  storageNote,
}: {
  up: Uploader;
  albums: { id: string; name: string }[];
  albumId: string;
  onAlbumChange: (id: string) => void;
  onMinimize: () => void;
  storageNote?: string | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [showRejected, setShowRejected] = useState(false);
  const { totals } = up;
  const allDone = totals.count > 0 && !totals.uploading && !totals.paused && totals.failed === 0;
  const albumName = (id: string) => albums.find((a) => a.id === id)?.name ?? '';
  const pick = (list: FileList | null) => {
    if (list?.length) up.addFiles(Array.from(list), albumId);
  };

  useEffect(() => {
    folderRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-ink/40 backdrop-blur-sm [animation:fade-up_.2s_ease-out]"
      onClick={onMinimize}
    >
      <aside
        role="dialog"
        aria-label="Upload photos"
        className="flex h-full w-full max-w-xl flex-col bg-ivory text-ink shadow-lift max-sm:mt-auto max-sm:h-[92svh] max-sm:rounded-t-[2rem]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-ink/5 px-7 pb-5 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-gold-dark">
                Upload
              </p>
              <h2 className="mt-1 font-display text-3xl">Add photos</h2>
            </div>
            <button
              onClick={onMinimize}
              aria-label={totals.uploading ? 'Minimise — uploads continue' : 'Close'}
              className="grid h-10 w-10 place-items-center rounded-full hover:bg-ink/5"
            >
              {totals.uploading ? <ChevronDown className="h-5 w-5" /> : <X className="h-5 w-5" />}
            </button>
          </div>
          <label className="mt-4 flex items-center gap-3 text-sm">
            <span className="text-ink/60">To album</span>
            <span className="relative">
              <select
                value={albumId}
                onChange={(e) => onAlbumChange(e.target.value)}
                className="h-10 appearance-none rounded-full border border-ink/10 bg-white pl-4 pr-9 font-medium outline-none focus:border-gold"
              >
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-ink/40" />
            </span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-7 py-6">
          {/* Drop zone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            className="group relative overflow-hidden rounded-3xl border border-dashed border-ink/15 bg-gradient-to-br from-white to-[#f6efe4] p-8 text-center transition hover:border-gold"
          >
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/10 blur-2xl" />
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-ink text-gold-light shadow-lift transition group-hover:scale-105">
              <ImagePlus className="h-6 w-6" />
            </span>
            <p className="mt-4 font-display text-2xl">Drop photos anywhere on this page</p>
            <p className="mt-1 text-sm text-ink/55">
              JPEG, PNG, HEIC or WebP · up to 100 MB each · whole folders welcome
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button onClick={() => fileRef.current?.click()}>
                <ImagePlus className="h-4 w-4" /> Choose photos
              </Button>
              <Button variant="outline" onClick={() => folderRef.current?.click()}>
                <FolderUp className="h-4 w-4" /> Choose a folder
              </Button>
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              accept={ACCEPT}
              onChange={(e) => {
                pick(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={folderRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                pick(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
          {storageNote && <p className="mt-3 text-center text-xs text-ink/50">{storageNote}</p>}

          {/* Problems found before upload */}
          {up.rejections.length > 0 && (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <button
                className="flex w-full items-center gap-2 text-left font-medium"
                onClick={() => setShowRejected(!showRejected)}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {up.rejections.length} file{up.rejections.length === 1 ? '' : 's'} skipped
                <ChevronDown
                  className={cn('ml-auto h-4 w-4 transition', showRejected && 'rotate-180')}
                />
              </button>
              {showRejected && (
                <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto text-amber-900/80">
                  {up.rejections.map((r, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="truncate">{r.name}</span>
                      <span className="shrink-0 text-amber-900/60">{r.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
              <button className="mt-2 text-xs underline" onClick={up.clearRejections}>
                Dismiss
              </button>
            </div>
          )}

          {/* Queue */}
          {up.items.length > 0 && (
            <div className="mt-6 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {up.items.map((it) => (
                <Tile
                  key={it.id}
                  item={it}
                  albumName={albumName(it.albumId)}
                  onRetry={() => up.retry(it.id)}
                  onRemove={() => up.remove(it.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer: overall progress + controls */}
        {up.items.length > 0 && (
          <div
            className="border-t border-ink/5 bg-white/70 px-7 py-5 backdrop-blur"
            aria-live="polite"
          >
            {!up.online && (
              <p className="mb-3 flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-xs text-ivory">
                <CloudOff className="h-4 w-4" /> You’re offline — uploads will resume automatically
                when you’re back.
              </p>
            )}
            {allDone && (
              <div
                role="status"
                className="mb-4 flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-900 [animation:fade-up_.3s_ease-out]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
                  <Check className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-medium">
                    {totals.done === 1 ? 'Photo uploaded' : `All ${totals.done} photos uploaded`}
                  </span>
                  <span className="block text-sm text-emerald-900/70">
                    They’ll appear in the album in a moment.
                  </span>
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">
                {totals.uploading || totals.paused
                  ? `${totals.done} of ${totals.count - totals.failed} uploaded`
                  : totals.failed
                    ? `${totals.done} uploaded · ${totals.failed} failed`
                    : `All ${totals.done} photos uploaded`}
              </span>
              <span className="text-ink/50">
                {totals.paused
                  ? 'Paused'
                  : totals.uploading
                    ? `${formatBytes(up.speed)}/s · ${eta(up.etaSeconds)}`
                    : formatBytes(totals.bytes)}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/10">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-500',
                  totals.failed && !totals.uploading
                    ? 'bg-amber-500'
                    : 'bg-gradient-to-r from-gold-dark to-gold',
                )}
                style={{ width: `${totals.percent}%` }}
              />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {totals.uploading && (
                <Button size="sm" variant="outline" onClick={up.pauseAll}>
                  <Pause className="h-4 w-4" /> Pause
                </Button>
              )}
              {totals.paused && (
                <Button size="sm" onClick={up.resumeAll}>
                  <Play className="h-4 w-4" /> Resume
                </Button>
              )}
              {totals.failed > 0 && (
                <Button size="sm" variant="outline" onClick={up.retryAll}>
                  <RotateCcw className="h-4 w-4" /> Retry failed
                </Button>
              )}
              {!totals.uploading && totals.done > 0 && (
                <Button size="sm" variant="ghost" onClick={up.clearFinished}>
                  <Check className="h-4 w-4" /> Clear finished
                </Button>
              )}
              {(totals.uploading || totals.paused) && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-ink/50"
                  onClick={() => {
                    if (window.confirm('Cancel the remaining uploads?')) up.cancelAll();
                  }}
                >
                  Cancel all
                </Button>
              )}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink/40">
              <ShieldCheck className="h-3.5 w-3.5" /> Sent straight to private storage over an
              encrypted connection. Location data is removed from shared copies.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}

function Tile({
  item,
  albumName,
  onRetry,
  onRemove,
}: {
  item: UploadItem;
  albumName: string;
  onRetry: () => void;
  onRemove: () => void;
}) {
  return (
    <div
      className="group relative aspect-square overflow-hidden rounded-2xl bg-gradient-to-br from-[#efe6d8] to-[#e2d4bd] [content-visibility:auto]"
      title={`${item.name} · ${formatBytes(item.size)} · ${albumName}`}
    >
      {item.preview ? (
        <img
          src={item.preview}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="grid h-full place-items-center px-2 text-center text-[10px] font-medium uppercase tracking-wider text-ink/40">
          {item.name.split('.').pop()}
        </span>
      )}
      <div
        className={cn(
          'absolute inset-0 grid place-items-center transition',
          item.status === 'done'
            ? 'bg-black/0'
            : item.status === 'error'
              ? 'bg-rose-950/60'
              : 'bg-black/35',
        )}
      >
        {item.status === 'uploading' && (
          <span className="relative grid place-items-center text-white">
            <Ring percent={item.percent} />
            <span className="absolute text-[10px] font-semibold">{Math.round(item.percent)}</span>
          </span>
        )}
        {item.status === 'queued' && <Loader2 className="h-5 w-5 animate-spin text-white/80" />}
        {item.status === 'paused' && <Pause className="h-5 w-5 text-white" />}
        {item.status === 'error' && (
          <button
            onClick={onRetry}
            className="flex flex-col items-center gap-1 px-2 text-center text-[10px] text-white"
          >
            <RotateCcw className="h-5 w-5" />
            <span className="line-clamp-2">{item.error ?? 'Failed — tap to retry'}</span>
          </button>
        )}
      </div>
      {item.status === 'done' && (
        <span className="absolute bottom-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white shadow [animation:fade-up_.3s_ease-out]">
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
      {item.status !== 'done' && (
        <button
          onClick={onRemove}
          aria-label={`Remove ${item.name}`}
          className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/50 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

/** Minimised progress pill: keep browsing while uploads continue. */
export function UploadDock({ up, onExpand }: { up: Uploader; onExpand: () => void }) {
  const { totals } = up;
  if (!totals.count) return null;
  const finished = !totals.uploading && !totals.paused;
  return (
    <button
      onClick={onExpand}
      className="fixed bottom-5 right-5 z-[55] flex items-center gap-3 rounded-full border border-white/10 bg-ink/90 py-2 pl-2 pr-5 text-left text-sm text-ivory shadow-lift backdrop-blur-xl [animation:fade-up_.3s_ease-out]"
      aria-label="Show uploads"
    >
      <span className="relative grid place-items-center text-gold">
        {finished && !totals.failed ? (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500 text-white">
            <Check className="h-5 w-5" />
          </span>
        ) : (
          <>
            <Ring percent={totals.percent} />
            <span className="absolute text-[10px] font-semibold text-ivory">{totals.percent}%</span>
          </>
        )}
      </span>
      <span>
        <span className="block font-medium">
          {finished
            ? totals.failed
              ? `${totals.failed} failed — tap to retry`
              : totals.done === 1
                ? 'Photo uploaded'
                : `${totals.done} photos uploaded`
            : totals.paused
              ? 'Uploads paused'
              : `Uploading ${totals.done + 1} of ${totals.count - totals.failed}`}
        </span>
        {!finished && !totals.paused && (
          <span className="block text-xs text-ivory/60">
            {formatBytes(up.speed)}/s · {eta(up.etaSeconds)}
          </span>
        )}
      </span>
      <Maximize2 className="ml-1 h-4 w-4 text-ivory/50" />
    </button>
  );
}
