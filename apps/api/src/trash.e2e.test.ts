/**
 * Trash frees space; restore respects the plan; "Delete forever" / "Empty trash".
 * Real AppModule + RLS on PGlite; storage/queue/Firebase are in-memory fakes.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DbService } from './db/db.module';
import { createTestApp, type TestApp } from './test/test-app';

let t: TestApp;
const owner = { uid: 'to', phone: '+919810000001', name: 'Meera' };
const staff = { uid: 'ts', phone: '+919810000002' };
const rival = { uid: 'tr', phone: '+919810000003' };
let ws: string;
let rivalWs: string;
let eventId: string;
let albumId: string;
let rivalEventId: string;
let rivalAlbumId: string;

const mkWorkspace = async (who: object, name: string) =>
  (
    await t
      .http()
      .post('/workspaces')
      .set(t.as(who as never))
      .send({ type: 'studio', name, phone: (who as { phone: string }).phone })
      .expect(201)
  ).body.id as string;

const mkEvent = async (who: object, workspace: string, title: string) => {
  const ev = await t
    .http()
    .post(`/workspaces/${workspace}/events`)
    .set(t.as(who as never))
    .send({ type: 'custom', title })
    .expect(201);
  const full = await t
    .http()
    .get(`/events/${ev.body.id}`)
    .set(t.as(who as never))
    .expect(200);
  return { eventId: ev.body.id as string, albumId: full.body.albums[0].id as string };
};

/** Upload a finished photo of exactly `size` bytes; returns its id. */
const upload = async (who: object, ev: string, album: string, size: number) => {
  const up = await t
    .http()
    .post(`/events/${ev}/uploads`)
    .set(t.as(who as never))
    .send({ albumId: album, filename: 'IMG.jpg', size, contentType: 'image/jpeg' })
    .expect(201);
  t.storage.nextSize = size;
  await t
    .http()
    .post(`/uploads/${up.body.photoId}/complete`)
    .set(t.as(who as never))
    .send({ uploadId: up.body.uploadId, parts: [{ PartNumber: 1, ETag: '"e"' }] })
    .expect(201);
  return up.body.photoId as string;
};

const used = async () =>
  (await t.http().get(`/events/${eventId}`).set(t.as(owner)).expect(200)).body.quota
    .usedBytes as number;

const trashPhoto = (ids: string[]) =>
  t.http().post(`/events/${eventId}/photos/delete`).set(t.as(owner)).send({ ids }).expect(201);

const trashIds = async () => {
  const r = await t.http().get(`/workspaces/${ws}/trash`).set(t.as(owner)).expect(200);
  return {
    events: r.body.events.map((x: { id: string }) => x.id) as string[],
    albums: r.body.albums.map((x: { id: string }) => x.id) as string[],
    photos: r.body.photos.map((x: { id: string }) => x.id) as string[],
  };
};

beforeAll(async () => {
  t = await createTestApp();
  ws = await mkWorkspace(owner, 'Meera Studio');
  rivalWs = await mkWorkspace(rival, 'Rival Studio');
  const inv = await t
    .http()
    .post(`/workspaces/${ws}/staff-invites`)
    .set(t.as(owner))
    .send({ phone: staff.phone })
    .expect(201);
  await t
    .http()
    .post('/staff-invites/accept')
    .set(t.as(staff))
    .send({ token: inv.body.link.split('#token=')[1] })
    .expect(201);
  ({ eventId, albumId } = await mkEvent(owner, ws, 'Sangeet'));
  ({ eventId: rivalEventId, albumId: rivalAlbumId } = await mkEvent(rival, rivalWs, 'Rival'));
});
afterAll(() => t?.app.close());
beforeEach(() => {
  t.quota.limit = 1_000_000;
});

describe('trash frees storage immediately', () => {
  it('a trashed photo stops counting; restoring counts it again', async () => {
    const base = await used();
    const id = await upload(owner, eventId, albumId, 40_000);
    expect(await used()).toBe(base + 40_000);
    await trashPhoto([id]);
    expect(await used()).toBe(base);
    await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'photo', ids: [id] })
      .expect(201);
    expect(await used()).toBe(base + 40_000);
  });

  it('photos inside a trashed album or trashed event stop counting too', async () => {
    const { eventId: ev2, albumId: al2 } = await mkEvent(owner, ws, 'Haldi');
    const extra = await t
      .http()
      .post(`/events/${ev2}/albums`)
      .set(t.as(owner))
      .send({ name: 'Candids' })
      .expect(201);
    const base = await used();
    await upload(owner, ev2, al2, 10_000);
    await upload(owner, ev2, extra.body.id, 20_000);
    expect(await used()).toBe(base + 30_000);
    await t.http().delete(`/albums/${extra.body.id}`).set(t.as(owner)).expect(204);
    expect(await used()).toBe(base + 10_000);
    await t.http().delete(`/events/${ev2}`).set(t.as(owner)).expect(204);
    expect(await used()).toBe(base);
  });

  it('the freed space can be used for new uploads', async () => {
    const base = await used();
    t.quota.limit = base + 50_000;
    const id = await upload(owner, eventId, albumId, 45_000);
    await t
      .http()
      .post(`/events/${eventId}/uploads`)
      .set(t.as(owner))
      .send({ albumId, filename: 'x.jpg', size: 45_000, contentType: 'image/jpeg' })
      .expect(413);
    await trashPhoto([id]);
    await upload(owner, eventId, albumId, 45_000);
  });
});

describe('restore respects the plan', () => {
  it('refuses a restore that would go over the limit and restores nothing', async () => {
    const a = await upload(owner, eventId, albumId, 30_000);
    const b = await upload(owner, eventId, albumId, 30_000);
    await trashPhoto([a, b]);
    t.quota.limit = (await used()) + 40_000; // room for one, not both
    const r = await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'photo', ids: [a, b] })
      .expect(413);
    expect(r.body).toMatchObject({ code: 'quota_exceeded' });
    // All-or-nothing: both are still in the trash.
    expect((await trashIds()).photos).toEqual(expect.arrayContaining([a, b]));
    await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'photo', ids: [a] })
      .expect(201);
    expect((await trashIds()).photos).not.toContain(a);
  });

  it('refuses restoring an event whose photos no longer fit', async () => {
    const { eventId: ev3, albumId: al3 } = await mkEvent(owner, ws, 'Mehendi');
    await upload(owner, ev3, al3, 25_000);
    await t.http().delete(`/events/${ev3}`).set(t.as(owner)).expect(204);
    t.quota.limit = (await used()) + 10_000;
    await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'event', ids: [ev3] })
      .expect(413);
    expect((await trashIds()).events).toContain(ev3);
  });
});

describe('delete forever', () => {
  it('only a freshly signed-in owner can; staff, rivals and stale sessions cannot', async () => {
    const id = await upload(owner, eventId, albumId, 1_000);
    await trashPhoto([id]);
    const purge = (who: object, workspace = ws) =>
      t
        .http()
        .post(`/workspaces/${workspace}/trash/purge`)
        .set(t.as(who as never))
        .send({ kind: 'photo', ids: [id] });
    await purge(staff).expect(403);
    await purge(rival).expect(404);
    await purge({ ...owner, signedInAgo: 900 }).expect(401);
    // Rival purging "their own" workspace with our photo id touches nothing.
    expect((await purge(rival, rivalWs).expect(201)).body).toMatchObject({ photos: 0 });
    expect((await trashIds()).photos).toContain(id);

    t.queue.jobs.length = 0;
    const r = await purge(owner).expect(201);
    expect(r.body).toMatchObject({ photos: 1 });
    expect(t.queue.jobs).toEqual([
      expect.objectContaining({ queue: 'trash-purge', data: { workspaceId: ws } }),
    ]);
    // Gone from trash at once and can no longer be restored.
    expect((await trashIds()).photos).not.toContain(id);
    const back = await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'photo', ids: [id] })
      .expect(201);
    expect(back.body.restored).toBe(0);
  });

  it('cannot purge a live (not trashed) photo', async () => {
    const id = await upload(owner, eventId, albumId, 1_000);
    t.queue.jobs.length = 0;
    const r = await t
      .http()
      .post(`/workspaces/${ws}/trash/purge`)
      .set(t.as(owner))
      .send({ kind: 'photo', ids: [id] })
      .expect(201);
    expect(r.body.photos).toBe(0);
    expect(t.queue.jobs).toEqual([]);
    const list = await t.http().get(`/albums/${albumId}/photos`).set(t.as(owner)).expect(200);
    expect(list.body.photos.map((p: { id: string }) => p.id)).toContain(id);
  });

  it('empty trash clears every kind, only in my workspace', async () => {
    const p = await upload(owner, eventId, albumId, 1_000);
    await trashPhoto([p]);
    const extra = await t
      .http()
      .post(`/events/${eventId}/albums`)
      .set(t.as(owner))
      .send({ name: 'Bin me' })
      .expect(201);
    await t.http().delete(`/albums/${extra.body.id}`).set(t.as(owner)).expect(204);
    const { eventId: ev4 } = await mkEvent(owner, ws, 'Bin event');
    await t.http().delete(`/events/${ev4}`).set(t.as(owner)).expect(204);
    // Rival has something in their own trash, which must survive.
    const rp = await upload(rival, rivalEventId, rivalAlbumId, 1_000);
    await t
      .http()
      .post(`/events/${rivalEventId}/photos/delete`)
      .set(t.as(rival))
      .send({ ids: [rp] })
      .expect(201);

    await t.http().post(`/workspaces/${ws}/trash/empty`).set(t.as(staff)).expect(403);
    await t
      .http()
      .post(`/workspaces/${ws}/trash/empty`)
      .set(t.as({ ...owner, signedInAgo: 900 }))
      .expect(401);
    const r = await t.http().post(`/workspaces/${ws}/trash/empty`).set(t.as(owner)).expect(201);
    expect(r.body.photos).toBeGreaterThanOrEqual(1);
    expect(r.body.albums).toBeGreaterThanOrEqual(1);
    expect(r.body.events).toBeGreaterThanOrEqual(1);
    expect(await trashIds()).toEqual({ events: [], albums: [], photos: [] });

    const rivalTrash = await t
      .http()
      .get(`/workspaces/${rivalWs}/trash`)
      .set(t.as(rival))
      .expect(200);
    expect(rivalTrash.body.photos.map((x: { id: string }) => x.id)).toContain(rp);
  });

  it('is audit-logged with the owner as actor', async () => {
    const me = await t.http().get('/me').set(t.as(owner)).expect(200);
    const { auditLog, eq } = await import('@snap5/db');
    const rows = await t.app
      .get(DbService)
      .asUser(me.body.user.id, (tx) =>
        tx
          .select({ a: auditLog.action, actor: auditLog.actorUserId })
          .from(auditLog)
          .where(eq(auditLog.workspaceId, ws)),
      );
    const purges = rows.filter((r) => r.a.endsWith('.purge'));
    expect(purges.map((r) => r.a)).toEqual(
      expect.arrayContaining(['photo.purge', 'album.purge', 'event.purge']),
    );
    expect(purges.every((r) => r.actor === me.body.user.id)).toBe(true);
  });
});
