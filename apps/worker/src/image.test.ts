import exifr from 'exifr';
import piexif from 'piexifjs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { processImage, RejectedFileError } from './image';

async function jpegWithExif(opts: { width: number; height: number; orientation?: number }) {
  const raw = await sharp({
    create: { width: opts.width, height: opts.height, channels: 3, background: '#c9a45c' },
  })
    .jpeg()
    .toBuffer();
  const exif = piexif.dump({
    '0th': {
      [piexif.ImageIFD.Orientation]: opts.orientation ?? 1,
      [piexif.ImageIFD.Make]: 'TestCam',
    },
    Exif: { [piexif.ExifIFD.DateTimeOriginal]: '2026:02:14 18:30:00' },
    GPS: {
      [piexif.GPSIFD.GPSLatitudeRef]: 'N',
      [piexif.GPSIFD.GPSLatitude]: [
        [24, 1],
        [35, 1],
        [0, 1],
      ],
      [piexif.GPSIFD.GPSLongitudeRef]: 'E',
      [piexif.GPSIFD.GPSLongitude]: [
        [73, 1],
        [41, 1],
        [0, 1],
      ],
    },
  });
  return Buffer.from(piexif.insert(exif, raw.toString('binary')), 'binary');
}

describe('processImage', () => {
  it('strips GPS and all EXIF from web and thumb copies, keeps capture time', async () => {
    const src = await jpegWithExif({ width: 3000, height: 2000 });
    expect(await exifr.gps(src)).toMatchObject({ latitude: expect.any(Number) }); // sanity: source has GPS
    const out = await processImage(src);
    for (const copy of [out.web, out.thumb]) {
      expect(await exifr.gps(copy).catch(() => undefined)).toBeUndefined();
      expect(await exifr.parse(copy).catch(() => undefined)).toBeUndefined();
      const m = await sharp(copy).metadata();
      expect(m.format).toBe('webp');
      expect(m.exif).toBeUndefined();
    }
    expect(out.takenAt?.getFullYear()).toBe(2026);
    expect((await sharp(out.web).metadata()).width).toBe(2048);
    expect((await sharp(out.thumb).metadata()).width).toBe(480);
  });

  it('bakes in EXIF orientation (phone portrait shots)', async () => {
    const src = await jpegWithExif({ width: 1200, height: 800, orientation: 6 });
    const out = await processImage(src);
    expect([out.width, out.height]).toEqual([800, 1200]);
    const m = await sharp(out.web).metadata();
    expect([m.width, m.height]).toEqual([800, 1200]);
  });

  it('rejects files that are not really images, whatever they are called', async () => {
    const fakes = [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj'),
      Buffer.from('#!/bin/sh\nrm -rf /'),
      Buffer.from([0x4d, 0x5a, 0x90, 0x00]), // Windows executable header
    ];
    for (const f of fakes) await expect(processImage(f)).rejects.toBeInstanceOf(RejectedFileError);
  });

  it('rejects truncated/corrupt images instead of retrying forever', async () => {
    const good = await jpegWithExif({ width: 400, height: 300 });
    await expect(processImage(good.subarray(0, 300))).rejects.toBeInstanceOf(RejectedFileError);
  });
});
