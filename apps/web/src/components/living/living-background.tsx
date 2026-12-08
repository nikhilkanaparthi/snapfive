'use client';

import type { LivingPalette } from '@snap5/shared';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/** true when the visitor asked the browser to save data (Chrome "Lite"/Data Saver). */
function useSaveData() {
  const [save, setSave] = useState(false);
  useEffect(() => {
    const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    setSave(Boolean(c?.saveData));
  }, []);
  return save;
}

/**
 * Slow, drifting light in the event's colours. Before photos arrive it uses
 * the event type's mood; once photos are in, their own colours. Colour changes
 * crossfade over 1.6 s. Still (no motion) for reduced-motion and Data Saver.
 */
export function LivingBackground({
  palette,
  className,
}: {
  palette: LivingPalette;
  className?: string;
}) {
  const still = useSaveData();
  const [a, b, c] = palette.orbs;
  // Sized as % of the container, so it works full-page and on small cards alike.
  const orb =
    'absolute rounded-full blur-[min(70px,12vw)] transition-[background-color] duration-[1600ms]';
  return (
    <div
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
      style={{ backgroundColor: palette.ground, transition: 'background-color 1.6s ease' }}
    >
      <div
        className={cn(orb, !still && 'anim-orb-a')}
        style={{
          backgroundColor: a,
          width: '95%',
          aspectRatio: '1',
          left: '-30%',
          top: '-35%',
          opacity: palette.dark ? 0.7 : 0.55,
        }}
      />
      <div
        className={cn(orb, !still && 'anim-orb-b')}
        style={{
          backgroundColor: b,
          width: '80%',
          aspectRatio: '1',
          right: '-35%',
          top: '30%',
          opacity: palette.dark ? 0.6 : 0.5,
        }}
      />
      <div
        className={cn(orb, !still && 'anim-orb-c')}
        style={{
          backgroundColor: c,
          width: '85%',
          aspectRatio: '1',
          left: '10%',
          bottom: '-45%',
          opacity: palette.dark ? 0.55 : 0.45,
        }}
      />
    </div>
  );
}
