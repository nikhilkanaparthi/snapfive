/**
 * ZIP + lifecycle jobs, run AS the least-privilege worker role on an embedded
 * Postgres with all migrations — a missing grant fails these tests.
 */
import {
  createPgliteDb,
  eq,
  events,
  photos,
  sql,
  subscriptions,
  zipExports,
  type Db,
} from '@snap5/db';
import { inflateRawSync } from 'node:zlib';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { runImageJob } from './jobs/image.job';
import { purgeTrash, runLifecycle } from './jobs/lifecycle.job';
import { runZipJob } from './jobs/zip.job';
import type { NotifyJob } from './notify';
import { objectKey } from './storage';
import { FakeStore } from './test/fake-store';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OWNER = id(1),
  GUEST = id(2),
  WS = id(100),
  EV = id(200),
  EV_OLD = id(201),
  ALB = id(300),
  ALB2 = id(301);
const P1 = id(400),
  P2 = id(401),
  P_HIDDEN = id(402),
  P_TRASH = id(403);
const DAY = 86_400_000;
let db: Db;
let close: () => Promise<void>;
let exec: (q: string) => Promise<unknown>;
const store = new FakeStore();

/** Run a job as snap5_worker inside a transaction (like production). */
const asWorker = <T>(fn: (tx: Db) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`set local role snap5_worker`);
    return fn(tx as unknown as Db);
  });

beforeAll(async () => {
  const h = await createPgliteDb();
  db = h.db as unknown as Db;
  close = h.close;
  exec = (q) => h.client.exec(q);
  await exec(`
    insert into users (id, firebase_uid, phone) values ('${OWNER}','o','+919800000001'),('${GUEST}','g','+919800000002');
    insert into workspaces (id, type, name, owner_user_id, created_at) values ('${WS}','studio','Lumen','${OWNER}', now() - interval '400 days');
    insert into workspace_members (workspace_id, user_id, role) values ('${WS}','${OWNER}','owner');
    insert into events (id, workspace_id, type, title, created_by) values ('${EV}','${WS}','wedding','W','${OWNER}'),('${EV_OLD}','${WS}','custom','Old','${OWNER}');
    insert into albums (id, event_id, workspace_id, name) values ('${ALB}','${EV}','${WS}','Haldi'),('${ALB2}','${EV}','${WS}','Mehendi');
    insert into photos (id, workspace_id, event_id, album_id, original_bytes, web_bytes, uploaded_by, status, filename) values
      ('${P1}','${WS}','${EV}','${ALB}',10,8,'${OWNER}','ready','IMG_1.jpg'),
      ('${P2}','${WS}','${EV}','${ALB}',10,8,'${OWNER}','ready','IMG_1.jpg'),
      ('${P_HIDDEN}','${WS}','${EV}','${ALB2}',10,8,'${OWNER}','ready','secret.jpg'),
      ('${P_TRASH}','${WS}','${EV}','${ALB}',10,8,'${OWNER}','ready','trash.jpg');
  `);
  for (const [pid, ,] of [[P1], [P2], [P_HIDDEN], [P_TRASH]]) {
    const [p] = await db.select().from(photos).where(eq(photos.id, pid!));
    for (const v of ['original', 'web', 'thumb'] as const)
      store.objects.set(
        objectKey(WS, EV, v, p!.objectKey, v === 'original' ? '' : '.webp'),
        Buffer.from(`${v}:${pid}`),
      );
  }
});

describe('image job', () => {
  it('stores the copies, dimensions and main colours (worker role may write colours)', async () => {
    const PI = id(450);
    // Two-tone image: 3/4 marigold, 1/4 deep teal.
    const marigold = await sharp({
      create: { width: 300, height: 400, channels: 3, background: '#f0a01e' },
    })
      .png()
      .toBuffer();
    const original = await sharp({
      create: { width: 400, height: 400, channels: 3, background: '#0a5a50' },
    })
      .composite([{ input: marigold, left: 0, top: 0 }])
      .jpeg({ quality: 95 })
      .toBuffer();
    await exec(`insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status)
      values ('${PI}','${WS}','${EV}','${ALB}',${original.length},'${OWNER}','processing')`);
    const [p] = await db.select().from(photos).where(eq(photos.id, PI));
    store.objects.set(objectKey(WS, EV, 'original', p!.objectKey), original);

    expect(await asWorker((tx) => runImageJob(tx, store, { photoId: PI }))).toBe('ready');
    const [done] = await db.select().from(photos).where(eq(photos.id, PI));
    expect(done!.status).toBe('ready');
    expect(done!.width).toBe(400);
    expect(done!.colors).toHaveLength(2);
    const [main, second] = done!.colors!;
    // JPEG shifts colours slightly; check they are close to the source shades.
    const near = (hex: string, target: [number, number, number]) =>
      Math.hypot(
        parseInt(hex.slice(1, 3), 16) - target[0],
        parseInt(hex.slice(3, 5), 16) - target[1],
        parseInt(hex.slice(5, 7), 16) - target[2],
      ) < 20;
    expect(near(main!, [240, 160, 30])).toBe(true);
    expect(near(second!, [10, 90, 80])).toBe(true);
  });
});

describe('ZIP job', () => {
  it('zips exactly the snapshotted photos, de-duplicates names, splits parts', async () => {
    const [e] = await db
      .insert(zipExports)
      .values({
        workspaceId: WS,
        eventId: EV,
        requestedBy: GUEST,
        quality: 'web',
        photoIds: [P1, P2],
        expiresAt: new Date(Date.now() + DAY),
      })
      .returning();
    await asWorker((tx) => runZipJob(tx, store, { exportId: e!.id }, 1)); // 1 byte → one photo per part
    const [done] = await db.select().from(zipExports).where(eq(zipExports.id, e!.id));
    expect(done!.status).toBe('ready');
    expect(done!.parts).toHaveLength(2);
    const all = done!.parts!.map((p) => store.objects.get(p.key)!.toString('latin1')).join('');
    expect(all).toContain('Haldi/IMG_1.webp');
    expect(all).toContain('Haldi/IMG_1 (2).webp');
    expect(all).not.toContain('secret'); // not in the requester's snapshot
    expect(all).not.toContain('original:'); // web quality only
    void inflateRawSync;
  });
});

describe('lifecycle job', () => {
  const sent: NotifyJob[] = [];
  const notify = async (j: NotifyJob) => {
    sent.push(j);
  };

  it('sends each reminder once', async () => {
    await db.insert(subscriptions).values({
      workspaceId: WS,
      planId: 'studio-1t-12m',
      storageBytes: 1,
      startsAt: new Date(Date.now() - 300 * DAY),
      endsAt: new Date(Date.now() + 6.5 * DAY),
    });
    const r1 = await asWorker((tx) => runLifecycle(tx, store, notify));
    const r2 = await asWorker((tx) => runLifecycle(tx, store, notify));
    expect(r1.reminders).toBe(1);
    expect(r2.reminders).toBe(0);
    expect(sent[0]).toMatchObject({
      kind: 'plan-reminder',
      channel: 'whatsapp',
      to: '+919800000001',
      vars: { days: '7' },
    });
  });

  it('moves events forward: grace → archived → deleted (purged), never backwards', async () => {
    const run = (daysAfterEnd: number) =>
      asWorker((tx) =>
        runLifecycle(tx, store, notify, new Date(Date.now() + (6.5 + daysAfterEnd) * DAY)),
      );
    await run(1);
    expect(
      (await db.select({ s: events.status }).from(events).where(eq(events.id, EV)))[0]!.s,
    ).toBe('grace');
    await run(25);
    expect(
      (await db.select({ s: events.status }).from(events).where(eq(events.id, EV)))[0]!.s,
    ).toBe('archived');
    const before = store.objects.size;
    const r = await run(60);
    expect(r.purgedEvents).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(events).where(eq(events.id, EV))).toEqual([]);
    expect([...store.objects.keys()].some((k) => k.includes(`/events/${EV}/`))).toBe(false);
    expect(store.objects.size).toBeLessThan(before);
  });

  it('purges trash older than 30 days, objects first', async () => {
    // fresh event + a photo trashed 31 days ago (seeded as the owner: the delete guard applies)
    const EV2 = id(210),
      ALB3 = id(310),
      PT = id(410);
    await exec(`insert into events (id, workspace_id, type, title, created_by) values ('${EV2}','${WS}','custom','New','${OWNER}');
      insert into albums (id, event_id, workspace_id, name) values ('${ALB3}','${EV2}','${WS}','A');
      insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status) values ('${PT}','${WS}','${EV2}','${ALB3}',5,'${OWNER}','ready');`);
    await db.insert(subscriptions).values({
      workspaceId: WS,
      planId: 'studio-1t-12m',
      storageBytes: 1,
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 300 * DAY),
    });
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${OWNER}, true)`);
      await tx
        .update(photos)
        .set({ deletedAt: new Date(Date.now() - 31 * DAY) })
        .where(eq(photos.id, PT));
    });
    const [p] = await db.select().from(photos).where(eq(photos.id, PT));
    store.objects.set(objectKey(WS, EV2, 'original', p!.objectKey), Buffer.from('x'));
    const r = await asWorker((tx) => runLifecycle(tx, store, notify));
    expect(r.purgedPhotos).toBe(1);
    expect(await db.select().from(photos).where(eq(photos.id, PT))).toEqual([]);
    expect(store.objects.has(objectKey(WS, EV2, 'original', p!.objectKey))).toBe(false);
  });

  it('expires old ZIPs and closes out abandoned uploads', async () => {
    const EV3 = id(220),
      ALB4 = id(320),
      PP = id(420);
    await exec(`insert into events (id, workspace_id, type, title, created_by) values ('${EV3}','${WS}','custom','Z','${OWNER}');
      insert into albums (id, event_id, workspace_id, name) values ('${ALB4}','${EV3}','${WS}','A');
      insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status, upload_id, created_at)
        values ('${PP}','${WS}','${EV3}','${ALB4}',5,'${OWNER}','pending','up-1', now() - interval '2 days');`);
    const [z] = await db
      .insert(zipExports)
      .values({
        workspaceId: WS,
        eventId: EV3,
        requestedBy: GUEST,
        quality: 'web',
        photoIds: [],
        status: 'ready',
        parts: [{ key: 'zipkey', bytes: 1, count: 0 }],
        expiresAt: new Date(Date.now() - 1000),
      })
      .returning();
    store.objects.set('zipkey', Buffer.from('z'));
    const r = await asWorker((tx) => runLifecycle(tx, store, notify));
    expect(r.expiredZips).toBeGreaterThanOrEqual(1);
    expect(store.objects.has('zipkey')).toBe(false);
    expect((await db.select().from(zipExports).where(eq(zipExports.id, z!.id)))[0]!.status).toBe(
      'expired',
    );
    expect((await db.select().from(photos).where(eq(photos.id, PP)))[0]!.status).toBe('failed');
    expect(store.aborted).toContain('up-1');
  });

  it('purgeTrash: a trashed album takes its décor and ZIP files with it', async () => {
    const EV5 = id(230),
      ALB5 = id(330),
      TH = id(500),
      PA = id(430);
    await exec(`insert into events (id, workspace_id, type, title, created_by) values ('${EV5}','${WS}','custom','D','${OWNER}');
      insert into albums (id, event_id, workspace_id, name) values ('${ALB5}','${EV5}','${WS}','Album');
      insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status) values ('${PA}','${WS}','${EV5}','${ALB5}',5,'${OWNER}','ready');
      insert into themes (id, workspace_id, event_id, album_id) values ('${TH}','${WS}','${EV5}','${ALB5}');
      insert into theme_media (workspace_id, event_id, theme_id, kind, bytes, uploaded_by, status) values ('${WS}','${EV5}','${TH}','image',5,'${OWNER}','ready');`);
    const [z] = await db
      .insert(zipExports)
      .values({
        workspaceId: WS,
        eventId: EV5,
        albumId: ALB5,
        requestedBy: GUEST,
        quality: 'web',
        photoIds: [PA],
        status: 'ready',
        parts: [{ key: 'album-zip', bytes: 1, count: 1 }],
        expiresAt: new Date(Date.now() + DAY),
      })
      .returning();
    const [m] = await exec(`select object_key from theme_media where theme_id = '${TH}'`).then(
      (r) => (r as { rows: { object_key: string }[] }[])[0]!.rows,
    );
    const decorKey = objectKey(WS, EV5, 'decor', m!.object_key, '.webp');
    store.objects.set(decorKey, Buffer.from('d'));
    store.objects.set('album-zip', Buffer.from('z'));
    // "Delete forever" = deleted_at backdated past the window (as the owner).
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${OWNER}, true)`);
      await tx.execute(
        sql`update albums set deleted_at = now() - interval '31 days' where id = ${ALB5}`,
      );
    });
    const r = await asWorker((tx) => purgeTrash(tx, store));
    expect(r.albums).toBe(1);
    expect(store.objects.has(decorKey)).toBe(false);
    expect(store.objects.has('album-zip')).toBe(false);
    expect(await db.select().from(zipExports).where(eq(zipExports.id, z!.id))).toEqual([]);
    expect(await db.select().from(photos).where(eq(photos.id, PA))).toEqual([]);
  });

  it('purgeTrash: a ready ZIP containing a purged photo is removed with it', async () => {
    const PZ = id(440);
    const EV6 = id(240),
      ALB6 = id(340);
    await exec(`insert into events (id, workspace_id, type, title, created_by) values ('${EV6}','${WS}','custom','Z2','${OWNER}');
      insert into albums (id, event_id, workspace_id, name) values ('${ALB6}','${EV6}','${WS}','A');
      insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status) values ('${PZ}','${WS}','${EV6}','${ALB6}',5,'${OWNER}','ready');`);
    const [z] = await db
      .insert(zipExports)
      .values({
        workspaceId: WS,
        eventId: EV6,
        requestedBy: GUEST,
        quality: 'web',
        photoIds: [PZ],
        status: 'ready',
        parts: [{ key: 'photo-zip', bytes: 1, count: 1 }],
        expiresAt: new Date(Date.now() + DAY),
      })
      .returning();
    store.objects.set('photo-zip', Buffer.from('z'));
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${OWNER}, true)`);
      await tx.execute(
        sql`update photos set deleted_at = now() - interval '31 days' where id = ${PZ}`,
      );
    });
    const r = await asWorker((tx) => purgeTrash(tx, store));
    expect(r.photos).toBe(1);
    expect(store.objects.has('photo-zip')).toBe(false);
    expect((await db.select().from(zipExports).where(eq(zipExports.id, z!.id)))[0]!.status).toBe(
      'expired',
    );
  });

  it('cleans up', async () => {
    await close();
    expect(EV_OLD).toBeTruthy();
  });
});
