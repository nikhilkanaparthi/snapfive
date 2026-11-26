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
  asc,
  eq,
  events,
  inArray,
  isNull,
  ne,
  sql,
  themeMedia,
  themes,
} from '@snap5/db';
import {
  DECOR_LIMITS,
  DEFAULT_PRESET,
  PRESET_STYLES,
  UPLOAD_PART_BYTES,
  type CompleteUploadInput,
  type CreateDecorUploadInput,
  type UpdateThemeInput,
} from '@snap5/shared';
import { randomUUID } from 'node:crypto';
import { DbService, type AppTx } from '../db/db.module';
import { PermissionService, UUID_RE, type EventAccess } from '../permissions/permission.service';
import { QueueService, QUEUES } from '../queue/queue.service';
import { QuotaService } from '../quota/quota.service';
import { objectKey, StorageService } from '../storage/storage.service';
import { permissionsFor } from '../events/events.service';

const MIN_PART = 5 * 1024 * 1024;

@Injectable()
export class DecorService {
  private readonly log = new Logger('Decor');

  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    private readonly quota: QuotaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  private async manage(userId: string, eventId: string): Promise<EventAccess> {
    const access = await this.permissions.assert(userId, eventId, 'event.view');
    if (!permissionsFor(access)['decor.manage']) throw new ForbiddenException();
    return access;
  }

  /** Album must belong to the event and be visible to the caller (RLS). */
  private async checkAlbum(tx: AppTx, eventId: string, albumId: string | null | undefined) {
    if (!albumId) return null;
    if (!UUID_RE.test(albumId)) throw new NotFoundException();
    const [a] = await tx
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.id, albumId), eq(albums.eventId, eventId), isNull(albums.deletedAt)));
    if (!a) throw new NotFoundException('Album not found');
    return a.id;
  }

  private async findTheme(tx: AppTx, eventId: string, albumId: string | null) {
    const [t] = await tx
      .select()
      .from(themes)
      .where(
        and(
          eq(themes.eventId, eventId),
          albumId ? eq(themes.albumId, albumId) : isNull(themes.albumId),
          isNull(themes.deletedAt),
        ),
      );
    return t ?? null;
  }

  private async ensureTheme(
    tx: AppTx,
    access: EventAccess,
    eventId: string,
    albumId: string | null,
  ) {
    const existing = await this.findTheme(tx, eventId, albumId);
    if (existing) return existing;
    const [ev] = await tx.select({ type: events.type }).from(events).where(eq(events.id, eventId));
    const preset = DEFAULT_PRESET[ev!.type];
    const style = PRESET_STYLES[preset];
    const id = randomUUID();
    await tx.insert(themes).values({
      id,
      workspaceId: access.workspaceId,
      eventId,
      albumId,
      preset,
      accent: style.accent,
      font: style.font,
      overlayMode: style.overlayMode,
      overlayStrength: style.overlayStrength,
    });
    return (await this.findTheme(tx, eventId, albumId))!;
  }

  /**
   * Theme + ready décor for the event (or an album override, falling back to
   * the event theme). Media URLs are short-lived and minted after RLS checks.
   */
  async get(userId: string, eventId: string, albumId: string | null) {
    const access = await this.permissions.assert(userId, eventId, 'event.view');
    const canManage = permissionsFor(access)['decor.manage'];
    return this.db.asUser(userId, async (tx) => {
      const aId = await this.checkAlbum(tx, eventId, albumId);
      let theme = aId ? await this.findTheme(tx, eventId, aId) : null;
      const inherited = Boolean(aId && !theme);
      if (!theme) theme = await this.findTheme(tx, eventId, null);
      const media = theme
        ? await tx
            .select()
            .from(themeMedia)
            .where(
              and(
                eq(themeMedia.themeId, theme.id),
                isNull(themeMedia.deletedAt),
                canManage ? ne(themeMedia.status, 'failed') : eq(themeMedia.status, 'ready'),
              ),
            )
            .orderBy(asc(themeMedia.sortOrder), asc(themeMedia.createdAt))
        : [];
      const k = (key: string, ext: string) =>
        objectKey(access.workspaceId, eventId, 'decor', key, ext);
      const items = await Promise.all(
        media.map(async (m) => {
          const ready = m.status === 'ready';
          return {
            id: m.id,
            kind: m.kind,
            status: m.status,
            filename: canManage ? m.filename : null,
            width: m.width,
            height: m.height,
            durationSec: m.durationSec,
            sortOrder: m.sortOrder,
            url:
              ready && m.kind === 'image'
                ? await this.storage.signGet(k(m.objectKey, '.webp'))
                : null,
            hdUrl:
              ready && m.kind === 'video'
                ? await this.storage.signGet(k(m.objectKey, '_1080.mp4'))
                : null,
            sdUrl:
              ready && m.kind === 'video'
                ? await this.storage.signGet(k(m.objectKey, '_720.mp4'))
                : null,
            posterUrl:
              ready && m.posterKey ? await this.storage.signGet(k(m.posterKey, '.webp')) : null,
            audioUrl:
              ready && m.kind === 'audio'
                ? await this.storage.signGet(k(m.objectKey, '.m4a'))
                : null,
          };
        }),
      );
      const decorBytes = canManage
        ? Number(
            (
              await DbService.rows<{ b: string }>(
                tx,
                sql`select app.event_decor_bytes(${eventId}::uuid) as b`,
              )
            )[0]?.b ?? 0,
          )
        : null;
      return {
        theme: theme && {
          id: theme.id,
          albumId: theme.albumId,
          preset: theme.preset,
          accent: theme.accent,
          font: theme.font,
          overlayMode: theme.overlayMode,
          overlayStrength: theme.overlayStrength,
          transition: theme.transition,
          intervalSec: theme.intervalSec,
          placement: theme.placement,
          shuffle: theme.shuffle,
          musicEnabled: theme.musicEnabled,
          musicMediaId: theme.musicMediaId,
        },
        inherited,
        items: items.filter((i) => i.kind !== 'audio'),
        music: items.find((i) => i.kind === 'audio' && i.id === theme?.musicMediaId) ?? null,
        canManage,
        usage: canManage ? { bytes: decorBytes!, freeBytes: DECOR_LIMITS.freeBytesPerEvent } : null,
      };
    });
  }

  async update(userId: string, eventId: string, input: UpdateThemeInput) {
    const access = await this.manage(userId, eventId);
    await this.db.asUser(userId, async (tx) => {
      const aId = await this.checkAlbum(tx, eventId, input.albumId);
      const theme = await this.ensureTheme(tx, access, eventId, aId);
      const { albumId: _a, preset, ...rest } = input;
      // Picking a preset applies its style; explicit fields in the same call win.
      const style = preset ? PRESET_STYLES[preset] : null;
      await tx
        .update(themes)
        .set({
          ...(style
            ? {
                preset,
                accent: style.accent,
                font: style.font,
                overlayMode: style.overlayMode,
                overlayStrength: style.overlayStrength,
              }
            : {}),
          ...rest,
          updatedAt: new Date(),
        })
        .where(eq(themes.id, theme.id));
    });
    return this.get(userId, eventId, input.albumId ?? null);
  }

  /** Remove an album override (the album falls back to the event theme). */
  async removeAlbumTheme(userId: string, eventId: string, albumId: string) {
    await this.manage(userId, eventId);
    await this.db.asUser(userId, async (tx) => {
      const aId = await this.checkAlbum(tx, eventId, albumId);
      await tx
        .update(themes)
        .set({ deletedAt: new Date() })
        .where(
          and(eq(themes.eventId, eventId), eq(themes.albumId, aId!), isNull(themes.deletedAt)),
        );
    });
  }

  // ------------------------------------------------------------ décor uploads

  async createUpload(userId: string, eventId: string, input: CreateDecorUploadInput) {
    const access = await this.manage(userId, eventId);
    const media = await this.db.asUser(userId, async (tx) => {
      const [ev] = await tx
        .select({ status: events.status })
        .from(events)
        .where(eq(events.id, eventId));
      if (ev?.status !== 'active') throw new ConflictException('This event is read-only');
      const aId = await this.checkAlbum(tx, eventId, input.albumId);
      const theme = await this.ensureTheme(tx, access, eventId, aId);
      if (input.kind !== 'audio') {
        const [{ n }] = (await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(themeMedia)
          .where(
            and(
              eq(themeMedia.themeId, theme.id),
              inArray(themeMedia.kind, ['image', 'video']),
              isNull(themeMedia.deletedAt),
              ne(themeMedia.status, 'failed'),
            ),
          )) as [{ n: number }];
        if (n >= DECOR_LIMITS.maxItems)
          throw new BadRequestException(`Up to ${DECOR_LIMITS.maxItems} décor items per theme`);
      }
      // Only the part above the free per-event allowance counts toward quota.
      const [{ b }] = await DbService.rows<{ b: string }>(
        tx,
        sql`select app.event_decor_bytes(${eventId}::uuid) as b`,
      );
      const before = Number(b);
      const free = DECOR_LIMITS.freeBytesPerEvent;
      const extra = Math.max(0, before + input.size - free) - Math.max(0, before - free);
      if (extra > 0) await this.quota.reserve(tx, access.workspaceId, extra);
      const id = randomUUID();
      await tx.insert(themeMedia).values({
        id,
        workspaceId: access.workspaceId,
        eventId,
        themeId: theme.id,
        kind: input.kind,
        filename: input.filename.split(/[\\/]/).pop()!.slice(0, 200),
        mimeType: input.contentType,
        bytes: input.size,
        sortOrder: Date.now() % 2_000_000_000,
        uploadedBy: userId,
      });
      const [row] = await tx
        .select({ objectKey: themeMedia.objectKey })
        .from(themeMedia)
        .where(eq(themeMedia.id, id));
      return { id, objectKey: row!.objectKey };
    });
    const key = objectKey(access.workspaceId, eventId, 'decor', media.objectKey);
    try {
      const uploadId = await this.storage.createMultipart(key, input.contentType);
      await this.db.asUser(userId, (tx) =>
        tx.update(themeMedia).set({ uploadId }).where(eq(themeMedia.id, media.id)),
      );
      return { mediaId: media.id, uploadId, partSize: UPLOAD_PART_BYTES };
    } catch (e) {
      await this.db.asUser(userId, (tx) =>
        tx.update(themeMedia).set({ status: 'failed' }).where(eq(themeMedia.id, media.id)),
      );
      throw e;
    }
  }

  private async pending(userId: string, mediaId: string, uploadId: string) {
    if (!UUID_RE.test(mediaId)) throw new NotFoundException();
    const [m] = await this.db.asUser(userId, (tx) =>
      tx
        .select()
        .from(themeMedia)
        .where(
          and(
            eq(themeMedia.id, mediaId),
            eq(themeMedia.uploadedBy, userId),
            eq(themeMedia.status, 'pending'),
          ),
        ),
    );
    if (!m || !m.uploadId || m.uploadId !== uploadId) throw new NotFoundException();
    return { ...m, key: objectKey(m.workspaceId, m.eventId, 'decor', m.objectKey) };
  }

  async signPart(userId: string, mediaId: string, uploadId: string, partNumber: number) {
    const m = await this.pending(userId, mediaId, uploadId);
    const max = Math.max(1, Math.ceil(m.bytes / MIN_PART));
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > max)
      throw new BadRequestException('Invalid part');
    return { url: await this.storage.signPart(m.key, uploadId, partNumber) };
  }

  async complete(userId: string, mediaId: string, input: CompleteUploadInput) {
    const m = await this.pending(userId, mediaId, input.uploadId);
    await this.storage.completeMultipart(m.key, input.uploadId, input.parts);
    const head = await this.storage.head(m.key);
    if (!head || head.size <= 0 || head.size > m.bytes) {
      await this.storage.deleteMany([m.key]);
      await this.db.asUser(userId, (tx) =>
        tx
          .update(themeMedia)
          .set({ status: 'failed', uploadId: null })
          .where(eq(themeMedia.id, mediaId)),
      );
      throw new BadRequestException('Upload size did not match');
    }
    await this.db.asUser(userId, async (tx) => {
      await tx
        .update(themeMedia)
        .set({ status: 'processing', uploadId: null, bytes: head.size })
        .where(eq(themeMedia.id, mediaId));
      if (m.kind === 'audio') {
        // One music track per theme: the new one replaces any previous track.
        await tx
          .update(themeMedia)
          .set({ deletedAt: new Date() })
          .where(
            and(
              eq(themeMedia.themeId, m.themeId),
              eq(themeMedia.kind, 'audio'),
              ne(themeMedia.id, mediaId),
              isNull(themeMedia.deletedAt),
            ),
          );
        await tx
          .update(themes)
          .set({ musicMediaId: mediaId, updatedAt: new Date() })
          .where(eq(themes.id, m.themeId));
      }
    });
    await this.queue
      .add(QUEUES.decorProcess, 'process', { mediaId }, { jobId: `decor-${mediaId}` })
      .catch((e) => this.log.error(`enqueue failed for ${mediaId}: ${(e as Error).message}`));
    return { mediaId, status: 'processing' as const };
  }

  async abort(userId: string, mediaId: string, uploadId: string) {
    const m = await this.pending(userId, mediaId, uploadId);
    await this.storage.abortMultipart(m.key, uploadId);
    await this.db.asUser(userId, (tx) =>
      tx
        .update(themeMedia)
        .set({ status: 'failed', uploadId: null })
        .where(eq(themeMedia.id, mediaId)),
    );
  }

  private async mediaEvent(userId: string, mediaId: string) {
    if (!UUID_RE.test(mediaId)) throw new NotFoundException();
    const [m] = await this.db.asUser(userId, (tx) =>
      tx
        .select({ eventId: themeMedia.eventId, themeId: themeMedia.themeId })
        .from(themeMedia)
        .where(and(eq(themeMedia.id, mediaId), isNull(themeMedia.deletedAt))),
    );
    if (!m) throw new NotFoundException();
    await this.manage(userId, m.eventId);
    return m;
  }

  /** Reorder: the client sends the full ordered list of item ids for a theme. */
  async reorder(userId: string, mediaId: string, orderedIds: string[]) {
    const m = await this.mediaEvent(userId, mediaId);
    await this.db.asUser(userId, async (tx) => {
      for (const [i, id] of orderedIds.entries()) {
        await tx
          .update(themeMedia)
          .set({ sortOrder: i })
          .where(and(eq(themeMedia.id, id), eq(themeMedia.themeId, m.themeId)));
      }
    });
  }

  async remove(userId: string, mediaId: string) {
    const m = await this.mediaEvent(userId, mediaId);
    await this.db.asUser(userId, async (tx) => {
      await tx.update(themeMedia).set({ deletedAt: new Date() }).where(eq(themeMedia.id, mediaId));
      await tx
        .update(themes)
        .set({ musicMediaId: null, musicEnabled: false })
        .where(and(eq(themes.id, m.themeId), eq(themes.musicMediaId, mediaId)));
    });
  }
}
