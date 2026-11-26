import { range } from '@/lib/utils';
import type { CSSProperties } from 'react';

const streaks = range(6, 31, (r) => ({
  top: `${10 + r() * 80}%`,
  dur: `${7 + r() * 8}s`,
  delay: `${-r() * 14}s`,
  w: 120 + r() * 220,
}));
const nodes = range(26, 32, (r) => ({
  left: `${r() * 100}%`,
  top: `${r() * 100}%`,
  delay: `${-r() * 4}s`,
  dur: `${2.5 + r() * 3}s`,
}));

export function CorporateBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(100%_70%_at_70%_0%,#1e3a8a_0%,#0f1d3d_45%,#070b16_100%)]">
      {/* perspective grid floor */}
      <div className="absolute inset-x-[-50%] bottom-[-10%] h-[70%] origin-bottom [transform:perspective(600px)_rotateX(62deg)]">
        <div
          className="h-full w-full [animation:grid-pan_6s_linear_infinite]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(96,165,250,0.25) 1px, transparent 1px), linear-gradient(90deg, rgba(96,165,250,0.25) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'linear-gradient(to top, black 10%, transparent 90%)',
            WebkitMaskImage: 'linear-gradient(to top, black 10%, transparent 90%)',
          }}
        />
      </div>
      <div className="anim-aurora absolute left-[10%] top-[8%] h-[45vmin] w-[45vmin] rounded-full bg-[#3b82f6]/30 blur-[90px]" />
      <div
        className="anim-aurora absolute right-[5%] top-[20%] h-[38vmin] w-[38vmin] rounded-full bg-[#06b6d4]/20 blur-[90px]"
        style={{ '--delay': '-8s' } as CSSProperties}
      />
      {nodes.map((n, i) => (
        <span
          key={i}
          className="anim-twinkle absolute h-1 w-1 rounded-full bg-sky-300 shadow-[0_0_12px_2px_rgba(125,211,252,0.7)]"
          style={{ left: n.left, top: n.top, '--delay': n.delay, '--dur': n.dur } as CSSProperties}
        />
      ))}
      {streaks.map((s, i) => (
        <span
          key={i}
          className="anim-streak absolute h-px bg-gradient-to-r from-transparent via-sky-300/80 to-transparent"
          style={{ top: s.top, width: s.w, '--dur': s.dur, '--delay': s.delay } as CSSProperties}
        />
      ))}
    </div>
  );
}
