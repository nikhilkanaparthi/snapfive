import { describe, expect, it } from 'vitest';
import { EVENT_TYPES } from './event-types';
import { ambientPalette, contrast, isHexColor, luminance, paletteFromPhotos } from './palette';

// Deterministic pseudo-random colours for property-style checks.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}
const randomHex = (r: () => number) =>
  '#' +
  Array.from({ length: 3 }, () =>
    Math.floor(r() * 256)
      .toString(16)
      .padStart(2, '0'),
  ).join('');

function expectReadable(p: NonNullable<ReturnType<typeof paletteFromPhotos>>) {
  expect(contrast(p.ink, p.ground)).toBeGreaterThanOrEqual(7);
  expect(contrast(p.muted, p.ground)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(p.accent, p.ground)).toBeGreaterThanOrEqual(3);
  expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
  for (const c of [p.ground, p.accent, p.onAccent, p.ink, p.muted, ...p.orbs])
    expect(isHexColor(c)).toBe(true);
}

describe('isHexColor', () => {
  it('accepts only #rrggbb', () => {
    expect(isHexColor('#a1B2c3')).toBe(true);
    for (const bad of ['#abc', 'red', '#12345g', 'url(x)', '#123456;background:url(x)', 12, null])
      expect(isHexColor(bad)).toBe(false);
  });
});

describe('ambientPalette', () => {
  it.each(EVENT_TYPES)('%s is dark, readable and valid', (t) => {
    const p = ambientPalette(t);
    expect(p.dark).toBe(true);
    expectReadable(p);
  });
});

describe('paletteFromPhotos', () => {
  it('returns null with too few colours', () => {
    expect(paletteFromPhotos([])).toBeNull();
    expect(paletteFromPhotos([['#ff0000', '#fe0101']])).toBeNull();
  });

  it('ignores anything that is not a strict hex colour (CSS injection guard)', () => {
    const p = paletteFromPhotos([
      ['red', 'url(https://evil)', '#ff0000;x', null as unknown as string],
      ['#f2b65a', '#e88a4e', '#2c3a8c'],
      ['#f7d29a', '#d9773a'],
    ]);
    expect(p).not.toBeNull();
    expectReadable(p!);
  });

  it('bright, warm photos give a light warm page', () => {
    const p = paletteFromPhotos([
      ['#f7d29a', '#f2b65a', '#e88a4e', '#fff3e0'],
      ['#f4c27a', '#f9ddb0', '#d9773a'],
      ['#f6d7a6', '#e9a04d', '#f3c88a'],
    ])!;
    expect(p.dark).toBe(false);
    expect(luminance(p.ground)).toBeGreaterThan(0.6);
    expectReadable(p);
  });

  it('night-time photos give a dark page', () => {
    const p = paletteFromPhotos([
      ['#0a0e22', '#1e2a6b', '#ff5a5f', '#2a3166'],
      ['#101633', '#2c3a8c', '#ffc145'],
      ['#0b1220', '#1e3f99', '#4cc9f0'],
    ])!;
    expect(p.dark).toBe(true);
    expect(luminance(p.ground)).toBeLessThan(0.05);
    expectReadable(p);
  });

  it('is always readable, whatever the photos look like', () => {
    const r = rng(42);
    for (let i = 0; i < 300; i++) {
      const photos = Array.from({ length: 1 + Math.floor(r() * 12) }, () =>
        Array.from({ length: 1 + Math.floor(r() * 4) }, () => randomHex(r)),
      );
      const p = paletteFromPhotos(photos);
      if (p) expectReadable(p);
    }
  });
});
