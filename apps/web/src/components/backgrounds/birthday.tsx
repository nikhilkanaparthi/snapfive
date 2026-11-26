import { range } from '@/lib/utils';
import type { CSSProperties } from 'react';

const COLORS = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6'];
const confetti = range(46, 21, (r) => ({
  left: `${r() * 100}%`,
  w: 6 + r() * 6,
  h: r() > 0.5 ? 6 + r() * 6 : 3 + r() * 3,
  round: r() > 0.7,
  color: COLORS[Math.floor(r() * COLORS.length)],
  dur: `${7 + r() * 9}s`,
  delay: `${-r() * 16}s`,
  drift: `${-60 + r() * 120}px`,
  spin: `${360 + r() * 900}deg`,
}));
const balloons = range(7, 22, (r, i) => ({
  left: `${6 + i * 14 + r() * 6}%`,
  size: 46 + r() * 34,
  color: COLORS[(i * 3) % COLORS.length],
  dur: `${18 + r() * 12}s`,
  delay: `${-r() * 30}s`,
  drift: `${-30 + r() * 60}px`,
}));

export function BirthdayBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[linear-gradient(135deg,#fff1e6_0%,#ffd6e7_40%,#e9d5ff_75%,#c7d2fe_100%)]">
      <div className="absolute -left-20 top-10 h-96 w-96 rounded-full bg-[#fde68a]/50 blur-3xl" />
      <div className="absolute -right-10 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#f9a8d4]/40 blur-3xl" />
      {balloons.map((b, i) => (
        <svg
          key={i}
          viewBox="0 0 40 70"
          className="anim-rise absolute bottom-0"
          style={
            {
              left: b.left,
              width: b.size,
              height: b.size * 1.75,
              '--dur': b.dur,
              '--delay': b.delay,
              '--drift': b.drift,
            } as CSSProperties
          }
        >
          <defs>
            <radialGradient id={`bg${i}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="25%" stopColor={b.color} stopOpacity="0.95" />
              <stop offset="100%" stopColor={b.color} />
            </radialGradient>
          </defs>
          <ellipse cx="20" cy="18" rx="15" ry="18" fill={`url(#bg${i})`} />
          <path d="M18 35.5 L22 35.5 L20 38Z" fill={b.color} />
          <path
            d="M20 38 C 16 46, 24 52, 19 60 C 16 65, 21 68, 20 70"
            stroke="#6b7280"
            strokeOpacity="0.5"
            strokeWidth="0.6"
            fill="none"
          />
        </svg>
      ))}
      {confetti.map((c, i) => (
        <span
          key={i}
          className="anim-fall absolute top-0"
          style={
            {
              left: c.left,
              width: c.w,
              height: c.h,
              background: c.color,
              borderRadius: c.round ? 999 : 1,
              '--dur': c.dur,
              '--delay': c.delay,
              '--drift': c.drift,
              '--spin': c.spin,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
