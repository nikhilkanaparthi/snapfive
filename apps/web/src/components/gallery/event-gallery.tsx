'use client';

import {
  ambientPalette,
  EVENT_TYPE_CONFIG,
  EVENT_TYPES,
  can,
  paletteFromPhotos,
  type Action,
  type EventRole,
  type EventType,
} from '@snap5/shared';
import {
  ArrowLeft,
  Download,
  Eye,
  FolderLock,
  Lock,
  Share2,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { LivingBackground } from '@/components/living/living-background';
import { LetterReveal, Reveal } from '@/components/living/motion';
import { Logo } from '@/components/logo';
import { cn } from '@/lib/utils';
import { DEMO_EVENTS } from '@/lib/demo';
import { Lightbox } from './lightbox';
import { PhotoTile } from './photo-tile';

const ROLE_LABEL: Record<EventRole, string> = {
  owner: 'Owner',
  studio_staff: 'Studio staff',
  host: 'Host',
  viewer: 'Guest',
};

const TOOLBAR: { action: Action; label: string; icon: typeof Upload }[] = [
  { action: 'photo.upload', label: 'Upload', icon: Upload },
  { action: 'member.invite', label: 'Invite', icon: Share2 },
  { action: 'photo.download', label: 'Download', icon: Download },
  { action: 'content.delete', label: 'Delete', icon: Trash2 },
];

export function EventGallery({ type }: { type: EventType }) {
  const cfg = EVENT_TYPE_CONFIG[type];
  const demo = DEMO_EVENTS[type];
  const roles: EventRole[] =
    demo.workspace === 'studio' ? ['owner', 'studio_staff', 'host', 'viewer'] : ['owner', 'viewer'];
  const [role, setRole] = useState<EventRole>('owner');
  const [album, setAlbum] = useState(0);
  const [open, setOpen] = useState<number | null>(null);

  // Demo guest only has the first two albums granted, with downloads allowed.
  const visibleAlbums = role === 'viewer' ? cfg.albumTemplates.slice(0, 2) : cfg.albumTemplates;
  const currentAlbum = Math.min(album, visibleAlbums.length - 1);
  const ctx = {
    role,
    workspaceType: demo.workspace,
    hostCanUpload: false,
    viewerCanDownload: true,
  } as const;
  const photos = useMemo(
    () => Array.from({ length: 24 }, (_, i) => i + currentAlbum * 100 + type.length * 7),
    [currentAlbum, type],
  );
  // Demo photos are drawn from the type's palette, so the page themes itself
  // from those colours, exactly as a real event does from its photos.
  const living = useMemo(
    () =>
      paletteFromPhotos([
        // Like real photos: the two base shades dominate, the accent is a highlight.
        [cfg.theme.palette[0], cfg.theme.palette[1], cfg.theme.palette[2], cfg.theme.accent],
        [cfg.theme.palette[1], cfg.theme.palette[0], cfg.theme.accent],
        [cfg.theme.palette[0], cfg.theme.palette[2], cfg.theme.palette[1]],
      ]) ?? ambientPalette(type),
    [cfg, type],
  );
  const dark = living.dark;

  return (
    <div
      className="relative isolate min-h-screen"
      style={{ backgroundColor: living.ground, color: living.ink }}
    >
      <LivingBackground palette={living} className="fixed -z-10" />
      {/* Cover */}
      <header className="relative isolate h-[72svh] min-h-[520px] overflow-hidden">
        <div className="container relative flex items-center justify-between pt-5">
          <Link
            href="/"
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm',
              dark ? 'glass' : 'glass-light',
            )}
          >
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
          <div
            className={cn(
              'flex gap-1 overflow-x-auto rounded-full p-1',
              dark ? 'glass' : 'glass-light',
            )}
          >
            {EVENT_TYPES.map((t) => (
              <Link
                key={t}
                href={`/demo/${t}`}
                title={EVENT_TYPE_CONFIG[t].label}
                className={cn(
                  'grid h-8 w-8 place-items-center rounded-full text-base transition',
                  t === type ? (dark ? 'bg-white/90' : 'bg-ink/90') : 'hover:bg-black/10',
                )}
              >
                {EVENT_TYPE_CONFIG[t].emoji}
              </Link>
            ))}
          </div>
        </div>
        <div className="container relative flex h-[calc(100%-4rem)] flex-col items-center justify-center text-center">
          <p className="anim-fade-up text-xs uppercase tracking-[0.3em] opacity-70">
            {cfg.label} · {demo.date}
          </p>
          <h1 className="mt-4 text-balance font-display text-5xl sm:text-7xl">
            <LetterReveal text={demo.title} />
          </h1>
          <p
            className="anim-fade-up mt-4 text-sm opacity-75"
            style={{ '--delay': '0.2s' } as React.CSSProperties}
          >
            {demo.workspace === 'studio' ? `Photos by ${demo.by}` : `Shared by ${demo.by}`}
          </p>
          <div
            className={cn(
              'anim-fade-up mt-6 inline-flex items-center gap-4 rounded-full px-4 py-2 text-xs',
              dark ? 'glass' : 'glass-light',
            )}
            style={{ '--delay': '0.3s' } as React.CSSProperties}
          >
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" /> Private event
            </span>
            <span className="h-3 w-px bg-current opacity-30" />
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> {demo.guests} invited
            </span>
            <span className="h-3 w-px bg-current opacity-30" />
            <span>{demo.photos.toLocaleString('en-IN')} photos</span>
          </div>
        </div>
      </header>

      {/* Sticky toolbar */}
      <div
        className={cn(
          'sticky top-0 z-30 border-b backdrop-blur-xl',
          dark ? 'border-white/10' : 'border-ink/5',
        )}
        style={{ backgroundColor: `${living.ground}cc` }}
      >
        <div className="container flex flex-wrap items-center justify-between gap-3 py-3">
          <nav className="flex gap-1 overflow-x-auto">
            {visibleAlbums.map((a, i) => (
              <button
                key={a}
                onClick={() => setAlbum(i)}
                className={cn(
                  'press whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium duration-300',
                  i !== currentAlbum && 'opacity-60 hover:opacity-100',
                )}
                style={
                  i === currentAlbum
                    ? { backgroundColor: living.accent, color: living.onAccent }
                    : undefined
                }
              >
                {a}
              </button>
            ))}
            {role === 'viewer' && cfg.albumTemplates.length > 2 && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap px-3 text-xs opacity-50">
                <FolderLock className="h-3.5 w-3.5" /> {cfg.albumTemplates.length - 2} albums not
                shared with you
              </span>
            )}
          </nav>
          <div className="flex items-center gap-2">
            {TOOLBAR.map(({ action, label, icon: Icon }) => {
              const allowed = can(ctx, action);
              return (
                <button
                  key={action}
                  disabled={!allowed}
                  title={allowed ? label : `${ROLE_LABEL[role]} can't ${label.toLowerCase()}`}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition disabled:cursor-not-allowed disabled:opacity-30',
                    dark ? 'bg-white/10 hover:bg-white/20' : 'bg-ink/5 hover:bg-ink/10',
                    action === 'content.delete' && allowed && 'text-rose-500',
                  )}
                >
                  <Icon className="h-4 w-4" /> <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Masonry grid */}
      <main className="container py-8">
        <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
          {photos.map((seed, i) => (
            <Reveal key={seed} index={i} className="mb-3 break-inside-avoid">
              <button
                onClick={() => setOpen(i)}
                className="tile-lift group block w-full overflow-hidden rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <PhotoTile theme={cfg.theme} seed={seed} />
              </button>
            </Reveal>
          ))}
        </div>
      </main>

      {/* Role switcher (demo of the permission matrix) */}
      <div className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2">
        <div className="flex items-center gap-1 rounded-full border border-white/20 bg-ink/90 p-1.5 pl-4 text-sm text-white shadow-lift backdrop-blur-xl">
          <Eye className="h-4 w-4 opacity-60" />
          <span className="mr-2 hidden opacity-60 sm:inline">View as</span>
          {roles.map((r) => (
            <button
              key={r}
              onClick={() => setRole(r)}
              className={cn(
                'rounded-full px-3 py-1.5 transition',
                r === role ? 'bg-gold text-ink' : 'text-white/70 hover:text-white',
              )}
            >
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      </div>

      <footer className={cn('py-12 text-center text-xs opacity-50')}>
        <div className="flex justify-center">
          <Logo light={dark} />
        </div>
        <p className="mt-3">Demo gallery with illustrative content.</p>
      </footer>

      {open !== null && (
        <Lightbox
          count={photos.length}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          canDownload={can(ctx, 'photo.download')}
          original={can(ctx, 'photo.download_original')}
          render={(i) => (
            <PhotoTile theme={cfg.theme} seed={photos[i]!} className="max-h-[78vh] rounded-2xl" />
          )}
        />
      )}
    </div>
  );
}
