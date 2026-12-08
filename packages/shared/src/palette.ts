import type { EventType } from './event-types';

/**
 * The "living" event page theme: a ground colour, three drifting light
 * colours, an accent for buttons, and text colours that are always readable.
 *
 * Before any photos exist an event uses its type's ambient mood. Once photos
 * are processed, the worker stores each photo's main colours and
 * `paletteFromPhotos` turns them into a theme that matches the event.
 */
export interface LivingPalette {
  ground: string;
  orbs: readonly [string, string, string];
  accent: string;
  /** Text/icon colour on top of `accent`. */
  onAccent: string;
  /** Main text colour on `ground` (contrast ≥ 7:1). */
  ink: string;
  /** Secondary text colour on `ground` (contrast ≥ 4.5:1). */
  muted: string;
  /** true = dark ground, light text. */
  dark: boolean;
}

/** Strict #rrggbb only. Colours end up in CSS, so nothing else is accepted. */
const HEX = /^#[0-9a-f]{6}$/i;
export const isHexColor = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const toHex = ([r, g, b]: Rgb) =>
  '#' +
  [r, g, b]
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
/** Blend `a` toward `b` by `t` (0 = a, 1 = b). */
export const mixHex = (a: string, b: string, t: number) => {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as Rgb);
};
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
/** WCAG relative luminance, 0 (black) – 1 (white). */
export const luminance = (hex: string) => {
  const [r, g, b] = toRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
/** WCAG contrast ratio between two colours, 1 – 21. */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const saturation = (hex: string) => {
  const [r, g, b] = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};
const distance = (a: string, b: string) => {
  const x = toRgb(a);
  const y = toRgb(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
/** Push `fg` toward black or white until it reaches `min` contrast on `bg`. */
const ensureContrast = (fg: string, bg: string, min: number) => {
  const target = luminance(bg) > 0.4 ? '#000000' : '#ffffff';
  let c = fg;
  for (let t = 0.1; contrast(c, bg) < min && t <= 1; t += 0.1) c = mixHex(fg, target, t);
  return contrast(c, bg) >= min ? c : target;
};

function finish(
  ground: string,
  orbs: readonly [string, string, string],
  accentSeed: string,
): LivingPalette {
  const dark = luminance(ground) < 0.4;
  const inkSeed = dark ? mixHex(accentSeed, '#ffffff', 0.9) : mixHex(accentSeed, '#000000', 0.82);
  const ink = ensureContrast(inkSeed, ground, 7);
  const muted = ensureContrast(mixHex(ink, ground, 0.3), ground, 4.5);
  // Buttons: dark text on a lighter accent on dark pages, white text on a
  // deeper accent on light pages. Moving the accent away from the label also
  // moves it away from the ground, so both checks hold: label ≥ 4.5:1 on the
  // button, button ≥ 3:1 on the page.
  const onAccent = dark ? '#1a1208' : '#ffffff';
  const accent = ensureContrast(ensureContrast(accentSeed, ground, 3), onAccent, 4.5);
  return { ground, orbs, accent, onAccent, ink, muted, dark };
}

/** Each event type's mood before any photos arrive: drifting light on a deep ground. */
const AMBIENT: Record<EventType, [ground: string, orbs: [string, string, string], accent: string]> =
  {
    wedding: ['#10201f', ['#f4a11d', '#e86a4f', '#1f7a72'], '#f4a11d'],
    birthday: ['#1e1030', ['#ff7eb6', '#ffd166', '#6ec6ff'], '#ffd166'],
    corporate: ['#0b1426', ['#3d7bff', '#22c1c3', '#6c5ce7'], '#22c1c3'],
    school: ['#0f2416', ['#7bd35a', '#ffd23f', '#38a3e8'], '#ffd23f'],
    festival: ['#1a0f24', ['#f5a524', '#e8336d', '#7b3fbf'], '#f5a524'],
    custom: ['#0f1724', ['#5eead4', '#f4a11d', '#7c5cff'], '#5eead4'],
  };

export function ambientPalette(type: EventType): LivingPalette {
  const [ground, orbs, accent] = AMBIENT[type];
  return finish(ground, orbs, accent);
}

/**
 * Build a theme from photos' main colours. `photoColors` holds one list per
 * photo, most dominant colour first (as the worker stores them). Returns null
 * when there is too little to go on, so the caller keeps the ambient mood.
 */
export function paletteFromPhotos(
  photoColors: readonly (readonly unknown[] | null | undefined)[],
): LivingPalette | null {
  // Weight each colour by how dominant it was in its photo.
  const weights = new Map<string, number>();
  for (const list of photoColors) {
    if (!Array.isArray(list)) continue;
    list.slice(0, 4).forEach((c, i) => {
      if (!isHexColor(c)) return;
      const hex = c.toLowerCase();
      weights.set(hex, (weights.get(hex) ?? 0) + (4 - i));
    });
  }
  if (weights.size < 3) return null;

  // Merge near-identical colours so one dominant shade isn't counted many times.
  const merged: { hex: string; w: number }[] = [];
  for (const [hex, w] of [...weights].sort((a, b) => b[1] - a[1])) {
    const near = merged.find((m) => distance(m.hex, hex) < 40);
    if (near) near.w += w;
    else merged.push({ hex, w });
  }
  if (merged.length < 3) return null;

  // Overall brightness decides a light or dark page, like the photos themselves.
  const top = merged.slice(0, 6);
  const total = top.reduce((s, m) => s + m.w, 0);
  const avgLum = top.reduce((s, m) => s + luminance(m.hex) * m.w, 0) / total;
  const dark = avgLum < 0.3;

  // Light colours: the most vivid common shades.
  const vivid = [...merged]
    .sort((a, b) => b.w * (0.35 + saturation(b.hex)) - a.w * (0.35 + saturation(a.hex)))
    .map((m) => m.hex);
  const orbs = [vivid[0]!, vivid[1]!, vivid[2]!] as const;

  // Ground: the most common shade, pushed very dark or very light.
  const base = merged[0]!.hex;
  const ground = dark ? mixHex(base, '#000000', 0.78) : mixHex(base, '#ffffff', 0.86);

  // Accent: the most saturated reasonably common colour.
  const accentSeed =
    [...merged.slice(0, 8)].sort((a, b) => saturation(b.hex) - saturation(a.hex))[0]?.hex ??
    vivid[0]!;
  return finish(ground, orbs, accentSeed);
}
