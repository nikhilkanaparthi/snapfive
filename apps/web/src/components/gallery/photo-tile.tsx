import type { EventTheme } from '@snap5/shared';
import { cn, seeded } from '@/lib/utils';

const RATIOS = ['3 / 4', '4 / 3', '1 / 1', '2 / 3', '3 / 2', '4 / 5'];

/**
 * Abstract, art-directed placeholder for a photo (demo only). Real galleries
 * render short-lived signed thumbnail URLs here.
 */
export function PhotoTile({
  theme,
  seed,
  className,
  ratio,
}: {
  theme: EventTheme;
  seed: number;
  className?: string;
  ratio?: string;
}) {
  const r = seeded(seed * 9973 + 7);
  const [a, b, c] = theme.palette;
  const aspect = ratio ?? RATIOS[Math.floor(r() * RATIOS.length)];
  const blobs = Array.from({ length: 4 }, () => ({ x: r() * 100, y: r() * 100, s: 25 + r() * 55 }));
  const angle = Math.floor(r() * 360);
  const horizon = 45 + r() * 30;
  return (
    <div
      className={cn('relative w-full overflow-hidden', className)}
      style={{
        aspectRatio: aspect,
        background: [
          ...blobs.map(
            (bl, i) =>
              `radial-gradient(circle at ${bl.x}% ${bl.y}%, ${[c, b, a, theme.accent][i]}cc 0%, transparent ${bl.s}%)`,
          ),
          `linear-gradient(${angle}deg, ${a}, ${b} 55%, ${c})`,
        ].join(','),
      }}
    >
      {/* soft "subject" silhouettes for a photographic feel */}
      <div
        className="absolute inset-x-0 bottom-0"
        style={{
          top: `${horizon}%`,
          background: `linear-gradient(to top, ${theme.dark ? '#00000088' : '#00000033'}, transparent)`,
        }}
      />
      <div
        className="absolute rounded-full blur-md"
        style={{
          left: `${20 + r() * 50}%`,
          top: `${horizon - 22}%`,
          width: '18%',
          aspectRatio: '1',
          background: '#ffffff40',
        }}
      />
      <div
        className="absolute rounded-[40%] blur-sm"
        style={{
          left: `${15 + r() * 50}%`,
          top: `${horizon - 8}%`,
          width: '28%',
          height: '60%',
          background: '#00000022',
        }}
      />
    </div>
  );
}
