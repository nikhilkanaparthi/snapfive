import { albums, eq, inArray, isNull, and, photos, zipExports, type Db } from '@snap5/db';
import archiver from 'archiver';
import { PassThrough } from 'node:stream';
import { objectKey, type Store } from '../storage';

export interface ZipJobData {
  exportId: string;
}

/**
 * Builds the ZIP for one export, split into parts of at most `partBytes`.
 * Only the photos snapshotted at request time (under the requester's RLS) are
 * included — never "whatever is in the event now". Photos are already
 * compressed, so entries are stored, not deflated.
 */
export async function runZipJob(db: Db, store: Store, { exportId }: ZipJobData, partBytes: number) {
  const [e] = await db.select().from(zipExports).where(eq(zipExports.id, exportId));
  if (!e || e.status !== 'queued') return 'skipped';
  await db.update(zipExports).set({ status: 'building' }).where(eq(zipExports.id, exportId));
  try {
    const rows = await db
      .select({
        id: photos.id,
        filename: photos.filename,
        objectKey: photos.objectKey,
        bytes: photos.originalBytes,
        webBytes: photos.webBytes,
        albumName: albums.name,
      })
      .from(photos)
      .innerJoin(albums, eq(albums.id, photos.albumId))
      .where(
        and(inArray(photos.id, e.photoIds), isNull(photos.deletedAt), eq(photos.status, 'ready')),
      );
    rows.sort((a, b) =>
      (a.albumName + (a.filename ?? '')).localeCompare(b.albumName + (b.filename ?? '')),
    );

    const used = new Set<string>();
    const entryName = (album: string, file: string) => {
      const safe = (s: string) =>
        // eslint-disable-next-line no-control-regex -- strip control chars from ZIP entry names
        s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'photo';
      const base = `${safe(album)}/${safe(file)}`;
      let name = base;
      for (let i = 2; used.has(name.toLowerCase()); i++)
        name = base.replace(/(\.[^.]*)?$/, ` (${i})$1`);
      used.add(name.toLowerCase());
      return name;
    };

    const parts: { key: string; bytes: number; count: number }[] = [];
    let i = 0;
    while (i < rows.length) {
      const key = objectKey(
        e.workspaceId,
        e.eventId,
        'zip',
        `${exportId}_part${parts.length + 1}`,
        '.zip',
      );
      const zip = archiver('zip', { store: true });
      const out = new PassThrough();
      zip.pipe(out);
      const upload = store.putStream(key, out, 'application/zip');
      let size = 0;
      let count = 0;
      while (i < rows.length && (count === 0 || size < partBytes)) {
        const r = rows[i]!;
        const web = e.quality === 'web';
        const src = objectKey(
          e.workspaceId,
          e.eventId,
          web ? 'web' : 'original',
          r.objectKey,
          web ? '.webp' : '',
        );
        const name = web
          ? (r.filename ?? 'photo').replace(/\.[^.]+$/, '') + '.webp'
          : (r.filename ?? 'photo.jpg');
        zip.append(await store.getStream(src), { name: entryName(r.albumName, name) });
        size += web ? (r.webBytes ?? 0) : r.bytes;
        count++;
        i++;
      }
      await zip.finalize();
      await upload;
      parts.push({ key, bytes: zip.pointer(), count });
    }
    await db
      .update(zipExports)
      .set({ status: 'ready', parts, totalBytes: parts.reduce((n, p) => n + p.bytes, 0) })
      .where(eq(zipExports.id, exportId));
    return 'ready';
  } catch (err) {
    await db
      .update(zipExports)
      .set({ status: 'failed', error: (err as Error).message.slice(0, 500) })
      .where(eq(zipExports.id, exportId));
    throw err;
  }
}
