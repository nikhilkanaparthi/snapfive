import { range } from '@/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;
const DOODLES: ReactNode[] = [
  <path
    key="star"
    {...STROKE}
    d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z"
  />,
  <path key="plane" {...STROKE} d="M2 12l20-8-7 18-3-7-10-3zM12 15l3-3" />,
  <g key="pencil" {...STROKE}>
    <path d="M4 20l1-5L16 4l4 4L9 19z" />
    <path d="M14 6l4 4" />
  </g>,
  <g key="book" {...STROKE}>
    <path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z" />
    <path d="M12 6v14" />
  </g>,
  <g key="trophy" {...STROKE}>
    <path d="M7 4h10v5a5 5 0 01-10 0z" />
    <path d="M7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 14v4M8 21h8" />
  </g>,
  <g key="abc">
    <text
      x="1"
      y="17"
      fontSize="13"
      fontWeight="700"
      fill="currentColor"
      fontFamily="ui-rounded, system-ui"
    >
      ABC
    </text>
  </g>,
  <g key="sun" {...STROKE}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5" />
  </g>,
];
const COLORS = ['#16a34a', '#2563eb', '#f59e0b', '#ef4444', '#7c3aed', '#0891b2'];
const items = range(24, 41, (r, i) => ({
  left: `${r() * 96}%`,
  top: `${r() * 92}%`,
  size: 26 + r() * 30,
  doodle: DOODLES[i % DOODLES.length],
  color: COLORS[Math.floor(r() * COLORS.length)],
  r: `${-20 + r() * 40}deg`,
  dur: `${6 + r() * 6}s`,
  delay: `${-r() * 8}s`,
}));

export function SchoolBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#f4fbf3]">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(90deg, transparent 63px, rgba(239,68,68,0.35) 63px, rgba(239,68,68,0.35) 65px, transparent 65px), repeating-linear-gradient(transparent 0 31px, rgba(59,130,246,0.18) 31px 32px)',
        }}
      />
      <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#fde047]/50 blur-3xl" />
      <div className="absolute -bottom-32 left-1/4 h-96 w-[36rem] rounded-full bg-[#86efac]/40 blur-3xl" />
      {items.map((d, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="anim-float absolute opacity-60"
          style={
            {
              left: d.left,
              top: d.top,
              width: d.size,
              height: d.size,
              color: d.color,
              '--r': d.r,
              '--dur': d.dur,
              '--delay': d.delay,
            } as CSSProperties
          }
        >
          {d.doodle}
        </svg>
      ))}
    </div>
  );
}
