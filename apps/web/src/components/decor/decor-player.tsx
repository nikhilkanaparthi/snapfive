'use client';

import { useEffect, useMemo, useState } from 'react';
import type { DecorItem, ThemeSettings } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Should we avoid motion/video? (reduced motion, Data Saver, slow network) */
function usePosterOnly() {
  const [posterOnly, setPosterOnly] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const conn = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    const slow =
      Boolean(conn?.saveData) || ['slow-2g', '2g', '3g'].includes(conn?.effectiveType ?? '');
    const update = () => setPosterOnly(mq.matches || slow);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return posterOnly;
}

function useIsMobile() {
  const [m, setM] = useState(false);
  useEffect(() => setM(window.matchMedia('(max-width: 768px)').matches), []);
  return m;
}

function shuffled<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

/**
 * Rolls the host's décor behind the event: crossfade between items, slow zoom
 * on images, 5–15 s each. Only the current + next item are mounted. Videos are
 * muted/looped/inline, 720p on mobile, poster-only on Data Saver / slow
 * networks / reduced motion. `start` lets the page load photos first.
 */
export function DecorPlayer({
  items,
  theme,
  start = true,
  className,
}: {
  items: DecorItem[];
  theme: ThemeSettings;
  start?: boolean;
  className?: string;
}) {
  const posterOnly = usePosterOnly();
  const mobile = useIsMobile();
  const ready = useMemo(
    () => items.filter((i) => i.status === 'ready' && (i.url || i.posterUrl)),
    [items],
  );
  const order = useMemo(
    () => (theme.shuffle ? shuffled(ready) : ready),
    [ready.map((r) => r.id).join(), theme.shuffle],
  );
  const [i, setI] = useState(0);

  useEffect(() => {
    if (!start || order.length < 2 || posterOnly) return;
    const t = setInterval(() => setI((x) => (x + 1) % order.length), theme.intervalSec * 1000);
    return () => clearInterval(t);
  }, [start, order.length, theme.intervalSec, posterOnly]);

  if (!order.length || !start) return null;
  const cur = order[i % order.length]!;
  const next = order[(i + 1) % order.length]!;
  const overlay =
    theme.overlayMode === 'dark'
      ? { background: `rgba(0,0,0,${theme.overlayStrength / 100})` }
      : theme.overlayMode === 'light'
        ? { background: `rgba(255,255,255,${theme.overlayStrength / 100})` }
        : {
            backdropFilter: `blur(${Math.round(theme.overlayStrength / 4)}px)`,
            background: 'rgba(0,0,0,0.15)',
          };

  return (
    <div
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
    >
      {[cur, next].map((item, layer) => (
        <div
          key={`${item.id}-${layer === 0 ? i : i + 1}`}
          className={cn(
            'absolute inset-0 transition-opacity duration-[1500ms]',
            layer === 0 ? 'opacity-100' : 'opacity-0',
          )}
        >
          {item.kind === 'video' && !posterOnly && layer === 0 ? (
            <video
              className="h-full w-full object-cover"
              src={(mobile ? item.sdUrl : item.hdUrl) ?? undefined}
              poster={item.posterUrl ?? undefined}
              muted
              loop
              playsInline
              autoPlay
              preload="metadata"
            />
          ) : (
            <img
              src={(item.kind === 'video' ? item.posterUrl : item.url) ?? ''}
              alt=""
              loading={layer === 0 ? 'eager' : 'lazy'}
              className={cn(
                'h-full w-full object-cover',
                theme.transition === 'zoom' &&
                  !posterOnly &&
                  layer === 0 &&
                  'animate-[kenburns_var(--dur)_ease-out_forwards]',
              )}
              style={{ '--dur': `${theme.intervalSec + 2}s` } as React.CSSProperties}
            />
          )}
        </div>
      ))}
      <div className="absolute inset-0" style={overlay} />
    </div>
  );
}

/** Tap-to-play background music (never autoplays). */
export function MusicButton({ src, dark }: { src: string; dark: boolean }) {
  const [audio] = useState(() => (typeof Audio !== 'undefined' ? new Audio() : null));
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!audio) return;
    audio.src = src;
    audio.loop = true;
    return () => {
      audio.pause();
    };
  }, [audio, src]);
  return (
    <button
      onClick={() => {
        if (!audio) return;
        if (playing) audio.pause();
        else void audio.play();
        setPlaying(!playing);
      }}
      className={cn(
        'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm',
        dark ? 'glass' : 'glass-light',
      )}
      aria-pressed={playing}
    >
      <span
        className={cn(
          'flex h-3 items-end gap-0.5',
          playing && '[&>i]:animate-[eq_0.9s_ease-in-out_infinite]',
        )}
      >
        {[0, 1, 2].map((k) => (
          <i
            key={k}
            className="block w-0.5 rounded bg-current"
            style={{ height: playing ? `${6 + k * 3}px` : '4px', animationDelay: `${k * 0.15}s` }}
          />
        ))}
      </span>
      {playing ? 'Pause music' : 'Play music'}
    </button>
  );
}
