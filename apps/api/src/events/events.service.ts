import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  albums,
  and,
  asc,
  auditLog,
  clients,
  count,
  eq,
  events,
  inArray,
  isNotNull,
  isNull,
  photos,
  sql,
  workspaces,
} from '@snap5/db';
import {
  ACTIONS,
  can,
  EVENT_TYPE_CONFIG,
  TRASH_RETENTION_DAYS,
  type Action,
  type CreateEventInput,
  type UpdateEventInput,
} from '@snap5/shared';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.module';
import { PermissionService, UUID_RE, type EventAccess } from '../permissions/permission.service';
import { QueueService, QUEUES } from '../queue/queue.service';
import { QuotaService } from '../quota/quota.service';

const TEAM = new Set(['owner', 'studio_staff']);

/** Items deleted more recently than this are still in Trash (restorable). */
const TRASH_WINDOW = sql`now() - make_interval(days => ${TRASH_RETENTION_DAYS})`;

function quotaError(message: string, q: { usedBytes: number; limitBytes: number }) {
  return new HttpException(
    { statusCode: 413, code: 'quota_exceeded', message, ...q },
    HttpStatus.PAYLOAD_TOO_LARGE,
  );
}

export function permissionsFor(access: EventAccess): Record<Action, boolean> {
  const ctx = {
    role: access.role,
    workspaceType: access.workspaceType,
    hostCanUpload: access.hostCanUpload,
    viewerCanDownload: access.canDownload,
  };
  return Object.fromEntries(ACTIONS.map((a) => [a, can(ctx, a)])) as Record<Action, boolean>;
}

@Injectable()
export class EventsService {
  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    private readonly quota: QuotaService,
    private readonly queue: QueueService,
  ) {}

  async create(userId: string, workspaceId: string, input: CreateEventInput) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner', 'studio_staff']);
    return this.db.asUser(userId, async (tx) => {
      const [ws] = await tx
        .select({ type: workspaces.type })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      if (input.clientId && ws?.type !== 'studio')
        throw new BadRequestException('Clients are available for studios only');
      if (input.clientId) {
        const [c] = await tx
          .select({ id: clients.id })
          .from(clients)
          .where(
            and(
              eq(clients.id, input.clientId),
              eq(clients.workspaceId, workspaceId),
              isNull(clients.deletedAt),
            ),
          );
        if (!c) throw new BadRequestException('Unknown client');
      }
      const [ev] = await tx
        .insert(events)
        .values({
          workspaceId,
          clientId: input.clientId ?? null,
          type: input.type,
          title: input.title,
          eventDate: input.eventDate ?? null,
          createdBy: userId,
        })
        .returning({ id: events.id, type: events.type, title: events.title });
      const names = input.useAlbumTemplates
        ? EVENT_TYPE_CONFIG[input.type].albumTemplates
        : ['All photos'];
      await tx
        .insert(albums)
        .values(names.map((name, i) => ({ eventId: ev!.id, workspaceId, name, sortOrder: i })));
      await tx.insert(auditLog).values({
        workspaceId,
        actorUserId: userId,
        action: 'event.create',
        entityType: 'event',
        entityId: ev!.id,
        meta: { type: input.type },
      });
      return ev!;
    });
  }

  /** Team view of all live events in a workspace, with counts and storage. */
  async list(userId: string, workspaceId: string) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner', 'studio_staff']);
    return this.db.asUser(userId, async (tx) => {
      const rows = await tx
        .select({
          id: events.id,
          type: events.type,
          title: events.title,
          eventDate: events.eventDate,
          status: events.status,
          createdAt: events.createdAt,
          clientId: events.clientId,
          clientName: clients.name,
          photoCount: sql<number>`(select count(*)::int from photos p where p.event_id = "events"."id" and p.deleted_at is null and p.status <> 'failed')`,
          albumCount: sql<number>`(select count(*)::int from albums a where a.event_id = "events"."id" and a.deleted_at is null)`,
        })
        .from(events)
        .leftJoin(clients, eq(clients.id, events.clientId))
        .where(and(eq(events.workspaceId, workspaceId), isNull(events.deletedAt)))
        .orderBy(sql`${events.createdAt} desc`);
      return { events: rows, quota: await this.quota.info(tx, workspaceId) };
    });
  }

  async get(userId: string, eventId: string) {
    const access = await this.permissions.assert(userId, eventId, 'event.view');
    return this.db.asUser(userId, async (tx) => {
      const [ev] = await tx
        .select({
          id: events.id,
          type: events.type,
          title: events.title,
          eventDate: events.eventDate,
          status: events.status,
          hostCanUpload: events.hostCanUpload,
          clientId: events.clientId,
          workspaceId: events.workspaceId,
          workspaceName: workspaces.name,
          workspaceType: workspaces.type,
        })
        .from(events)
        .innerJoin(workspaces, eq(workspaces.id, events.workspaceId))
        .where(eq(events.id, eventId));
      if (!ev) throw new NotFoundException();
      // RLS already limits albums to the ones this person may see.
      const albumRows = await tx
        .select({
          id: albums.id,
          name: albums.name,
          sortOrder: albums.sortOrder,
          photoCount: sql<number>`(select count(*)::int from photos p where p.album_id = "albums"."id" and p.deleted_at is null and p.status <> 'failed')`,
        })
        .from(albums)
        .where(and(eq(albums.eventId, eventId), isNull(albums.deletedAt)))
        .orderBy(asc(albums.sortOrder), asc(albums.createdAt));
      const isTeam = TEAM.has(access.role);
      return {
        ...ev,
        // Guests don't need the client id or workspace internals.
        clientId: isTeam ? ev.clientId : null,
        role: access.role,
        permissions: permissionsFor(access),
        albums: albumRows,
        quota: isTeam ? await this.quota.info(tx, ev.workspaceId) : null,
      };
    });
  }

  private async assertTeam(userId: string, eventId: string) {
    const access = await this.permissions.assert(userId, eventId, 'event.view');
    if (!TEAM.has(access.role)) throw new ForbiddenException();
    return access;
  }

  async update(userId: string, eventId: string, input: UpdateEventInput) {
    const access = await this.assertTeam(userId, eventId);
    if (
      input.clientId !== undefined &&
      input.clientId !== null &&
      access.workspaceType !== 'studio'
    )
      throw new BadRequestException('Clients are available for studios only');
    const [ev] = await this.db.asUser(userId, (tx) =>
      tx
        .update(events)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.eventDate !== undefined ? { eventDate: input.eventDate } : {}),
          ...(input.hostCanUpload !== undefined ? { hostCanUpload: input.hostCanUpload } : {}),
          ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
        })
        .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
        .returning({
          id: events.id,
          title: events.title,
          eventDate: events.eventDate,
          hostCanUpload: events.hostCanUpload,
        }),
    );
    if (!ev) throw new NotFoundException();
    return ev;
  }

  /** Owner only, step-up enforced at the route. Goes to the 30-day trash. */
  async remove(userId: string, eventId: string) {
    const access = await this.permissions.assert(userId, eventId, 'content.delete');
    await this.db.asUser(userId, async (tx) => {
      await tx
        .update(events)
        .set({ deletedAt: new Date() })
        .where(and(eq(events.id, eventId), isNull(events.deletedAt)));
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: 'event.delete',
        entityType: 'event',
        entityId: eventId,
      });
    });
  }

  /** Albums: team creates/renames; owner deletes (step-up at route). */
  async createAlbum(userId: string, eventId: string, name: string) {
    const access = await this.assertTeam(userId, eventId);
    return this.db.asUser(userId, async (tx) => {
      const [{ n }] = (await tx
        .select({ n: count() })
        .from(albums)
        .where(and(eq(albums.eventId, eventId), isNull(albums.deletedAt)))) as [{ n: number }];
      if (n >= 50) throw new BadRequestException('An event can have at most 50 albums');
      // No RETURNING: the album SELECT policy re-reads the albums table, which
      // cannot see a row inserted by the same statement. Generate the id here.
      const id = randomUUID();
      await tx
        .insert(albums)
        .values({ id, eventId, workspaceId: access.workspaceId, name, sortOrder: n });
      return { id, name, sortOrder: n };
    });
  }

  private async albumAccess(userId: string, albumId: string) {
    if (!UUID_RE.test(albumId)) throw new NotFoundException();
    const [a] = await this.db.asUser(userId, (tx) =>
      tx
        .select({ eventId: albums.eventId })
        .from(albums)
        .where(and(eq(albums.id, albumId), isNull(albums.deletedAt))),
    );
    if (!a) throw new NotFoundException();
    return a.eventId;
  }

  async updateAlbum(userId: string, albumId: string, input: { name?: string; sortOrder?: number }) {
    const eventId = await this.albumAccess(userId, albumId);
    await this.assertTeam(userId, eventId);
    const [a] = await this.db.asUser(userId, (tx) =>
      tx
        .update(albums)
        .set(input)
        .where(eq(albums.id, albumId))
        .returning({ id: albums.id, name: albums.name, sortOrder: albums.sortOrder }),
    );
    return a!;
  }

  async removeAlbum(userId: string, albumId: string) {
    const eventId = await this.albumAccess(userId, albumId);
    const access = await this.permissions.assert(userId, eventId, 'content.delete');
    await this.db.asUser(userId, async (tx) => {
      await tx.update(albums).set({ deletedAt: new Date() }).where(eq(albums.id, albumId));
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: 'album.delete',
        entityType: 'album',
        entityId: albumId,
      });
    });
  }

  /** Workspace trash (owner only): items deleted in the last 30 days. */
  async trash(userId: string, workspaceId: string) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    return this.db.asUser(userId, async (tx) => {
      const since = TRASH_WINDOW;
      const ev = await tx
        .select({
          id: events.id,
          title: events.title,
          type: events.type,
          deletedAt: events.deletedAt,
        })
        .from(events)
        .where(
          and(
            eq(events.workspaceId, workspaceId),
            isNotNull(events.deletedAt),
            sql`${events.deletedAt} > ${since}`,
          ),
        );
      const al = await tx
        .select({
          id: albums.id,
          name: albums.name,
          eventTitle: events.title,
          deletedAt: albums.deletedAt,
        })
        .from(albums)
        .innerJoin(events, eq(events.id, albums.eventId))
        .where(
          and(
            eq(albums.workspaceId, workspaceId),
            isNotNull(albums.deletedAt),
            sql`${albums.deletedAt} > ${since}`,
          ),
        );
      const ph = await tx
        .select({
          id: photos.id,
          filename: photos.filename,
          eventTitle: events.title,
          albumName: albums.name,
          deletedAt: photos.deletedAt,
        })
        .from(photos)
        .innerJoin(albums, eq(albums.id, photos.albumId))
        .innerJoin(events, eq(events.id, photos.eventId))
        .where(
          and(
            eq(photos.workspaceId, workspaceId),
            isNotNull(photos.deletedAt),
            sql`${photos.deletedAt} > ${since}`,
          ),
        )
        .orderBy(sql`${photos.deletedAt} desc`)
        .limit(500);
      return { events: ev, albums: al, photos: ph };
    });
  }

  /** Restore from trash (owner). The DB trigger independently enforces owner-only. */
  async restore(
    userId: string,
    workspaceId: string,
    kind: 'event' | 'album' | 'photo',
    ids: string[],
  ) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    if (!ids.every((i) => UUID_RE.test(i))) throw new NotFoundException();
    return this.db.asUser(userId, async (tx) => {
      const table = kind === 'event' ? events : kind === 'album' ? albums : photos;
      // Trashed items don't count toward storage, so bringing them back must
      // fit the plan. The per-workspace lock serialises this with uploads.
      await this.quota.lock(tx, workspaceId);
      const before = await this.quota.info(tx, workspaceId);
      const restored = await tx
        .update(table)
        .set({ deletedAt: null })
        .where(
          and(
            eq(table.workspaceId, workspaceId),
            isNotNull(table.deletedAt),
            // Items past the window (or marked "delete forever") are gone for good.
            sql`${table.deletedAt} > ${TRASH_WINDOW}`,
            inArray(table.id, ids),
          ),
        )
        .returning({ id: table.id });
      const after = await this.quota.info(tx, workspaceId);
      if (after.usedBytes > before.usedBytes && after.usedBytes > after.limitBytes)
        // Throwing rolls the whole transaction back: nothing is restored.
        throw quotaError(
          'Not enough storage to restore this. Free up space or upgrade your plan.',
          after,
        );
      if (restored.length) {
        await tx.insert(auditLog).values({
          workspaceId,
          actorUserId: userId,
          action: `${kind}.restore`,
          entityType: kind,
          meta: { ids: restored.map((r) => r.id) },
        });
      }
      return { restored: restored.length };
    });
  }

  /**
   * "Delete forever" (owner, step-up at the route). Backdates deleted_at past
   * the trash window, which (a) removes the items from Trash and makes them
   * unrestorable at once and (b) hands them to the worker's purge, which deletes
   * the storage objects first and then the rows. If the on-demand job never
   * runs, the daily lifecycle purge picks the same items up.
   * The soft-delete trigger independently allows only the owner to do this.
   */
  async purge(
    userId: string,
    workspaceId: string,
    target: { kind: 'event' | 'album' | 'photo'; ids: string[] } | 'all',
  ) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    if (target !== 'all' && !target.ids.every((i) => UUID_RE.test(i)))
      throw new NotFoundException();
    const kinds = target === 'all' ? (['event', 'album', 'photo'] as const) : [target.kind];
    const counts = await this.db.asUser(userId, async (tx) => {
      const out = { events: 0, albums: 0, photos: 0 };
      for (const kind of kinds) {
        const table = kind === 'event' ? events : kind === 'album' ? albums : photos;
        const rows = await tx
          .update(table)
          .set({ deletedAt: sql`now() - make_interval(days => ${TRASH_RETENTION_DAYS + 1})` })
          .where(
            and(
              eq(table.workspaceId, workspaceId),
              isNotNull(table.deletedAt),
              sql`${table.deletedAt} > ${TRASH_WINDOW}`,
              ...(target === 'all' ? [] : [inArray(table.id, target.ids)]),
            ),
          )
          .returning({ id: table.id });
        if (!rows.length) continue;
        out[`${kind}s`] = rows.length;
        await tx.insert(auditLog).values({
          workspaceId,
          actorUserId: userId,
          action: `${kind}.purge`,
          entityType: kind,
          meta: { ids: rows.map((r) => r.id), emptyTrash: target === 'all' },
        });
      }
      return out;
    });
    if (counts.events + counts.albums + counts.photos > 0)
      await this.queue.add(QUEUES.trashPurge, 'purge', { workspaceId });
    return counts;
  }
}
