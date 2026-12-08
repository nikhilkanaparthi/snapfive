import exifr from 'exifr';
import { fromBuffer } from 'file-type';
import convertHeic from 'heic-convert';
import sharp from 'sharp';
import { dominantColors } from './colors';

/** Real file types we accept, decided from magic bytes — never the client's claim. */
export const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/avif',
]);

/** Decompression-bomb guard: refuse images above this many pixels (≈ 100 MP). */
const MAX_PIXELS = 100_000_000;

export interface ProcessedImage {
  web: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  takenAt: Date | null;
  /** Main colours, most dominant first (#rrggbb), for the photo-matched theme. */
  colors: string[];
}

export class RejectedFileError extends Error {}

export async function detectType(buf: Buffer): Promise<string | null> {
  const t = await fromBuffer(buf);
  // file-type reports HEIC as image/heic or image/heif depending on brand.
  return t?.mime ?? null;
}

/**
 * Turn an original into the two shareable copies. sharp writes NO metadata
 * unless asked (we never call withMetadata), so GPS/EXIF/XMP/ICC personal data
 * is stripped from web and thumb copies (security rule #8). Orientation is
 * baked in via rotate() before the EXIF is dropped.
 */
export async function processImage(original: Buffer): Promise<ProcessedImage> {
  const type = await detectType(original);
  if (!type || !ACCEPTED_IMAGE_TYPES.has(type))
    throw new RejectedFileError(`unsupported file type ${type ?? 'unknown'}`);

  let input = original;
  if (type === 'image/heic' || type === 'image/heif') {
    // Prebuilt libvips can't decode HEVC-coded HEIC (iPhone); convert first.
    try {
      await sharp(original).metadata();
    } catch {
      input = Buffer.from(await convertHeic({ buffer: original, format: 'JPEG', quality: 0.92 }));
    }
  }

  const base = () => sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).rotate();
  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
    // Decoding the header isn't enough: force a full decode check up front so
    // pixel-limit and corrupt-data failures are rejections, not retries.
    await base().resize(8, 8).toBuffer();
  } catch (e) {
    throw new RejectedFileError(`unreadable image: ${(e as Error).message}`);
  }
  if (!meta.width || !meta.height) throw new RejectedFileError('not a readable image');
  const swap = (meta.orientation ?? 1) >= 5;

  const [web, thumb, tiny] = await Promise.all([
    base()
      .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer(),
    base()
      .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer(),
    // 32×32 is plenty to find a photo's main colours.
    base().resize(32, 32, { fit: 'cover' }).removeAlpha().raw().toBuffer(),
  ]);

  let takenAt: Date | null = null;
  try {
    const exif = await exifr.parse(original, { pick: ['DateTimeOriginal', 'CreateDate'] });
    const d = exif?.DateTimeOriginal ?? exif?.CreateDate;
    if (d instanceof Date && !Number.isNaN(d.getTime())) takenAt = d;
  } catch {
    /* no EXIF is fine */
  }

  return {
    web,
    thumb,
    width: swap ? meta.height : meta.width,
    height: swap ? meta.width : meta.height,
    takenAt,
    colors: dominantColors(tiny),
  };
}
