import {
  and,
  eq,
  events,
  inArray,
  isNotNull,
  lifecycleNotices,
  lt,
  photos,
  sql,
  subscriptions,
  themeMedia,
  themes,
  albums,
  zipExports,
  rowsOf,
  type Db,
} from '@snap5/db';
import {
  APP_NAME,
  ARCHIVE_DAYS,
  EXPIRY_REMINDER_DAYS,
  GRACE_DAYS,
  TRASH_RETENTION_DAYS,
  TRIAL_DAYS,
} from '@snap5/shared';
import type { NotifyJob } from '../notify';
import { objectKey, type Store } from '../storage';

const DAY = 86_400_000;
type Status = 'active' | 'grace' | 'archived' | 'deleted';
const ORDER: Status[] = ['active', 'grace', 'archived', 'deleted'];

/** Where an event should be on the lifecycle, given when its coverage ends. */
export function statusFor(endsAt: Date, now: Date): Status {
  const t = now.getTime() - endsAt.getTime();
  if (t < 0) return 'active';
  if (t < GRACE_DAYS * DAY) return 'grace';
  if (t < (GRACE_DAYS + ARCHIVE_DAYS) * DAY) return 'archived';
  return 'deleted';
}

export interface LifecycleReport {
  reminders: number;
  moved: Record<string, number>;
  purgedEvents: number;
  purgedPhotos: number;
  purgedDecor: number;
  purgedAlbums: number;
  expiredZips: number;
  abandonedUploads: number;
}

/**
 * The daily job (CLAUDE.md lifecycle). Idempotent: safe to run more than once.
 *  1. reminders 30/7/1 days before a plan ends (once each)
 *  2. events move forward only: active → grace (read-only) → archived
 *     (owner-only) → deleted (purged). Paying is the only way back.
 *  3. 30-day trash purge (objects first, then rows) — see purgeTrash
 *  4. expired ZIP parts removed; abandoned uploads (>24h) closed out
 */
export async function runLifecycle(
  db: Db,
  store: Store,
  notify: (job: NotifyJob) => Promise<void>,
  now = new Date(),
) {
  const report: LifecycleReport = {
    reminders: 0,
    moved: {},
    purgedEvents: 0,
    purgedPhotos: 0,
    purgedDecor: 0,
    purgedAlbums: 0,
    expiredZips: 0,
    abandonedUploads: 0,
  };

  // ---- 1. reminders (paid plans) -------------------------------------------
  const live = await db
    .select({
      id: subscriptions.id,
      workspaceId: subscriptions.workspaceId,
      eventId: subscriptions.eventId,
      endsAt: subscriptions.endsAt,
    })
    .from(subscriptions)
    .where(eq(subscriptions.status, 'active'));
  // Only the latest plan per scope matters (renewals stack).
  const latest = new Map<string, (typeof live)[number]>();
  for (const s of live) {
    const k = `${s.workspaceId}:${s.eventId ?? ''}`;
    if (!latest.has(k) || latest.get(k)!.endsAt < s.endsAt) latest.set(k, s);
  }
  for (const s of latest.values()) {
    const daysLeft = Math.ceil((s.endsAt.getTime() - now.getTime()) / DAY);
    // Windows: (7,30] → 30-day notice, (1,7] → 7-day, (0,1] → 1-day.
    const sorted = [...EXPIRY_REMINDER_DAYS].sort((a, b) => a - b);
    const due = daysLeft > 0 ? sorted.find((d) => daysLeft <= d) : undefined;
    if (!due) continue;
    const kind = `reminder-${due}`;
    const inserted = await db
      .insert(lifecycleNotices)
      .values({ subscriptionId: s.id, kind })
      .onConflictDoNothing()
      .returning();
    if (!inserted.length) continue; // already sent
    const [row] = rowsOf<{
      owner_phone: string | null;
      owner_email: string | null;
      workspace_name: string;
      workspace_type: 'studio' | 'personal';
    }>(await db.execute(sql`select * from app.lifecycle_contact(${s.workspaceId}::uuid)`));
    if (!row || (!row.owner_phone && !row.owner_email)) continue;
    let eventTitle = '';
    if (s.eventId)
      eventTitle =
        (await db.select({ t: events.title }).from(events).where(eq(events.id, s.eventId)))[0]?.t ??
        '';
    await notify({
      kind: 'plan-reminder',
      channel: row.owner_phone ? 'whatsapp' : 'email',
      to: (row.owner_phone ?? row.owner_email)!,
      audience: row.workspace_type,
      vars: {
        app: APP_NAME,
        studio: row.workspace_name,
        event: eventTitle,
        days: String(daysLeft),
        date: s.endsAt.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        grace: String(GRACE_DAYS),
      },
    });
    report.reminders++;
  }

  // ---- 2. lifecycle transitions (event-centric) ----------------------------
  // Coverage end = latest plan covering the event (studio pool or event plan);
  // a workspace that never paid is covered by its trial.
  const list = rowsOf<{
    id: string;
    workspace_id: string;
    status: Status;
    paid_end: string | Date | null;
    ever_paid: boolean;
    ws_created: string | Date;
  }>(
    await db.execute(sql`
    select e.id, e.workspace_id, e.status,
      (select max(s.ends_at) from subscriptions s
        where s.workspace_id = e.workspace_id and (s.event_id is null or s.event_id = e.id) and s.status <> 'deleted') as paid_end,
      exists (select 1 from subscriptions s where s.workspace_id = e.workspace_id) as ever_paid,
      w.created_at as ws_created
    from events e join workspaces w on w.id = e.workspace_id
    where e.deleted_at is null and e.status <> 'deleted'`),
  );
  for (const e of list) {
    const end = e.paid_end
      ? new Date(e.paid_end)
      : new Date(new Date(e.ws_created).getTime() + TRIAL_DAYS * DAY);
    const target = statusFor(end, now);
    if (ORDER.indexOf(target) <= ORDER.indexOf(e.status)) continue; // forward only
    if (target === 'deleted') {
      await store.deleteMany(await store.listPrefix(`tenants/${e.workspace_id}/events/${e.id}/`));
      await db.update(events).set({ status: 'deleted' }).where(eq(events.id, e.id));
      await db.execute(sql`select app.purge_event(${e.id}::uuid)`);
      report.purgedEvents++;
    } else {
      await db.update(events).set({ status: target }).where(eq(events.id, e.id));
    }
    report.moved[target] = (report.moved[target] ?? 0) + 1;
  }
  // Keep subscription rows' status in step for display.
  for (const s of await db
    .select()
    .from(subscriptions)
    .where(inArray(subscriptions.status, ['active', 'grace', 'archived']))) {
    const target = statusFor(s.endsAt, now);
    if (ORDER.indexOf(target) > ORDER.indexOf(s.status))
      await db.update(subscriptions).set({ status: target }).where(eq(subscriptions.id, s.id));
  }

  // ---- 3. trash purge (objects first, then rows) ----------------------------
  const purged = await purgeTrash(db, store, now);
  report.purgedEvents += purged.events;
  report.purgedAlbums += purged.albums;
  report.purgedPhotos += purged.photos;
  report.purgedDecor += purged.decor;

  // ---- 4. expired ZIPs & abandoned uploads ----------------------------------
  const zips = await db
    .select()
    .from(zipExports)
    .where(and(inArray(zipExports.status, ['ready', 'failed']), lt(zipExports.expiresAt, now)));
  for (const z of zips) {
    await store.deleteMany((z.parts ?? []).map((p) => p.key));
    await db.update(zipExports).set({ status: 'expired' }).where(eq(zipExports.id, z.id));
    report.expiredZips++;
  }
  const stale = await db
    .select()
    .from(photos)
    .where(and(eq(photos.status, 'pending'), lt(photos.createdAt, new Date(now.getTime() - DAY))));
  for (const p of stale) {
    if (p.uploadId)
      await store.abortUpload(
        objectKey(p.workspaceId, p.eventId, 'original', p.objectKey),
        p.uploadId,
      );
    await db.update(photos).set({ status: 'failed' }).where(eq(photos.id, p.id));
    report.abandonedUploads++;
  }
  return report;
}

export interface PurgeReport {
  events: number;
  albums: number;
  photos: number;
  decor: number;
}

/**
 * Hard-delete everything whose trash time is up: storage objects FIRST, then
 * rows, so a failure never leaves untracked files behind (the next run retries).
 * Runs daily inside runLifecycle and on demand after an owner's "Delete
 * forever" / "Empty trash", which simply backdates deleted_at past the cutoff.
 */
export async function purgeTrash(db: Db, store: Store, now = new Date()): Promise<PurgeReport> {
  const out: PurgeReport = { events: 0, albums: 0, photos: 0, decor: 0 };
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY);

  const oldEvents = await db
    .select({ id: events.id, ws: events.workspaceId })
    .from(events)
    .where(and(isNotNull(events.deletedAt), lt(events.deletedAt, cutoff)));
  for (const e of oldEvents) {
    // Everything for the event (originals, web, thumbs, décor, ZIPs) lives under this prefix.
    await store.deleteMany(await store.listPrefix(`tenants/${e.ws}/events/${e.id}/`));
    await db.execute(sql`select app.purge_event(${e.id}::uuid)`);
    out.events++;
  }

  const oldAlbums = await db
    .select({ id: albums.id })
    .from(albums)
    .where(and(isNotNull(albums.deletedAt), lt(albums.deletedAt, cutoff)));
  for (const a of oldAlbums) {
    const ph = await db.select().from(photos).where(eq(photos.albumId, a.id));
    const decor = await db
      .select({ m: themeMedia })
      .from(themeMedia)
      .innerJoin(themes, eq(themes.id, themeMedia.themeId))
      .where(eq(themes.albumId, a.id));
    const zips = await db.select().from(zipExports).where(eq(zipExports.albumId, a.id));
    await store.deleteMany([
      ...ph.flatMap((p) => photoKeys(p)),
      ...decor.flatMap(({ m }) => decorKeys(m)),
      ...zips.flatMap((z) => (z.parts ?? []).map((p) => p.key)),
    ]);
    await db.execute(sql`select app.purge_album(${a.id}::uuid)`);
    out.albums++;
  }

  const oldPhotos = await db
    .select()
    .from(photos)
    .where(and(isNotNull(photos.deletedAt), lt(photos.deletedAt, cutoff)));
  if (oldPhotos.length) {
    const ids = `{${oldPhotos.map((p) => p.id).join(',')}}`;
    // A ready ZIP that contains a purged photo must not outlive it.
    const zips = await db
      .select()
      .from(zipExports)
      .where(
        and(
          inArray(zipExports.status, ['queued', 'building', 'ready']),
          sql`${zipExports.photoIds} && ${ids}::uuid[]`,
        ),
      );
    await store.deleteMany([
      ...oldPhotos.flatMap((p) => photoKeys(p)),
      ...zips.flatMap((z) => (z.parts ?? []).map((p) => p.key)),
    ]);
    if (zips.length)
      await db
        .update(zipExports)
        .set({ status: 'expired' })
        .where(
          inArray(
            zipExports.id,
            zips.map((z) => z.id),
          ),
        );
    await db.execute(sql`select app.purge_photos(${ids}::uuid[])`);
    out.photos += oldPhotos.length;
  }

  const oldDecor = await db
    .select()
    .from(themeMedia)
    .where(
      and(isNotNull(themeMedia.deletedAt), lt(themeMedia.deletedAt, new Date(now.getTime() - DAY))),
    );
  if (oldDecor.length) {
    await store.deleteMany(oldDecor.flatMap((m) => decorKeys(m)));
    await db.execute(
      sql`select app.purge_decor(${`{${oldDecor.map((m) => m.id).join(',')}}`}::uuid[])`,
    );
    out.decor += oldDecor.length;
  }
  return out;
}

function decorKeys(m: {
  workspaceId: string;
  eventId: string;
  objectKey: string;
  posterKey: string | null;
}) {
  const k = (key: string, ext: string) => objectKey(m.workspaceId, m.eventId, 'decor', key, ext);
  return [
    k(m.objectKey, ''),
    k(m.objectKey, '.webp'),
    k(m.objectKey, '_1080.mp4'),
    k(m.objectKey, '_720.mp4'),
    k(m.objectKey, '.m4a'),
    ...(m.posterKey ? [k(m.posterKey, '.webp')] : []),
  ];
}

function photoKeys(p: { workspaceId: string; eventId: string; objectKey: string }) {
  return [
    objectKey(p.workspaceId, p.eventId, 'original', p.objectKey),
    objectKey(p.workspaceId, p.eventId, 'web', p.objectKey, '.webp'),
    objectKey(p.workspaceId, p.eventId, 'thumb', p.objectKey, '.webp'),
  ];
}
