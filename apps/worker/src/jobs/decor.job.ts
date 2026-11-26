import { eq, themeMedia, type Db } from '@snap5/db';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { processImage, RejectedFileError } from '../image';
import { objectKey, type Store } from '../storage';
import { MediaRejectedError, processAudio, processVideo } from '../video';

export interface DecorJobData {
  mediaId: string;
}

/**
 * Décor: images → WebP (2560px); videos → 1080p + 720p H.264 MP4, muted,
 * metadata stripped, ≤60s, plus a WebP poster; music → AAC .m4a.
 */
export async function runDecorJob(db: Db, store: Store, { mediaId }: DecorJobData, log = console) {
  const [m] = await db.select().from(themeMedia).where(eq(themeMedia.id, mediaId));
  if (!m || m.status !== 'processing') return 'skipped';
  const key = (k: string, ext: string) => objectKey(m.workspaceId, m.eventId, 'decor', k, ext);
  const original = key(m.objectKey, '');
  try {
    const buf = await store.get(original, m.bytes + 1);
    if (m.kind === 'image') {
      const img = await processImage(buf); // validates type, strips metadata
      const big = img.web;
      await store.put(key(m.objectKey, '.webp'), big, 'image/webp');
      await db
        .update(themeMedia)
        .set({ status: 'ready', width: img.width, height: img.height, processedBytes: big.length })
        .where(eq(themeMedia.id, mediaId));
    } else if (m.kind === 'video') {
      const v = await processVideo(buf);
      const posterKey = randomUUID();
      const poster = await sharp(v.posterJpeg).webp({ quality: 80 }).toBuffer();
      await store.put(key(m.objectKey, '_1080.mp4'), v.hd, 'video/mp4');
      await store.put(key(m.objectKey, '_720.mp4'), v.sd, 'video/mp4');
      await store.put(key(posterKey, '.webp'), poster, 'image/webp');
      await db
        .update(themeMedia)
        .set({
          status: 'ready',
          width: v.width,
          height: v.height,
          durationSec: v.duration,
          posterKey,
          processedBytes: v.hd.length + v.sd.length + poster.length,
        })
        .where(eq(themeMedia.id, mediaId));
    } else {
      const a = await processAudio(buf);
      await store.put(key(m.objectKey, '.m4a'), a.m4a, 'audio/mp4');
      await db
        .update(themeMedia)
        .set({ status: 'ready', durationSec: a.duration, processedBytes: a.m4a.length })
        .where(eq(themeMedia.id, mediaId));
    }
    // The raw upload is no longer needed once renditions exist.
    await store.deleteMany([original]);
    return 'ready';
  } catch (e) {
    if (e instanceof RejectedFileError || e instanceof MediaRejectedError) {
      log.warn(`décor ${mediaId} rejected: ${(e as Error).message}`);
      await store.deleteMany([original]);
      await db.update(themeMedia).set({ status: 'failed' }).where(eq(themeMedia.id, mediaId));
      return 'rejected';
    }
    throw e;
  }
}

export async function markDecorFailed(db: Db, mediaId: string) {
  await db.update(themeMedia).set({ status: 'failed' }).where(eq(themeMedia.id, mediaId));
}
