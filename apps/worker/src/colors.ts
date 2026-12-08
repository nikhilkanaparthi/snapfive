/**
 * A photo's main colours, most dominant first, as strict #rrggbb strings.
 * Used to theme the event page to match its photos (see paletteFromPhotos).
 *
 * `rgb` is raw interleaved RGB (3 bytes per pixel), e.g. a 32×32 downscale.
 * Pixels are grouped into coarse colour buckets; each bucket's average colour
 * is a candidate, and near-duplicates are folded together.
 */
export function dominantColors(rgb: Uint8Array, max = 4): string[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const r = rgb[i]!;
    const g = rgb[i + 1]!;
    const b = rgb[i + 2]!;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5); // 8 levels per channel
    const s = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    s.n++;
    s.r += r;
    s.g += g;
    s.b += b;
    buckets.set(key, s);
  }
  const avg = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .map((s) => [s.r / s.n, s.g / s.n, s.b / s.n] as const);
  const picked: (readonly [number, number, number])[] = [];
  for (const c of avg) {
    if (picked.length >= max) break;
    if (picked.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) >= 48))
      picked.push(c);
  }
  return picked.map(
    (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
  );
}
