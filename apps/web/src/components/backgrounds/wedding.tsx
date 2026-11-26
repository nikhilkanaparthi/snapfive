import { range } from '@/lib/utils';
import type { CSSProperties } from 'react';

const petals = range(22, 11, (r) => ({
  left: `${r() * 100}%`,
  size: 10 + r() * 16,
  dur: `${14 + r() * 14}s`,
  delay: `${-r() * 28}s`,
  drift: `${-80 + r() * 160}px`,
  spin: `${240 + r() * 520}deg`,
  hue: r() > 0.5 ? '#f2b8b5' : r() > 0.5 ? '#f7d4cf' : '#e9c07a',
}));
const glows = range(10, 12, (r) => ({
  left: `${r() * 100}%`,
  top: `${r() * 100}%`,
  size: 60 + r() * 140,
  delay: `${-r() * 6}s`,
}));

function Mandala({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 200 200"
      className={className}
      style={style}
      fill="none"
      stroke="currentColor"
      strokeWidth="0.6"
    >
      {Array.from({ length: 16 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 22.5} 100 100)`}>
          <path d="M100 100 C 110 70, 110 40, 100 12 C 90 40, 90 70, 100 100Z" />
          <circle cx="100" cy="30" r="3" />
          <path d="M100 100 C 118 82, 126 62, 124 44" />
        </g>
      ))}
      {[18, 34, 52, 70, 88].map((r) => (
        <circle key={r} cx="100" cy="100" r={r} strokeDasharray={r % 2 ? '2 3' : undefined} />
      ))}
    </svg>
  );
}

export function WeddingBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(120%_80%_at_20%_0%,#fff8f1_0%,#fbe3dc_45%,#f3cfc2_75%,#e7b8a3_100%)]">
      <Mandala
        className="anim-spin-slow absolute -right-[12%] -top-[20%] h-[80vmin] w-[80vmin] text-[#b8873b]/25"
        style={{ '--dur': '180s' } as CSSProperties}
      />
      <Mandala
        className="anim-spin-slow absolute -bottom-[25%] -left-[15%] h-[70vmin] w-[70vmin] text-[#b8873b]/20"
        style={{ '--dur': '240s', animationDirection: 'reverse' } as CSSProperties}
      />
      {glows.map((g, i) => (
        <span
          key={i}
          className="anim-twinkle absolute rounded-full bg-[#fff3d6] blur-2xl"
          style={
            {
              left: g.left,
              top: g.top,
              width: g.size,
              height: g.size,
              '--dur': '7s',
              '--delay': g.delay,
            } as CSSProperties
          }
        />
      ))}
      {petals.map((p, i) => (
        <svg
          key={i}
          viewBox="0 0 20 20"
          className="anim-fall absolute top-0"
          style={
            {
              left: p.left,
              width: p.size,
              height: p.size,
              '--dur': p.dur,
              '--delay': p.delay,
              '--drift': p.drift,
              '--spin': p.spin,
            } as CSSProperties
          }
        >
          <path d="M10 1 C 17 5, 17 14, 10 19 C 3 14, 3 5, 10 1Z" fill={p.hue} opacity="0.9" />
          <path d="M10 3 L10 17" stroke="#fff" strokeOpacity="0.4" strokeWidth="0.6" />
        </svg>
      ))}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#e7b8a3]/40 to-transparent" />
    </div>
  );
}
