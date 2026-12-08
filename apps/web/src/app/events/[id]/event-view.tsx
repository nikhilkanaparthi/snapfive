'use client';

import { ambientPalette, EVENT_TYPE_CONFIG, paletteFromPhotos } from '@snap5/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Download,
  ImagePlus,
  Loader2,
  Lock,
  Palette,
  UserPlus,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RequireAuth } from '@/components/auth/require-auth';
import { DecorPanel, TITLE_FONT_CLASS } from '@/components/decor/decor-panel';
import { LivingBackground } from '@/components/living/living-background';
import { LetterReveal, Reveal } from '@/components/living/motion';
import { PeoplePanel } from '@/components/people/people-panel';
import { DownloadsPanel } from '@/components/downloads/downloads-panel';
import { DecorPlayer, MusicButton } from '@/components/decor/decor-player';
import { DropOverlay, UploadDock, UploadSheet } from '@/components/uploads/upload-ui';
import { useUploader } from '@/components/uploads/use-uploader';
import { openLightbox } from '@/components/gallery/lightbox-pswp';
import { PhotoTile } from '@/components/gallery/photo-tile';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import {
  api,
  ApiError,
  formatBytes,
  type EventDetail,
  type PhotoItem,
  type ThemeView,
} from '@/lib/api';
import { cn } from '@/lib/utils';

export function EventView({ id }: { id: string }) {
  return (
    <RequireAuth>
      <Inner id={id} />
    </RequireAuth>
  );
}

function Inner({ id }: { id: string }) {
  const {
    data: ev,
    error,
    isLoading,
  } = useQuery({ queryKey: ['event', id], queryFn: () => api<EventDetail>(`/events/${id}`) });
  if (isLoading)
    return (
      <Center>
        <Loader2 className="h-6 w-6 animate-spin text-gold-dark" />
      </Center>
    );
  if (error || !ev)
    return (
      <Center>
        <div className="text-center">
          <p className="font-display text-3xl">This event isn’t available</p>
          <p className="mt-2 text-ink/60">It may have been removed, or you don’t have access.</p>
          <Button asChild className="mt-6">
            <Link href="/">Go home</Link>
          </Button>
        </div>
      </Center>
    );
  return <Gallery ev={ev} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-ivory p-6">{children}</div>;
}

function Gallery({ ev }: { ev: EventDetail }) {
  const qc = useQueryClient();
  const router = useRouter();
  const cfg = EVENT_TYPE_CONFIG[ev.type];
  const isTeam = ev.role === 'owner' || ev.role === 'studio_staff';
  const p = ev.permissions;
  const [albumId, setAlbumId] = useState(ev.albums[0]?.id ?? null);
  const album = ev.albums.find((a) => a.id === albumId) ?? ev.albums[0];
  const [uploading, setUploading] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const [decorOpen, setDecorOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [newAlbum, setNewAlbum] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const photosQ = useInfiniteQuery({
    queryKey: ['photos', album?.id],
    enabled: Boolean(album),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<{ photos: PhotoItem[]; nextCursor: string | null }>(
        `/albums/${album!.id}/photos${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextCursor,
    // Keep polling while photos are still being processed.
    refetchInterval: (q) =>
      q.state.data?.pages.some((pg) =>
        pg.photos.some((x) => x.status === 'processing' || x.status === 'pending'),
      )
        ? 4000
        : 8 * 60 * 1000, // renew signed URLs before they expire (10 min)
  });
  // Theme for the album being viewed (its own override, or the event's).
  const themeQ = useQuery({
    queryKey: ['theme', ev.id, album?.id ?? null],
    queryFn: () => api<ThemeView>(`/events/${ev.id}/theme${album ? `?albumId=${album.id}` : ''}`),
    refetchInterval: 8 * 60 * 1000,
  });
  const theme = themeQ.data?.theme ?? null;
  const decor = themeQ.data?.items.filter((i) => i.status === 'ready') ?? [];
  const hasDecor = Boolean(theme && decor.length);
  const titleFont = TITLE_FONT_CLASS[theme?.font ?? 'serif'];
  const music =
    theme?.musicEnabled && themeQ.data?.music?.audioUrl ? themeQ.data.music.audioUrl : null;
  const canDownload = p['photo.download'] || p['photo.download_original'];
  const photos = useMemo(
    () => photosQ.data?.pages.flatMap((pg) => pg.photos) ?? [],
    [photosQ.data],
  );
  // The living theme: the event type's mood until photos arrive, then the
  // colours of the photos in this album (only photos this person can see).
  const living = useMemo(
    () =>
      paletteFromPhotos(
        photos
          .filter((x) => x.status === 'ready')
          .slice(0, 60)
          .map((x) => x.colors),
      ) ?? ambientPalette(ev.type),
    [photos, ev.type],
  );
  const dark = living.dark;
  const coverDark = hasDecor ? theme!.overlayMode !== 'light' : dark;
  const eventEmpty = ev.albums.every((a) => a.photoCount === 0);
  const slides = useMemo(
    () =>
      photos
        .filter((x) => x.webUrl && x.width && x.height)
        .map((x) => {
          const scale = Math.min(1, 2048 / Math.max(x.width!, x.height!));
          return {
            id: x.id,
            src: x.webUrl!,
            width: Math.round(x.width! * scale),
            height: Math.round(x.height! * scale),
            alt: x.filename ?? '',
          };
        }),
    [photos],
  );

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['photos'] });
    void qc.invalidateQueries({ queryKey: ['event', ev.id] });
  }, [qc, ev.id]);

  // Upload engine lives at page level, so uploads keep going while you browse
  // albums with the sheet minimised.
  const canUpload = p['photo.upload'] && ev.status === 'active' && ev.albums.length > 0;
  const up = useUploader({ eventId: ev.id, quota: ev.quota, onUploaded: refresh });
  const [uploadAlbumId, setUploadAlbumId] = useState<string | null>(null);
  const targetAlbumId = uploadAlbumId ?? album?.id ?? ev.albums[0]?.id ?? '';
  // A new round of uploads starts with an empty list, not the last batch's photos.
  // Reads the latest uploader state via a ref, so the memoised drop handler
  // below never acts on a stale copy.
  const upRef = useRef(up);
  upRef.current = up;
  const startFresh = useCallback(() => {
    const u = upRef.current;
    if (!u.totals.uploading && !u.totals.paused && !u.totals.failed) u.clearFinished();
  }, []);
  const openUploads = () => {
    startFresh();
    setUploadAlbumId(album?.id ?? null);
    setUploading(true);
  };
  // When a batch lands with no failures: show the success message briefly,
  // close the sheet, then let the corner pill fade. Failures stay on screen
  // so they can be retried. Adding more files cancels the countdown.
  const batchDone =
    up.totals.count > 0 &&
    !up.totals.uploading &&
    !up.totals.paused &&
    up.totals.failed === 0 &&
    up.totals.done === up.totals.count;
  const clearFinished = up.clearFinished;
  useEffect(() => {
    if (!batchDone) return;
    const close = setTimeout(() => setUploading(false), 2500);
    const clear = setTimeout(clearFinished, 5500);
    return () => {
      clearTimeout(close);
      clearTimeout(clear);
    };
    // Deliberately keyed on batchDone only: one countdown per finished batch.
  }, [batchDone]);
  const onDropFiles = useCallback(
    (files: File[]) => {
      if (!album) return;
      startFresh();
      up.addFiles(files, album.id);
      setUploadAlbumId(album.id);
      setUploading(true);
    },
    [album?.id, up.addFiles, startFresh],
  );

  const del = useMutation({
    // The API takes up to 500 ids per call; big "select all" deletes go in batches.
    mutationFn: async (ids: string[]) => {
      for (let i = 0; i < ids.length; i += 500)
        await api(`/events/${ev.id}/photos/delete`, {
          method: 'POST',
          body: { ids: ids.slice(i, i + 500) },
        });
    },
    onSuccess: () => {
      setSelected(new Set());
      setSelecting(false);
      refresh();
    },
    onError: (e) => setActionError(e instanceof ApiError ? e.message : (e as Error).message),
  });
  const confirmDelete = (ids: string[]) => {
    const what = ids.length === 1 ? 'this photo' : `${ids.length} photos`;
    if (
      window.confirm(
        `Move ${what} to trash? The space is freed right away, and you can restore from Trash for 30 days.`,
      )
    )
      del.mutate(ids);
  };
  // Select every photo in the album, loading any pages not fetched yet.
  const [selectingAll, setSelectingAll] = useState(false);
  const allSelected = photos.length > 0 && !photosQ.hasNextPage && selected.size === photos.length;
  const toggleSelectAll = async () => {
    if (allSelected) return setSelected(new Set());
    setSelectingAll(true);
    try {
      let pages = photosQ.data?.pages ?? [];
      let more = photosQ.hasNextPage;
      while (more) {
        const r = await photosQ.fetchNextPage();
        pages = r.data?.pages ?? pages;
        more = r.hasNextPage && !r.isError; // stop on a failed page, don't spin
      }
      setSelected(new Set(pages.flatMap((pg) => pg.photos.map((x) => x.id))));
    } finally {
      setSelectingAll(false);
    }
  };
  const addAlbum = useMutation({
    mutationFn: (name: string) =>
      api<{ id: string }>(`/events/${ev.id}/albums`, { method: 'POST', body: { name } }),
    onSuccess: (a) => {
      setNewAlbum(null);
      setAlbumId(a.id);
      void qc.invalidateQueries({ queryKey: ['event', ev.id] });
    },
    onError: (e) => setActionError((e as Error).message),
  });

  const back = isTeam ? (ev.workspaceType === 'studio' ? '/dashboard' : '/host') : '/shared';
  const byline =
    ev.workspaceType === 'studio'
      ? `Photos by ${ev.workspaceName}`
      : `Shared by ${ev.workspaceName}`;
  const date = ev.eventDate
    ? new Date(ev.eventDate).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null;

  return (
    <div
      className="relative isolate min-h-screen"
      style={{
        backgroundColor: living.ground,
        color: living.ink,
        transition: 'background-color 1.6s ease, color 1.6s ease',
      }}
    >
      {/* Slow drifting light behind the whole page (host décor replaces it on the cover). */}
      {!hasDecor && <LivingBackground palette={living} className="fixed -z-10" />}
      {/* Cover */}
      <header
        className={cn(
          'relative isolate overflow-hidden',
          eventEmpty ? 'h-[82svh] min-h-[520px]' : 'h-[56svh] min-h-[420px]',
        )}
        style={hasDecor ? { color: coverDark ? '#ffffff' : '#22160f' } : undefined}
      >
        {/* Photos load first; décor starts once the grid has its first page. */}
        {hasDecor && (
          <>
            <DecorPlayer items={decor} theme={theme!} start={photosQ.isFetched} />
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(to bottom, transparent 60%, ${living.ground})`,
              }}
            />
          </>
        )}
        <div className="container relative flex items-center justify-between pt-5">
          <Link
            href={back}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm',
              dark ? 'glass' : 'glass-light',
            )}
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <Logo light={dark} />
        </div>
        <div className="container relative flex h-[calc(100%-4rem)] flex-col items-center justify-center text-center">
          <p className="anim-fade-up text-xs uppercase tracking-[0.3em] opacity-70">
            {cfg.label}
            {date ? ` · ${date}` : ''}
          </p>
          <h1 className={cn('mt-4 text-balance text-5xl sm:text-7xl', titleFont)}>
            <LetterReveal text={ev.title} />
          </h1>
          <p className="anim-fade-up mt-3 text-sm opacity-75">{byline}</p>
          <span
            className={cn(
              'anim-fade-up mt-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs',
              dark ? 'glass' : 'glass-light',
            )}
          >
            <Lock className="h-3.5 w-3.5" style={theme ? { color: theme.accent } : undefined} />{' '}
            Private event
            {ev.status !== 'active' && (
              <span className="ml-1 rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold uppercase text-ink">
                Read-only
              </span>
            )}
          </span>
          {music && (
            <div className="anim-fade-up mt-4">
              <MusicButton src={music} dark={coverDark} />
            </div>
          )}
          {eventEmpty && (
            <div
              className="anim-fade-up mt-10 max-w-sm"
              style={{ '--delay': '0.8s' } as React.CSSProperties}
            >
              <p className="text-base leading-relaxed" style={{ color: living.muted }}>
                {p['photo.upload']
                  ? 'Add the first photos and this page takes on their colours.'
                  : 'Your photos are on their way. This page fills with colour from your moments as they arrive.'}
              </p>
              <div
                className="mx-auto mt-5 h-1 w-40 overflow-hidden rounded-full"
                style={{ backgroundColor: `${living.ink}26` }}
              >
                <div
                  className="anim-sweep h-1 w-1/3 rounded-full"
                  style={{ backgroundColor: living.accent }}
                />
              </div>
            </div>
          )}
        </div>
      </header>
      {hasDecor && theme!.placement === 'cover_and_grid' && (
        <div className="pointer-events-none fixed inset-0 -z-0 opacity-25 blur-xl" aria-hidden>
          <DecorPlayer
            items={decor}
            theme={{ ...theme!, overlayStrength: 0 }}
            start={photosQ.isFetched}
          />
        </div>
      )}

      {/* Toolbar */}
      <div
        className={cn(
          'sticky top-0 z-30 border-b backdrop-blur-xl',
          dark ? 'border-white/10' : 'border-ink/5',
        )}
        style={{ backgroundColor: `${living.ground}cc`, transition: 'background-color 1.6s ease' }}
      >
        <div className="container flex flex-wrap items-center justify-between gap-3 py-3">
          <nav className="flex items-center gap-1 overflow-x-auto">
            {ev.albums.map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  setAlbumId(a.id);
                  setSelected(new Set());
                }}
                className={cn(
                  'press whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium duration-300',
                  a.id !== album?.id && 'opacity-60 hover:opacity-100',
                )}
                style={
                  a.id === album?.id
                    ? { backgroundColor: living.accent, color: living.onAccent }
                    : undefined
                }
              >
                {a.name} <span className="opacity-50">{a.photoCount}</span>
              </button>
            ))}
            {isTeam &&
              (newAlbum === null ? (
                <button
                  onClick={() => setNewAlbum('')}
                  className="grid h-8 w-8 place-items-center rounded-full opacity-60 hover:opacity-100"
                  aria-label="Add album"
                >
                  <Plus className="h-4 w-4" />
                </button>
              ) : (
                <form
                  className="flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newAlbum.trim()) addAlbum.mutate(newAlbum.trim());
                  }}
                >
                  <input
                    autoFocus
                    value={newAlbum}
                    onChange={(e) => setNewAlbum(e.target.value)}
                    placeholder="Album name"
                    maxLength={80}
                    className={cn(
                      'h-8 w-36 rounded-full px-3 text-sm outline-none',
                      dark ? 'bg-white/10' : 'bg-ink/5',
                    )}
                  />
                  <button
                    type="submit"
                    aria-label="Create album"
                    className="grid h-8 w-8 place-items-center rounded-full hover:bg-black/10"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewAlbum(null)}
                    aria-label="Cancel"
                    className="grid h-8 w-8 place-items-center rounded-full hover:bg-black/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </form>
              ))}
          </nav>
          <div className="flex items-center gap-2">
            {selecting ? (
              <>
                <span className="text-sm opacity-70">{selected.size} selected</span>
                <ToolButton
                  dark={dark}
                  onClick={() => void toggleSelectAll()}
                  disabled={selectingAll}
                >
                  {selectingAll ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckSquare className="h-4 w-4" />
                  )}{' '}
                  {allSelected ? 'Clear' : 'Select all'}
                </ToolButton>
                <ToolButton
                  dark={dark}
                  onClick={() => {
                    setSelecting(false);
                    setSelected(new Set());
                  }}
                >
                  Cancel
                </ToolButton>
                <ToolButton
                  dark={dark}
                  danger
                  disabled={!selected.size || del.isPending}
                  onClick={() => confirmDelete([...selected])}
                >
                  {del.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}{' '}
                  Delete
                </ToolButton>
              </>
            ) : (
              <>
                {p['photo.upload'] && album && ev.status === 'active' && (
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={openUploads}
                    style={{ backgroundColor: living.accent, color: living.onAccent }}
                  >
                    <Upload className="h-4 w-4" /> Upload
                  </Button>
                )}
                {p['content.delete'] && photos.length > 0 && (
                  <ToolButton dark={dark} onClick={() => setSelecting(true)}>
                    <CheckSquare className="h-4 w-4" /> Select
                  </ToolButton>
                )}
                {canDownload && photos.length > 0 && (
                  <ToolButton dark={dark} onClick={() => setDownloadsOpen(true)}>
                    <Download className="h-4 w-4" />{' '}
                    <span className="hidden sm:inline">Download</span>
                  </ToolButton>
                )}
                {p['member.invite'] && (
                  <ToolButton dark={dark} onClick={() => setPeopleOpen(true)}>
                    <UserPlus className="h-4 w-4" />{' '}
                    <span className="hidden sm:inline">People</span>
                  </ToolButton>
                )}
                {p['decor.manage'] && (
                  <ToolButton dark={dark} onClick={() => setDecorOpen(true)}>
                    <Palette className="h-4 w-4" /> <span className="hidden sm:inline">Theme</span>
                  </ToolButton>
                )}
                {isTeam && (
                  <ToolButton
                    dark={dark}
                    onClick={() => setSettings(true)}
                    aria-label="Event settings"
                  >
                    <Settings2 className="h-4 w-4" />
                  </ToolButton>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {ev.status !== 'active' && (
        <div className="container pt-4">
          <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {ev.status === 'grace'
              ? 'This event’s plan has ended, so it’s read-only for now. Renew to add photos again.'
              : 'This event is archived — only you can see it. Renew the plan to restore it for everyone.'}
            {ev.role === 'owner' && (
              <a
                href={ev.workspaceType === 'studio' ? '/dashboard/plan' : '/host/plan'}
                className="ml-2 font-medium underline"
              >
                Renew plan
              </a>
            )}
          </p>
        </div>
      )}
      {actionError && (
        <div className="container pt-4">
          <p className="rounded-xl bg-rose-500/10 px-4 py-2 text-sm text-rose-600">{actionError}</p>
        </div>
      )}

      {/* Grid */}
      <main className="container relative py-8 pb-24">
        {photosQ.isLoading ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin opacity-60" />
        ) : photos.length === 0 ? (
          <div
            className={cn(
              'mx-auto max-w-md rounded-3xl border border-dashed p-10 text-center',
              dark ? 'border-white/20' : 'border-ink/15',
            )}
          >
            <ImagePlus className="mx-auto h-8 w-8 opacity-50" />
            <p className="mt-4 font-display text-2xl">No photos in “{album?.name}” yet</p>
            {p['photo.upload'] ? (
              <Button
                variant="gold"
                className="mt-6"
                onClick={openUploads}
                style={{ backgroundColor: living.accent, color: living.onAccent }}
              >
                <Upload className="h-4 w-4" /> Upload photos
              </Button>
            ) : (
              <p className="mt-2 text-sm opacity-60">Photos will appear here once they’re added.</p>
            )}
          </div>
        ) : (
          <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
            {photos.map((ph, i) => {
              const isSel = selected.has(ph.id);
              return (
                <Reveal key={ph.id} index={i} className="mb-3 break-inside-avoid">
                  <button
                    onClick={() => {
                      if (!selecting) {
                        const idx = slides.findIndex((sl) => sl.id === ph.id);
                        if (idx >= 0)
                          openLightbox(slides, idx, {
                            canDownload,
                            // Owner only; the API and the database enforce it too.
                            onDelete: p['content.delete']
                              ? (pid) => confirmDelete([pid])
                              : undefined,
                          });
                        return;
                      }
                      const next = new Set(selected);
                      if (isSel) next.delete(ph.id);
                      else next.add(ph.id);
                      setSelected(next);
                    }}
                    className={cn(
                      'tile-lift group relative block w-full overflow-hidden rounded-2xl text-left',
                      isSel && 'ring-4 ring-gold',
                    )}
                    // The photo's main colour shows while the image loads.
                    style={{ backgroundColor: ph.colors?.[0] ?? `${living.ink}14` }}
                  >
                    {ph.thumbUrl ? (
                      <FadeImg
                        src={ph.thumbUrl}
                        alt={ph.filename ?? ''}
                        ratio={ph.width && ph.height ? `${ph.width} / ${ph.height}` : undefined}
                      />
                    ) : (
                      <PhotoTile
                        theme={cfg.theme}
                        seed={i + 1}
                        ratio={ph.width && ph.height ? `${ph.width} / ${ph.height}` : '4 / 3'}
                      />
                    )}
                    {ph.status !== 'ready' && (
                      <span className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-xl bg-black/55 px-3 py-2 text-xs text-white backdrop-blur">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span className="truncate">{ph.filename}</span>
                        <span className="ml-auto opacity-70">Processing</span>
                      </span>
                    )}
                    {selecting && (
                      <span
                        className={cn(
                          'absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full border-2 border-white',
                          isSel ? 'bg-gold' : 'bg-black/30',
                        )}
                      >
                        {isSel && <Check className="h-3.5 w-3.5 text-ink" />}
                      </span>
                    )}
                  </button>
                </Reveal>
              );
            })}
          </div>
        )}
        {photosQ.hasNextPage && (
          <div className="mt-6 text-center">
            <Button
              variant={dark ? 'glass' : 'outline'}
              onClick={() => void photosQ.fetchNextPage()}
              disabled={photosQ.isFetchingNextPage}
            >
              Load more
            </Button>
          </div>
        )}
      </main>

      {canUpload && album && <DropOverlay albumName={album.name} onDrop={onDropFiles} />}
      {canUpload && uploading && (
        <UploadSheet
          up={up}
          albums={ev.albums.map((a) => ({ id: a.id, name: a.name }))}
          albumId={targetAlbumId}
          onAlbumChange={setUploadAlbumId}
          onMinimize={() => setUploading(false)}
          storageNote={
            ev.quota
              ? `${formatBytes(Math.max(0, ev.quota.limitBytes - ev.quota.usedBytes))} free of ${formatBytes(ev.quota.limitBytes)} on your plan`
              : null
          }
        />
      )}
      {!uploading && <UploadDock up={up} onExpand={() => setUploading(true)} />}
      {downloadsOpen && (
        <DownloadsPanel
          eventId={ev.id}
          album={album ? { id: album.id, name: album.name } : null}
          onClose={() => setDownloadsOpen(false)}
        />
      )}
      {peopleOpen && (
        <PeoplePanel
          eventId={ev.id}
          eventTitle={ev.title}
          albums={ev.albums}
          onClose={() => setPeopleOpen(false)}
        />
      )}
      {decorOpen && (
        <DecorPanel
          eventId={ev.id}
          albums={ev.albums.map((a) => ({ id: a.id, name: a.name }))}
          initialAlbumId={album?.id ?? null}
          onClose={() => setDecorOpen(false)}
        />
      )}
      {settings && (
        <SettingsDrawer
          ev={ev}
          onClose={() => setSettings(false)}
          onDeleted={() => router.replace(back)}
        />
      )}
    </div>
  );
}

/** Thumbnail that fades in once loaded, over its own main colour. */
function FadeImg({ src, alt, ratio }: { src: string; alt: string; ratio?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onLoad={() => setLoaded(true)}
      className={cn(
        'w-full transition-[opacity,transform] duration-700 ease-out',
        loaded ? 'scale-100 opacity-100' : 'scale-[1.02] opacity-0',
      )}
      style={ratio ? { aspectRatio: ratio } : undefined}
    />
  );
}

function ToolButton({
  dark,
  danger,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { dark: boolean; danger?: boolean }) {
  return (
    <button
      {...rest}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition disabled:cursor-not-allowed disabled:opacity-40',
        dark ? 'bg-white/10 hover:bg-white/20' : 'bg-ink/5 hover:bg-ink/10',
        danger && 'text-rose-500',
        className,
      )}
    />
  );
}

function SettingsDrawer({
  ev,
  onClose,
  onDeleted,
}: {
  ev: EventDetail;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(ev.title);
  const [date, setDate] = useState(ev.eventDate ?? '');
  const [hostUpload, setHostUpload] = useState(ev.hostCanUpload);
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      api(`/events/${ev.id}`, {
        method: 'PATCH',
        body: { title: title.trim(), eventDate: date || null, hostCanUpload: hostUpload },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['event', ev.id] });
      onClose();
    },
    onError: (e) => setErr((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: () => api(`/events/${ev.id}`, { method: 'DELETE' }),
    onSuccess: onDeleted,
    onError: (e) => setErr((e as Error).message),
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
          <h2 className="font-display text-3xl">Event settings</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form
          className="mt-8 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <label className="block">
            <span className="text-sm font-medium">Event name</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              className="mt-2 h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-2 h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
          </label>
          {ev.workspaceType === 'studio' && (
            <label className="flex items-start gap-3 rounded-2xl border border-ink/10 bg-white p-4">
              <input
                type="checkbox"
                checked={hostUpload}
                onChange={(e) => setHostUpload(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#0f5e5a]"
              />
              <span>
                <span className="block text-sm font-medium">Let the client upload photos</span>
                <span className="block text-sm text-ink/60">
                  Hosts can add their own photos to this event.
                </span>
              </span>
            </label>
          )}
          <Button type="submit" className="w-full" disabled={save.isPending}>
            {save.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Pencil className="h-4 w-4" /> Save changes
              </>
            )}
          </Button>
        </form>
        {ev.permissions['content.delete'] && (
          <div className="mt-10 rounded-2xl border border-rose-200 bg-rose-50 p-5">
            <p className="font-medium text-rose-900">Delete event</p>
            <p className="mt-1 text-sm text-rose-900/70">
              Moves the event and all its photos to trash. You can restore it for 30 days.
            </p>
            <Button
              variant="outline"
              className="mt-4 border-rose-300 text-rose-700 hover:bg-rose-100"
              disabled={remove.isPending}
              onClick={() => {
                if (
                  window.confirm(`Delete “${ev.title}”? You can restore it from Trash for 30 days.`)
                )
                  remove.mutate();
              }}
            >
              <Trash2 className="h-4 w-4" /> Move to trash
            </Button>
          </div>
        )}
        {ev.quota && (
          <p className="mt-8 text-xs text-ink/50">
            Storage: {formatBytes(ev.quota.usedBytes)} of {formatBytes(ev.quota.limitBytes)} used
          </p>
        )}
        {err && <p className="mt-4 text-sm text-rose-600">{err}</p>}
      </aside>
    </div>
  );
}
