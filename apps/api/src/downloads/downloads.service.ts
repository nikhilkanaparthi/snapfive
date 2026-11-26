import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { albums, and, desc, eq, gt, inArray, isNull, ne, photos, sql, zipExports } from '@snap5/db';
import { ZIP_TTL_HOURS } from '@snap5/shared';
import { DbService } from '../db/db.module';
import { permissionsFor } from '../events/events.service';
import { PermissionService, UUID_RE } from '../permissions/permission.service';
import { QueueService, QUEUES } from '../queue/queue.service';
import { StorageService } from '../storage/storage.service';

/**
 * Album/event downloads as background ZIP jobs. The photo list is snapshotted
 * under the requester's RLS at request time (the worker role can read
 * everything, so it must only ever zip what the requester could see), and the
 * resulting links are only ever handed to the requester.
 */
@Injectable()
export class DownloadsService {
  private readonly log = new Logger('Downloads');

  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  /** Whether this request needs a step-up (originals of a whole album/event). */
  async quality(userId: string, eventId: string) {
    const perms = permissionsFor(await this.permissions.assert(userId, eventId, 'photo.view'));
    if (perms['photo.download_original']) return 'original' as const;
    if (perms['photo.download']) return 'web' as const;
    throw new ForbiddenException('Downloads are turned off for you on this event');
  }

  async create(
    userId: string,
    eventId: string,
    albumId: string | undefined,
    quality: 'original' | 'web',
  ) {
    const access = await this.permissions.assert(userId, eventId, 'photo.view');
    const exp = await this.db.asUser(userId, async (tx) => {
      const [{ n }] = (await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(zipExports)
        .where(
          and(eq(zipExports.eventId, eventId), inArray(zipExports.status, ['queued', 'building'])),
        )) as [{ n: number }];
      if (n >= 3) throw new HttpException('You already have downloads being prepared', 429);
      if (albumId) {
        if (!UUID_RE.test(albumId)) throw new NotFoundException();
        const [a] = await tx
          .select({ id: albums.id })
          .from(albums)
          .where(
            and(eq(albums.id, albumId), eq(albums.eventId, eventId), isNull(albums.deletedAt)),
          );
        if (!a) throw new NotFoundException();
      }
      // RLS limits this to photos the requester can see.
      const ids = await tx
        .select({ id: photos.id })
        .from(photos)
        .where(
          and(
            eq(photos.eventId, eventId),
            isNull(photos.deletedAt),
            eq(photos.status, 'ready'),
            ...(albumId ? [eq(photos.albumId, albumId)] : []),
          ),
        );
      if (!ids.length) throw new BadRequestException('There are no photos to download yet');
      const [row] = await tx
        .insert(zipExports)
        .values({
          workspaceId: access.workspaceId,
          eventId,
          albumId: albumId ?? null,
          requestedBy: userId,
          quality,
          photoIds: ids.map((r) => r.id),
          expiresAt: new Date(Date.now() + ZIP_TTL_HOURS * 3_600_000),
        })
        .returning({ id: zipExports.id });
      return { id: row!.id, count: ids.length };
    });
    await this.queue
      .add(QUEUES.zipBuild, 'zip', { exportId: exp.id }, { jobId: `zip-${exp.id}` })
      .catch((e) => this.log.error((e as Error).message));
    return { id: exp.id, photoCount: exp.count, quality, status: 'queued' as const };
  }

  /** Status + freshly signed part URLs — only ever for the requester. */
  async get(userId: string, exportId: string) {
    if (!UUID_RE.test(exportId)) throw new NotFoundException();
    const [e] = await this.db.asUser(userId, (tx) =>
      tx.select().from(zipExports).where(eq(zipExports.id, exportId)),
    );
    if (!e) throw new NotFoundException(); // RLS: requester only
    const expired = e.expiresAt.getTime() < Date.now() || e.status === 'expired';
    // Re-check access: a revoked member must not keep downloading.
    await this.permissions.assert(userId, e.eventId, 'photo.view');
    const parts =
      e.status === 'ready' && !expired
        ? await Promise.all(
            (e.parts ?? []).map(async (p, i) => ({
              bytes: p.bytes,
              count: p.count,
              url: await this.storage.signGet(p.key, {
                downloadName: `snap5-photos-part-${i + 1}.zip`,
              }),
            })),
          )
        : [];
    return {
      id: e.id,
      status: expired ? 'expired' : e.status,
      quality: e.quality,
      photoCount: e.photoIds.length,
      albumId: e.albumId,
      totalBytes: e.totalBytes,
      expiresAt: e.expiresAt,
      parts,
    };
  }

  async listMine(userId: string, eventId: string) {
    await this.permissions.assert(userId, eventId, 'photo.view');
    return this.db.asUser(userId, (tx) =>
      tx
        .select({
          id: zipExports.id,
          status: zipExports.status,
          quality: zipExports.quality,
          albumId: zipExports.albumId,
          createdAt: zipExports.createdAt,
          expiresAt: zipExports.expiresAt,
        })
        .from(zipExports)
        .where(
          and(
            eq(zipExports.eventId, eventId),
            ne(zipExports.status, 'expired'),
            gt(zipExports.expiresAt, sql`now()`),
          ),
        )
        .orderBy(desc(zipExports.createdAt))
        .limit(10),
    );
  }
}
