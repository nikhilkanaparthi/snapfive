import { range } from '@/lib/utils';
import type { CSSProperties } from 'react';

const stars = range(60, 61, (r) => ({
  left: `${r() * 100}%`,
  top: `${r() * 100}%`,
  s: r() > 0.85 ? 2 : 1,
  dur: `${2 + r() * 4}s`,
  delay: `${-r() * 5}s`,
}));

export function CustomBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#070a1a]">
      <div className="anim-aurora absolute -left-[10%] top-[-10%] h-[70vmin] w-[80vmin] rounded-full bg-[#14b8a6]/35 blur-[100px]" />
      <div
        className="anim-aurora absolute right-[-15%] top-[10%] h-[65vmin] w-[70vmin] rounded-full bg-[#6366f1]/40 blur-[110px]"
        style={{ '--delay': '-7s', '--dur': '26s' } as CSSProperties}
      />
      <div
        className="anim-aurora absolute bottom-[-25%] left-[25%] h-[60vmin] w-[70vmin] rounded-full bg-[#d946ef]/25 blur-[110px]"
        style={{ '--delay': '-14s', '--dur': '30s' } as CSSProperties}
      />
      {stars.map((s, i) => (
        <span
          key={i}
          className="anim-twinkle absolute rounded-full bg-white"
          style={
            {
              left: s.left,
              top: s.top,
              width: s.s,
              height: s.s,
              '--dur': s.dur,
              '--delay': s.delay,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
