import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  albums,
  and,
  auditLog,
  desc,
  eq,
  events,
  inArray,
  isNull,
  lt,
  ne,
  photos,
} from '@snap5/db';
import {
  isHexColor,
  UPLOAD_PART_BYTES,
  type CompleteUploadInput,
  type CreateUploadInput,
} from '@snap5/shared';
import { DbService } from '../db/db.module';
import { permissionsFor } from '../events/events.service';
import { PermissionService, UUID_RE } from '../permissions/permission.service';
import { QueueService, QUEUES } from '../queue/queue.service';
import { QuotaService } from '../quota/quota.service';
import { objectKey, StorageService } from '../storage/storage.service';

const MIN_PART = 5 * 1024 * 1024;

@Injectable()
export class PhotosService {
  private readonly log = new Logger('Photos');

  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    private readonly quota: QuotaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  // ------------------------------------------------------------------ upload

  /**
   * Start a direct-to-storage multipart upload. Checks, in order: may upload
   * to this event? album belongs to the event and is live? event is active
   * (not read-only grace/archived)? quota — all BEFORE any upload URL exists.
   */
  async createUpload(userId: string, eventId: string, input: CreateUploadInput) {
    const access = await this.permissions.assert(userId, eventId, 'photo.upload');
    const photo = await this.db.asUser(userId, async (tx) => {
      const [ctx] = await tx
        .select({ status: events.status, albumEvent: albums.eventId })
        .from(albums)
        .innerJoin(events, eq(events.id, albums.eventId))
        .where(
          and(eq(albums.id, input.albumId), isNull(albums.deletedAt), isNull(events.deletedAt)),
        );
      if (!ctx || ctx.albumEvent !== eventId) throw new NotFoundException('Album not found');
      if (ctx.status !== 'active') throw new ConflictException('This event is read-only');
      await this.quota.reserve(tx, access.workspaceId, input.size);
      const [p] = await tx
        .insert(photos)
        .values({
          workspaceId: access.workspaceId,
          eventId,
          albumId: input.albumId,
          originalBytes: input.size,
          mimeType: input.contentType,
          filename: input.filename,
          uploadedBy: userId,
          status: 'pending',
        })
        .returning({ id: photos.id, objectKey: photos.objectKey });
      return p!;
    });
    const key = objectKey(access.workspaceId, eventId, 'original', photo.objectKey);
    try {
      const uploadId = await this.storage.createMultipart(key, input.contentType);
      await this.db.asUser(userId, (tx) =>
        tx.update(photos).set({ uploadId }).where(eq(photos.id, photo.id)),
      );
      return {
        photoId: photo.id,
        uploadId,
        partSize: UPLOAD_PART_BYTES,
        partCount: Math.max(1, Math.ceil(input.size / UPLOAD_PART_BYTES)),
      };
    } catch (e) {
      await this.markFailed(userId, photo.id);
      throw e;
    }
  }

  /** Look up the caller's OWN pending upload; anything else is a 404. */
  private async pending(userId: string, photoId: string, uploadId: string) {
    if (!UUID_RE.test(photoId)) throw new NotFoundException();
    const [p] = await this.db.asUser(userId, (tx) =>
      tx
        .select({
          id: photos.id,
          workspaceId: photos.workspaceId,
          eventId: photos.eventId,
          objectKey: photos.objectKey,
          bytes: photos.originalBytes,
          uploadId: photos.uploadId,
        })
        .from(photos)
        .where(
          and(eq(photos.id, photoId), eq(photos.uploadedBy, userId), eq(photos.status, 'pending')),
        ),
    );
    if (!p || !p.uploadId || p.uploadId !== uploadId) throw new NotFoundException();
    return { ...p, key: objectKey(p.workspaceId, p.eventId, 'original', p.objectKey) };
  }

  async signPart(userId: string, photoId: string, uploadId: string, partNumber: number) {
    const p = await this.pending(userId, photoId, uploadId);
    const maxParts = Math.max(1, Math.ceil(p.bytes / MIN_PART));
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > maxParts)
      throw new BadRequestException('Invalid part');
    return { url: await this.storage.signPart(p.key, uploadId, partNumber) };
  }

  /**
   * Finish the upload, then verify the REAL stored size: a client that
   * declared 1 MB but uploaded 90 MB is rejected and the object removed, so
   * quota cannot be bypassed.
   */
  async completeUpload(userId: string, photoId: string, input: CompleteUploadInput) {
    const p = await this.pending(userId, photoId, input.uploadId);
    await this.storage.completeMultipart(p.key, input.uploadId, input.parts);
    const head = await this.storage.head(p.key);
    if (!head || head.size <= 0 || head.size > p.bytes) {
      await this.storage.deleteMany([p.key]);
      await this.markFailed(userId, photoId);
      throw new BadRequestException('Upload size did not match');
    }
    await this.db.asUser(userId, (tx) =>
      tx
        .update(photos)
        .set({ status: 'processing', uploadId: null, originalBytes: head.size })
        .where(eq(photos.id, photoId)),
    );
    await this.queue
      .add(
        QUEUES.imageProcess,
        'process',
        { photoId, workspaceId: p.workspaceId, eventId: p.eventId, objectKey: p.objectKey },
        { jobId: photoId },
      )
      .catch((e) => this.log.error(`enqueue failed for ${photoId}: ${(e as Error).message}`));
    return { photoId, status: 'processing' as const };
  }

  async abortUpload(userId: string, photoId: string, uploadId: string) {
    const p = await this.pending(userId, photoId, uploadId);
    await this.storage.abortMultipart(p.key, uploadId);
    await this.markFailed(userId, photoId);
  }

  private async markFailed(userId: string, photoId: string) {
    await this.db
      .asUser(userId, (tx) =>
        tx.update(photos).set({ status: 'failed', uploadId: null }).where(eq(photos.id, photoId)),
      )
      .catch(() => undefined);
  }

  // ------------------------------------------------------------------ browse

  /** Photos in an album the caller may see (RLS), newest first, cursor-paged. */
  async list(userId: string, albumId: string, cursor?: string) {
    if (!UUID_RE.test(albumId) || (cursor && Number.isNaN(Date.parse(cursor))))
      throw new NotFoundException();
    const [album] = await this.db.asUser(userId, (tx) =>
      tx
        .select({ eventId: albums.eventId })
        .from(albums)
        .where(and(eq(albums.id, albumId), isNull(albums.deletedAt))),
    );
    if (!album) throw new NotFoundException();
    await this.permissions.assert(userId, album.eventId, 'photo.view');
    const rows = await this.db.asUser(userId, (tx) =>
      tx
        .select({
          id: photos.id,
          filename: photos.filename,
          status: photos.status,
          bytes: photos.originalBytes,
          width: photos.width,
          height: photos.height,
          colors: photos.colors,
          takenAt: photos.takenAt,
          createdAt: photos.createdAt,
          objectKey: photos.objectKey,
          workspaceId: photos.workspaceId,
          eventId: photos.eventId,
        })
        .from(photos)
        .where(
          and(
            eq(photos.albumId, albumId),
            isNull(photos.deletedAt),
            ne(photos.status, 'failed'),
            ...(cursor ? [lt(photos.createdAt, new Date(cursor))] : []),
          ),
        )
        .orderBy(desc(photos.createdAt))
        .limit(100),
    );
    // URLs are minted only after the permission check above (5-15 min lifetime).
    const signed = await Promise.all(
      rows.map(async ({ objectKey: key, workspaceId: ws, eventId: ev, colors, ...r }) => {
        if (r.status !== 'ready') return { ...r, colors: null, thumbUrl: null, webUrl: null };
        const [thumbUrl, webUrl] = await Promise.all([
          this.storage.signGet(objectKey(ws, ev, 'thumb', key, '.webp')),
          this.storage.signGet(objectKey(ws, ev, 'web', key, '.webp')),
        ]);
        // Colours feed CSS on the page: pass on strict #rrggbb values only.
        return { ...r, colors: (colors ?? []).filter(isHexColor), thumbUrl, webUrl };
      }),
    );
    return {
      photos: signed,
      nextCursor: rows.length === 100 ? rows[99]!.createdAt.toISOString() : null,
    };
  }

  /**
   * Single-photo download. Owner, staff and hosts get the original; guests get
   * the web-size copy, and only if the owner allowed downloads for them.
   */
  async download(userId: string, photoId: string) {
    if (!UUID_RE.test(photoId)) throw new NotFoundException();
    const [p] = await this.db.asUser(userId, (tx) =>
      tx
        .select({
          eventId: photos.eventId,
          workspaceId: photos.workspaceId,
          objectKey: photos.objectKey,
          filename: photos.filename,
          status: photos.status,
        })
        .from(photos)
        .where(and(eq(photos.id, photoId), isNull(photos.deletedAt))),
    );
    if (!p || p.status !== 'ready') throw new NotFoundException();
    const perms = permissionsFor(await this.permissions.assert(userId, p.eventId, 'photo.view'));
    const base = (p.filename ?? 'photo').replace(/\.[^.]+$/, '');
    if (perms['photo.download_original']) {
      const url = await this.storage.signGet(
        objectKey(p.workspaceId, p.eventId, 'original', p.objectKey),
        {
          downloadName: p.filename ?? `${base}.jpg`,
        },
      );
      return { url, quality: 'original' as const };
    }
    if (perms['photo.download']) {
      const url = await this.storage.signGet(
        objectKey(p.workspaceId, p.eventId, 'web', p.objectKey, '.webp'),
        {
          downloadName: `${base}.webp`,
        },
      );
      return { url, quality: 'web' as const };
    }
    throw new ForbiddenException('Downloads are turned off for you on this event');
  }

  /** Owner-only soft delete (step-up at the route); the DB trigger also enforces it. */
  async remove(userId: string, eventId: string, ids: string[]) {
    const access = await this.permissions.assert(userId, eventId, 'content.delete');
    return this.db.asUser(userId, async (tx) => {
      const r = await tx
        .update(photos)
        .set({ deletedAt: new Date() })
        .where(and(eq(photos.eventId, eventId), inArray(photos.id, ids), isNull(photos.deletedAt)))
        .returning({ id: photos.id });
      if (r.length) {
        await tx.insert(auditLog).values({
          workspaceId: access.workspaceId,
          actorUserId: userId,
          action: 'photo.delete',
          entityType: 'photo',
          meta: { eventId, ids: r.map((x) => x.id) },
        });
      }
      return { deleted: r.length };
    });
  }
}
