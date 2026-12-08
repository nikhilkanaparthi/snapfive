import { eq, photos, type Db } from '@snap5/db';
import { processImage, RejectedFileError } from '../image';
import { objectKey, type Store } from '../storage';

export interface ImageJobData {
  photoId: string;
}

/**
 * Original → web (2048px WebP) + thumb (480px WebP), metadata stripped.
 * Idempotent: only acts on photos still in 'processing'.
 */
export async function runImageJob(db: Db, store: Store, { photoId }: ImageJobData, log = console) {
  const [p] = await db.select().from(photos).where(eq(photos.id, photoId));
  if (!p || p.status !== 'processing') return 'skipped';
  const original = objectKey(p.workspaceId, p.eventId, 'original', p.objectKey);
  try {
    const buf = await store.get(original, p.originalBytes + 1);
    const out = await processImage(buf);
    await store.put(
      objectKey(p.workspaceId, p.eventId, 'web', p.objectKey, '.webp'),
      out.web,
      'image/webp',
    );
    await store.put(
      objectKey(p.workspaceId, p.eventId, 'thumb', p.objectKey, '.webp'),
      out.thumb,
      'image/webp',
    );
    await db
      .update(photos)
      .set({
        status: 'ready',
        width: out.width,
        height: out.height,
        takenAt: out.takenAt,
        webBytes: out.web.length,
        thumbBytes: out.thumb.length,
        colors: out.colors,
      })
      .where(eq(photos.id, photoId));
    return 'ready';
  } catch (e) {
    if (e instanceof RejectedFileError) {
      // Not a real image (or one we refuse): never keep or serve it.
      log.warn(`photo ${photoId} rejected: ${e.message}`);
      await store.deleteMany([original]);
      await db.update(photos).set({ status: 'failed' }).where(eq(photos.id, photoId));
      return 'rejected';
    }
    throw e; // transient: BullMQ retries with backoff
  }
}

export async function markPhotoFailed(db: Db, photoId: string) {
  await db.update(photos).set({ status: 'failed' }).where(eq(photos.id, photoId));
}
