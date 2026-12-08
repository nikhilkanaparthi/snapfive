import { isHexColor } from '@snap5/shared';
import { describe, expect, it } from 'vitest';
import { dominantColors } from './colors';

/** Raw RGB image made of solid runs: [[r,g,b], pixelCount][] */
function image(runs: [[number, number, number], number][]) {
  const out: number[] = [];
  for (const [[r, g, b], n] of runs) for (let i = 0; i < n; i++) out.push(r, g, b);
  return Uint8Array.from(out);
}

describe('dominantColors', () => {
  it('orders colours by how much of the photo they cover', () => {
    const c = dominantColors(
      image([
        [[20, 40, 200], 100], // blue, small
        [[240, 160, 30], 600], // marigold, most
        [[10, 90, 80], 300], // teal
      ]),
    );
    expect(c).toEqual(['#f0a01e', '#0a5a50', '#1428c8']);
  });

  it('folds near-identical shades together and caps the count', () => {
    const c = dominantColors(
      image([
        [[240, 160, 30], 500],
        [[236, 158, 34], 400], // same marigold, slightly off
        [[0, 0, 0], 50],
        [[255, 255, 255], 40],
        [[200, 0, 0], 30],
        [[0, 200, 0], 20],
      ]),
      4,
    );
    expect(c).toHaveLength(4);
    expect(c[0]).toBe('#f0a01e');
    expect(c.every(isHexColor)).toBe(true);
  });

  it('handles an empty buffer', () => {
    expect(dominantColors(new Uint8Array())).toEqual([]);
  });
});
