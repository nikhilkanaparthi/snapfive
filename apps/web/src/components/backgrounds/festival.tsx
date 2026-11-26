import { range } from '@/lib/utils';
import type { CSSProperties } from 'react';

const bokeh = range(34, 51, (r) => ({
  left: `${r() * 100}%`,
  top: `${r() * 75}%`,
  size: 6 + r() * 26,
  color: r() > 0.5 ? '#fbbf24' : r() > 0.5 ? '#fb7185' : '#f97316',
  dur: `${3 + r() * 4}s`,
  delay: `${-r() * 6}s`,
}));
const bursts = range(5, 52, (r) => ({
  left: `${8 + r() * 84}%`,
  top: `${6 + r() * 38}%`,
  size: 120 + r() * 140,
  delay: `${-r() * 8}s`,
  dur: `${3.5 + r() * 3}s`,
  color: r() > 0.5 ? '#fcd34d' : '#f472b6',
}));
const diyas = range(9, 53, (r, i) => ({
  left: `${4 + i * 11.5}%`,
  scale: 0.8 + r() * 0.5,
  delay: `${-r() * 2}s`,
}));

function Rangoli({ className, style }: { className?: string; style?: CSSProperties }) {
  const petals = (n: number, rad: number, color: string, len: number) =>
    Array.from({ length: n }, (_, i) => (
      <ellipse
        key={`${rad}-${i}`}
        cx="100"
        cy={100 - rad}
        rx={len / 3}
        ry={len}
        fill={color}
        opacity="0.85"
        transform={`rotate(${(360 / n) * i} 100 100)`}
      />
    ));
  return (
    <svg viewBox="0 0 200 200" className={className} style={style}>
      {petals(24, 78, '#f59e0b', 14)}
      {petals(16, 56, '#ec4899', 13)}
      {petals(12, 36, '#22d3ee', 11)}
      {petals(8, 18, '#a3e635', 9)}
      <circle cx="100" cy="100" r="8" fill="#fde68a" />
      <circle
        cx="100"
        cy="100"
        r="94"
        fill="none"
        stroke="#fbbf24"
        strokeWidth="1"
        strokeDasharray="2 4"
      />
    </svg>
  );
}

export function FestivalBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(120%_90%_at_50%_100%,#7c2d12_0%,#4a1035_35%,#1e0b30_70%,#0d0618_100%)]">
      <Rangoli
        className="anim-spin-slow absolute -right-[10%] top-[-15%] h-[70vmin] w-[70vmin] opacity-25"
        style={{ '--dur': '160s' } as CSSProperties}
      />
      <Rangoli
        className="anim-spin-slow absolute -left-[14%] bottom-[-30%] h-[60vmin] w-[60vmin] opacity-15"
        style={{ '--dur': '200s', animationDirection: 'reverse' } as CSSProperties}
      />
      {bursts.map((b, i) => (
        <span
          key={i}
          className="anim-burst absolute rounded-full"
          style={
            {
              left: b.left,
              top: b.top,
              width: b.size,
              height: b.size,
              marginLeft: -b.size / 2,
              marginTop: -b.size / 2,
              background: `repeating-conic-gradient(from 0deg, ${b.color} 0deg 2deg, transparent 2deg 15deg)`,
              maskImage:
                'radial-gradient(circle, transparent 30%, black 32%, black 60%, transparent 70%)',
              WebkitMaskImage:
                'radial-gradient(circle, transparent 30%, black 32%, black 60%, transparent 70%)',
              '--delay': b.delay,
              '--dur': b.dur,
            } as CSSProperties
          }
        />
      ))}
      {bokeh.map((b, i) => (
        <span
          key={i}
          className="anim-twinkle absolute rounded-full blur-[2px]"
          style={
            {
              left: b.left,
              top: b.top,
              width: b.size,
              height: b.size,
              background: b.color,
              boxShadow: `0 0 ${b.size}px ${b.color}`,
              '--dur': b.dur,
              '--delay': b.delay,
            } as CSSProperties
          }
        />
      ))}
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/50 to-transparent" />
      {diyas.map((d, i) => (
        <svg
          key={i}
          viewBox="0 0 60 60"
          className="absolute bottom-3 w-14"
          style={{ left: d.left, transform: `scale(${d.scale})` }}
        >
          <ellipse
            cx="30"
            cy="30"
            rx="22"
            ry="22"
            fill="#fbbf24"
            opacity="0.18"
            className="anim-twinkle"
            style={{ '--dur': '2.4s', '--delay': d.delay } as CSSProperties}
          />
          <g className="anim-flicker" style={{ '--delay': d.delay } as CSSProperties}>
            <path d="M30 14 C 36 24, 35 32, 30 36 C 25 32, 24 24, 30 14Z" fill="#fb923c" />
            <path d="M30 21 C 33 27, 33 31, 30 34 C 27 31, 27 27, 30 21Z" fill="#fef08a" />
          </g>
          <path d="M10 38 Q 30 30 50 38 Q 46 52 30 52 Q 14 52 10 38Z" fill="#b45309" />
          <path d="M12 39 Q 30 33 48 39" stroke="#fcd34d" strokeWidth="1.5" fill="none" />
          <circle cx="20" cy="45" r="1.4" fill="#fde68a" />
          <circle cx="30" cy="47" r="1.4" fill="#fde68a" />
          <circle cx="40" cy="45" r="1.4" fill="#fde68a" />
        </svg>
      ))}
    </div>
  );
}
