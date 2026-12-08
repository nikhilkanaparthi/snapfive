'use client';

import { DECOR_LIMITS, PRESET_STYLES, VIBE_PRESETS, type MediaKind } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Film,
  ImageIcon,
  Loader2,
  Music,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { api, ApiError, formatBytes, type ThemeSettings, type ThemeView } from '@/lib/api';
import { multipartUpload } from '@/lib/multipart';
import { cn } from '@/lib/utils';

// Stored values keep their original names; all three are Geist styles now.
const FONT_LABEL = {
  serif: 'Bold',
  serif_italic: 'Light',
  sans: 'Clean',
} as const;
export const TITLE_FONT_CLASS = {
  serif: 'font-display',
  serif_italic: 'font-sans font-light tracking-tight',
  sans: 'font-sans font-semibold tracking-tight',
} as const;

export function DecorPanel({
  eventId,
  albums,
  initialAlbumId,
  onClose,
}: {
  eventId: string;
  albums: { id: string; name: string }[];
  initialAlbumId: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [scope, setScope] = useState<string | null>(null); // null = whole event
  const key = ['theme', eventId, scope];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => api<ThemeView>(`/events/${eventId}/theme${scope ? `?albumId=${scope}` : ''}`),
    refetchInterval: (q) =>
      q.state.data?.items.some((i) => i.status !== 'ready') ||
      (q.state.data?.music && q.state.data.music.status !== 'ready')
        ? 4000
        : false,
  });
  const [err, setErr] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const musicRef = useRef<HTMLInputElement>(null);
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['theme', eventId] });
  };

  const save = useMutation({
    mutationFn: (patch: Partial<ThemeSettings>) =>
      api<ThemeView>(`/events/${eventId}/theme`, {
        method: 'PUT',
        body: { ...patch, albumId: scope },
      }),
    onSuccess: (v) => {
      qc.setQueryData(key, v);
      invalidate();
    },
    onError: (e) => setErr((e as Error).message),
  });

  const usingOverride = Boolean(scope && data && !data.inherited);
  const t = data?.theme && (!scope || usingOverride) ? data.theme : null;
  const editable = !scope || usingOverride;

  async function upload(files: FileList | null, forceKind?: MediaKind) {
    if (!files?.length) return;
    setErr(null);
    for (const file of Array.from(files)) {
      const kind: MediaKind =
        forceKind ??
        (file.type.startsWith('video/')
          ? 'video'
          : file.type.startsWith('audio/')
            ? 'audio'
            : 'image');
      try {
        await multipartUpload(
          file,
          async () => {
            const r = await api<{ mediaId: string; uploadId: string; partSize: number }>(
              `/events/${eventId}/decor/uploads`,
              {
                method: 'POST',
                body: {
                  albumId: scope,
                  kind,
                  filename: file.name,
                  size: file.size,
                  contentType: file.type || 'application/octet-stream',
                },
              },
            );
            return { id: r.mediaId, uploadId: r.uploadId, partSize: r.partSize };
          },
          {
            part: (id, n, u) => `/decor-uploads/${id}/parts/${n}?uploadId=${encodeURIComponent(u)}`,
            complete: (id) => `/decor-uploads/${id}/complete`,
            abort: (id, u) => `/decor-uploads/${id}?uploadId=${encodeURIComponent(u)}`,
          },
          (f) => setProgress((p) => ({ ...p, [file.name]: f })),
        );
      } catch (e) {
        setErr(`${file.name}: ${e instanceof ApiError ? e.message : (e as Error).message}`);
      } finally {
        setProgress((p) => {
          const { [file.name]: _drop, ...rest } = p;
          return rest;
        });
        invalidate();
      }
    }
  }

  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      api(`/decor/${ids[0]}/reorder`, { method: 'POST', body: { ids } }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/decor/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
  const removeOverride = useMutation({
    mutationFn: () => api(`/events/${eventId}/albums/${scope}/theme`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });

  const items = data?.items ?? [];
  const move = (idx: number, dir: -1 | 1) => {
    const ids = items.map((i) => i.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    reorder.mutate(ids);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="h-full w-full max-w-lg overflow-y-auto bg-ivory p-7 text-ink shadow-lift [animation:fade-up_.25s_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl">Theme &amp; décor</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-6 text-sm font-medium">Applies to</p>
        <Select
          aria-label="Applies to"
          className="mt-2"
          value={scope ?? ''}
          onValueChange={(v) => setScope(v || null)}
          options={[
            {
              value: '',
              label: 'Whole event',
              description: 'Every album unless it has its own look',
            },
            ...albums.map((a, i) => ({
              value: a.id,
              label: `Album: ${a.name}`,
              description: a.id === initialAlbumId ? 'Open now' : undefined,
              separator: i === 0,
            })),
          ]}
        />

        {scope && data?.inherited && (
          <div className="mt-4 rounded-2xl border border-ink/10 bg-white p-4 text-sm">
            This album uses the event’s look.
            <Button size="sm" className="ml-2" onClick={() => save.mutate({})}>
              Give it its own look
            </Button>
          </div>
        )}

        {editable && (
          <>
            <p className="mt-7 text-xs font-medium uppercase tracking-[0.18em] text-ink/40">Vibe</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {VIBE_PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => save.mutate({ preset: p })}
                  className={cn(
                    'rounded-2xl border bg-white p-3 text-left text-sm transition',
                    t?.preset === p
                      ? 'border-gold ring-2 ring-gold/40'
                      : 'border-ink/10 hover:border-ink/30',
                  )}
                >
                  <span
                    className="mb-2 block h-1.5 w-8 rounded-full"
                    style={{ background: PRESET_STYLES[p].accent }}
                  />
                  <span className={cn('text-lg', TITLE_FONT_CLASS[PRESET_STYLES[p].font])}>
                    {PRESET_STYLES[p].label}
                  </span>
                </button>
              ))}
            </div>

            {t && (
              <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
                <label className="block">
                  Accent
                  <input
                    type="color"
                    value={t.accent}
                    onChange={(e) => save.mutate({ accent: e.target.value })}
                    className="mt-1 h-10 w-full cursor-pointer rounded-xl border border-ink/10 bg-white"
                  />
                </label>
                <div>
                  Font
                  <Select
                    size="sm"
                    aria-label="Title font"
                    className="mt-1"
                    value={t.font}
                    onValueChange={(v) => save.mutate({ font: v as ThemeSettings['font'] })}
                    options={Object.entries(FONT_LABEL).map(([v, l]) => ({
                      value: v,
                      label: (
                        <span className={TITLE_FONT_CLASS[v as keyof typeof TITLE_FONT_CLASS]}>
                          {l}
                        </span>
                      ),
                    }))}
                  />
                </div>
                <div>
                  Overlay
                  <Select
                    size="sm"
                    aria-label="Overlay"
                    className="mt-1"
                    value={t.overlayMode}
                    onValueChange={(v) =>
                      save.mutate({ overlayMode: v as ThemeSettings['overlayMode'] })
                    }
                    options={[
                      { value: 'dark', label: 'Dark', description: 'Light text stays readable' },
                      { value: 'light', label: 'Light', description: 'Soft, airy wash' },
                      { value: 'blur', label: 'Blur', description: 'Frosted glass' },
                    ]}
                  />
                </div>
                <label className="block">
                  Strength {t.overlayStrength}%
                  <input
                    type="range"
                    min={0}
                    max={80}
                    defaultValue={t.overlayStrength}
                    onMouseUp={(e) =>
                      save.mutate({ overlayStrength: Number((e.target as HTMLInputElement).value) })
                    }
                    onTouchEnd={(e) =>
                      save.mutate({ overlayStrength: Number((e.target as HTMLInputElement).value) })
                    }
                    className="mt-3 w-full accent-[#0f5e5a]"
                  />
                </label>
                <div>
                  Transition
                  <Select
                    size="sm"
                    aria-label="Transition"
                    className="mt-1"
                    value={t.transition}
                    onValueChange={(v) =>
                      save.mutate({ transition: v as ThemeSettings['transition'] })
                    }
                    options={[
                      { value: 'crossfade', label: 'Crossfade' },
                      { value: 'zoom', label: 'Slow zoom' },
                    ]}
                  />
                </div>
                <label className="block">
                  Each item {t.intervalSec}s
                  <input
                    type="range"
                    min={5}
                    max={15}
                    defaultValue={t.intervalSec}
                    onMouseUp={(e) =>
                      save.mutate({ intervalSec: Number((e.target as HTMLInputElement).value) })
                    }
                    onTouchEnd={(e) =>
                      save.mutate({ intervalSec: Number((e.target as HTMLInputElement).value) })
                    }
                    className="mt-3 w-full accent-[#0f5e5a]"
                  />
                </label>
                <label className="col-span-2 flex items-center gap-3 rounded-2xl border border-ink/10 bg-white p-3">
                  <input
                    type="checkbox"
                    checked={t.placement === 'cover_and_grid'}
                    onChange={(e) =>
                      save.mutate({ placement: e.target.checked ? 'cover_and_grid' : 'cover' })
                    }
                    className="h-4 w-4 accent-[#0f5e5a]"
                  />
                  Also show it softly behind the photo grid
                </label>
                <label className="col-span-2 flex items-center gap-3 rounded-2xl border border-ink/10 bg-white p-3">
                  <input
                    type="checkbox"
                    checked={t.shuffle}
                    onChange={(e) => save.mutate({ shuffle: e.target.checked })}
                    className="h-4 w-4 accent-[#0f5e5a]"
                  />
                  Shuffle the order
                </label>
              </div>
            )}

            <div className="mt-7 flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
                Background décor · {items.length}/{DECOR_LIMITS.maxItems}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileRef.current?.click()}
                disabled={items.length >= DECOR_LIMITS.maxItems}
              >
                <Upload className="h-4 w-4" /> Add
              </Button>
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple
                accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime,video/webm"
                onChange={(e) => {
                  void upload(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
            <p className="mt-1 text-xs text-ink/50">
              Photos or videos up to 60 seconds. Videos play muted.
            </p>
            <ul className="mt-3 space-y-2">
              {items.map((it, idx) => (
                <li
                  key={it.id}
                  className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-white p-2 pr-3"
                >
                  <span className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl bg-ink/5">
                    {it.url || it.posterUrl ? (
                      <img
                        src={(it.url ?? it.posterUrl)!}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="grid h-full place-items-center">
                        <Loader2 className="h-4 w-4 animate-spin text-ink/40" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="flex items-center gap-1.5 truncate">
                      {it.kind === 'video' ? (
                        <Film className="h-3.5 w-3.5" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5" />
                      )}
                      {it.filename}
                    </span>
                    <span className="text-xs text-ink/50">
                      {it.status === 'ready'
                        ? it.kind === 'video'
                          ? `${it.durationSec}s video`
                          : 'Ready'
                        : 'Processing…'}
                    </span>
                  </span>
                  <button
                    onClick={() => move(idx, -1)}
                    disabled={idx === 0}
                    aria-label="Move up"
                    className="grid h-8 w-8 place-items-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => move(idx, 1)}
                    disabled={idx === items.length - 1}
                    aria-label="Move down"
                    className="grid h-8 w-8 place-items-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => remove.mutate(it.id)}
                    aria-label="Remove"
                    className="grid h-8 w-8 place-items-center rounded-full text-ink/50 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {Object.entries(progress).map(([name, f]) => (
                <li
                  key={name}
                  className="rounded-2xl border border-dashed border-ink/15 p-3 text-sm"
                >
                  <span className="truncate">{name}</span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/10">
                    <span
                      className="block h-full bg-gold transition-all"
                      style={{ width: `${Math.round(f * 100)}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-7 text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
              Music
            </p>
            <div className="mt-3 rounded-2xl border border-ink/10 bg-white p-4 text-sm">
              {data?.music ? (
                <div className="flex items-center gap-3">
                  <Music className="h-4 w-4 text-gold-dark" />
                  <span className="flex-1 truncate">
                    {data.music.filename}{' '}
                    {data.music.status !== 'ready' && (
                      <span className="text-ink/50">· processing…</span>
                    )}
                  </span>
                  <button
                    onClick={() => remove.mutate(data.music!.id)}
                    aria-label="Remove music"
                    className="text-ink/50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <p className="text-ink/60">
                  No music. Guests tap to play — it never starts on its own.
                </p>
              )}
              <div className="mt-3 flex items-center gap-3">
                <Button size="sm" variant="outline" onClick={() => musicRef.current?.click()}>
                  <Upload className="h-4 w-4" /> {data?.music ? 'Replace' : 'Upload'} track
                </Button>
                <input
                  ref={musicRef}
                  type="file"
                  hidden
                  accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg"
                  onChange={(e) => {
                    void upload(e.target.files, 'audio');
                    e.target.value = '';
                  }}
                />
                {t && data?.music && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={t.musicEnabled}
                      onChange={(e) => save.mutate({ musicEnabled: e.target.checked })}
                      className="h-4 w-4 accent-[#0f5e5a]"
                    />
                    Offer music to guests
                  </label>
                )}
              </div>
              <p className="mt-2 text-xs text-ink/40">
                Only upload music you have the rights to share.
              </p>
            </div>

            {scope && usingOverride && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-6 text-ink/60"
                onClick={() => removeOverride.mutate()}
              >
                Use the event’s look for this album instead
              </Button>
            )}
          </>
        )}
        {data?.usage && (
          <p className="mt-6 text-xs text-ink/50">
            Décor storage: {formatBytes(data.usage.bytes)} — the first{' '}
            {formatBytes(data.usage.freeBytes)} per event is free.
          </p>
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
