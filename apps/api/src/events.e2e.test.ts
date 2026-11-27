/**
 * Sprint 2 end-to-end: clients, events, albums, uploads, quota, trash.
 * Real AppModule + RLS on PGlite; storage/queue/Firebase are in-memory fakes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbService } from './db/db.module';
import { createTestApp, type TestApp } from './test/test-app';

let t: TestApp;
const owner = { uid: 'o', phone: '+919800000001', name: 'Arjun' };
const staff = { uid: 's', phone: '+919800000002' };
const rival = { uid: 'r', phone: '+919800000003' };
const solo = { uid: 'p', phone: '+919800000004' };
let ws: string;
let rivalWs: string;
let personalWs: string;
let eventId: string;
let albumIds: string[];

beforeAll(async () => {
  t = await createTestApp();
  const mk = async (who: object, body: object) =>
    (
      await t
        .http()
        .post('/workspaces')
        .set(t.as(who as never))
        .send(body)
        .expect(201)
    ).body.id as string;
  ws = await mk(owner, { type: 'studio', name: 'Lumen', phone: owner.phone });
  rivalWs = await mk(rival, { type: 'studio', name: 'Rival', phone: rival.phone });
  personalWs = await mk(solo, { type: 'personal', name: 'Asha', phone: solo.phone });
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
});
afterAll(() => t?.app.close());

describe('clients', () => {
  let clientId: string;
  it('team creates and lists clients; outsiders get 404', async () => {
    const c = await t
      .http()
      .post(`/workspaces/${ws}/clients`)
      .set(t.as(staff))
      .send({ name: 'Riya Malhotra' })
      .expect(201);
    clientId = c.body.id;
    const list = await t.http().get(`/workspaces/${ws}/clients`).set(t.as(owner)).expect(200);
    expect(list.body.map((x: { name: string }) => x.name)).toEqual(['Riya Malhotra']);
    await t.http().get(`/workspaces/${ws}/clients`).set(t.as(rival)).expect(404);
  });
  it('personal accounts have no clients', async () => {
    await t
      .http()
      .post(`/workspaces/${personalWs}/clients`)
      .set(t.as(solo))
      .send({ name: 'X Y' })
      .expect(400);
  });
  it("an event cannot point at another tenant's client", async () => {
    await t
      .http()
      .post(`/workspaces/${rivalWs}/events`)
      .set(t.as(rival))
      .send({ type: 'wedding', title: 'Stolen', clientId })
      .expect(400);
  });
  it('only the owner deletes clients', async () => {
    const c = await t
      .http()
      .post(`/workspaces/${ws}/clients`)
      .set(t.as(staff))
      .send({ name: 'Temp Client' })
      .expect(201);
    await t.http().delete(`/workspaces/${ws}/clients/${c.body.id}`).set(t.as(staff)).expect(403);
    await t.http().delete(`/workspaces/${ws}/clients/${c.body.id}`).set(t.as(owner)).expect(204);
  });
});

describe('events & albums', () => {
  it('creating an event pre-fills albums from the event type', async () => {
    const r = await t
      .http()
      .post(`/workspaces/${ws}/events`)
      .set(t.as(staff))
      .send({ type: 'wedding', title: 'Riya & Kabir' })
      .expect(201);
    eventId = r.body.id;
    const ev = await t.http().get(`/events/${eventId}`).set(t.as(owner)).expect(200);
    albumIds = ev.body.albums.map((a: { id: string }) => a.id);
    expect(ev.body.albums.map((a: { name: string }) => a.name)).toEqual([
      'Haldi',
      'Mehendi',
      'Sangeet',
      'Wedding',
      'Reception',
    ]);
    expect(ev.body.permissions['content.delete']).toBe(true);
    const asStaff = await t.http().get(`/events/${eventId}`).set(t.as(staff)).expect(200);
    expect(asStaff.body.permissions['content.delete']).toBe(false);
    expect(asStaff.body.quota.limitBytes).toBe(1_000_000);
  });
  it('outsiders cannot see, list or edit the event', async () => {
    await t.http().get(`/events/${eventId}`).set(t.as(rival)).expect(404);
    await t.http().get(`/workspaces/${ws}/events`).set(t.as(rival)).expect(404);
    await t
      .http()
      .patch(`/events/${eventId}`)
      .set(t.as(rival))
      .send({ title: 'pwned' })
      .expect(404);
    await t
      .http()
      .post(`/workspaces/${ws}/events`)
      .set(t.as(rival))
      .send({ type: 'custom', title: 'X X' })
      .expect(404);
  });
  it('team lists events with counts and quota', async () => {
    const r = await t.http().get(`/workspaces/${ws}/events`).set(t.as(staff)).expect(200);
    expect(r.body.events[0]).toMatchObject({ id: eventId, albumCount: 5, photoCount: 0 });
    expect(r.body.quota).toEqual({ usedBytes: 0, limitBytes: 1_000_000 });
  });
  it('team renames albums; staff cannot delete them; owner can (with step-up)', async () => {
    await t
      .http()
      .patch(`/albums/${albumIds[4]}`)
      .set(t.as(staff))
      .send({ name: 'Reception night' })
      .expect(200);
    const extra = await t
      .http()
      .post(`/events/${eventId}/albums`)
      .set(t.as(staff))
      .send({ name: 'Extras' })
      .expect(201);
    await t.http().delete(`/albums/${extra.body.id}`).set(t.as(staff)).expect(403);
    await t
      .http()
      .delete(`/albums/${extra.body.id}`)
      .set(t.as({ ...owner, signedInAgo: 900 }))
      .expect(401);
    await t.http().delete(`/albums/${extra.body.id}`).set(t.as(owner)).expect(204);
  });
});

describe('uploads (direct to storage)', () => {
  const start = (who: object, body: object, ev = eventId) =>
    t
      .http()
      .post(`/events/${ev}/uploads`)
      .set(t.as(who as never))
      .send(body);
  const photo = (over: object = {}) => ({
    albumId: albumIds[0],
    filename: 'IMG_0001.jpg',
    size: 3000,
    contentType: 'image/jpeg',
    ...over,
  });

  it('full flow: create → sign parts → complete → queued for processing', async () => {
    const up = await start(staff, photo()).expect(201);
    expect(up.body).toMatchObject({ partCount: 1 });
    const part = await t
      .http()
      .get(`/uploads/${up.body.photoId}/parts/1?uploadId=${up.body.uploadId}`)
      .set(t.as(staff))
      .expect(200);
    expect(part.body.url).toContain(`tenants/${ws}/events/${eventId}/original/`);
    t.storage.nextSize = 2900;
    const done = await t
      .http()
      .post(`/uploads/${up.body.photoId}/complete`)
      .set(t.as(staff))
      .send({ uploadId: up.body.uploadId, parts: [{ PartNumber: 1, ETag: '"abc"' }] })
      .expect(201);
    expect(done.body.status).toBe('processing');
    expect(t.queue.jobs.at(-1)).toMatchObject({
      queue: 'image-process',
      data: { photoId: up.body.photoId, workspaceId: ws },
    });
    const list = await t.http().get(`/albums/${albumIds[0]}/photos`).set(t.as(owner)).expect(200);
    expect(list.body.photos[0]).toMatchObject({
      id: up.body.photoId,
      filename: 'IMG_0001.jpg',
      bytes: 2900,
    });
    // Album and event counts include it (regression: a correlated subquery counted 0).
    const ev = await t.http().get(`/events/${eventId}`).set(t.as(owner)).expect(200);
    expect(ev.body.albums.find((a: { id: string }) => a.id === albumIds[0]).photoCount).toBe(1);
    const evs = await t.http().get(`/workspaces/${ws}/events`).set(t.as(owner)).expect(200);
    expect(evs.body.events.find((e: { id: string }) => e.id === eventId).photoCount).toBe(1);
  });

  it('rejects albums from another event or tenant, bad types and oversize files', async () => {
    const other = await t
      .http()
      .post(`/workspaces/${rivalWs}/events`)
      .set(t.as(rival))
      .send({ type: 'custom', title: 'Rival ev' })
      .expect(201);
    const rivalEv = await t.http().get(`/events/${other.body.id}`).set(t.as(rival)).expect(200);
    await start(owner, photo({ albumId: rivalEv.body.albums[0].id })).expect(404);
    await start(rival, photo(), other.body.id).expect(404); // our album, their event
    await start(rival, photo()).expect(404); // our event
    await start(owner, photo({ contentType: 'image/svg+xml' })).expect(400);
    await start(owner, photo({ size: 200 * 1024 * 1024 })).expect(400);
  });

  it('nobody else can sign parts for, complete or abort my upload', async () => {
    const up = await start(staff, photo()).expect(201);
    await t
      .http()
      .get(`/uploads/${up.body.photoId}/parts/1?uploadId=${up.body.uploadId}`)
      .set(t.as(owner))
      .expect(404);
    await t
      .http()
      .get(`/uploads/${up.body.photoId}/parts/1?uploadId=wrong`)
      .set(t.as(staff))
      .expect(404);
    await t
      .http()
      .get(`/uploads/${up.body.photoId}/parts/99?uploadId=${up.body.uploadId}`)
      .set(t.as(staff))
      .expect(400);
    await t
      .http()
      .post(`/uploads/${up.body.photoId}/complete`)
      .set(t.as(rival))
      .send({ uploadId: up.body.uploadId, parts: [{ PartNumber: 1, ETag: 'x' }] })
      .expect(404);
    await t
      .http()
      .delete(`/uploads/${up.body.photoId}?uploadId=${up.body.uploadId}`)
      .set(t.as(staff))
      .expect(204);
  });

  it('a client cannot upload more than it declared (quota bypass)', async () => {
    const up = await start(staff, photo({ size: 1000 })).expect(201);
    t.storage.nextSize = 50_000;
    await t
      .http()
      .post(`/uploads/${up.body.photoId}/complete`)
      .set(t.as(staff))
      .send({ uploadId: up.body.uploadId, parts: [{ PartNumber: 1, ETag: 'x' }] })
      .expect(400);
    expect([...t.storage.objects.values()]).not.toContain(50_000);
  });

  it('quota is enforced before any upload URL is issued', async () => {
    const r = await start(owner, photo({ size: 999_000 })).expect(413);
    expect(r.body).toMatchObject({ code: 'quota_exceeded', limitBytes: 1_000_000 });
  });

  it('read-only (grace) events accept no uploads', async () => {
    const db = t.app.get(DbService);
    const me = await t.http().get('/me').set(t.as(owner)).expect(200);
    // Simulate the lifecycle job moving the event to grace (owner context via RLS).
    const { events, eq } = await import('@snap5/db');
    await db.asUser(me.body.user.id, (tx) =>
      tx.update(events).set({ status: 'grace' }).where(eq(events.id, eventId)),
    );
    await start(owner, photo()).expect(409);
    await db.asUser(me.body.user.id, (tx) =>
      tx.update(events).set({ status: 'active' }).where(eq(events.id, eventId)),
    );
  });
});

describe('owner-only delete, trash and restore', () => {
  let photoId: string;
  it('staff cannot delete; stale owner must re-verify; fresh owner can', async () => {
    const list = await t.http().get(`/albums/${albumIds[0]}/photos`).set(t.as(owner)).expect(200);
    photoId = list.body.photos[0].id;
    await t
      .http()
      .post(`/events/${eventId}/photos/delete`)
      .set(t.as(staff))
      .send({ ids: [photoId] })
      .expect(403);
    await t
      .http()
      .post(`/events/${eventId}/photos/delete`)
      .set(t.as({ ...owner, signedInAgo: 900 }))
      .send({ ids: [photoId] })
      .expect(401);
    const r = await t
      .http()
      .post(`/events/${eventId}/photos/delete`)
      .set(t.as(owner))
      .send({ ids: [photoId] })
      .expect(201);
    expect(r.body.deleted).toBe(1);
    const after = await t.http().get(`/albums/${albumIds[0]}/photos`).set(t.as(staff)).expect(200);
    expect(after.body.photos.map((p: { id: string }) => p.id)).not.toContain(photoId);
  });

  it('trash is owner-only and restore brings things back', async () => {
    await t.http().get(`/workspaces/${ws}/trash`).set(t.as(staff)).expect(403);
    const trash = await t.http().get(`/workspaces/${ws}/trash`).set(t.as(owner)).expect(200);
    expect(trash.body.photos.map((p: { id: string }) => p.id)).toContain(photoId);
    await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(staff))
      .send({ kind: 'photo', ids: [photoId] })
      .expect(403);
    await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'photo', ids: [photoId] })
      .expect(201);
    const back = await t.http().get(`/albums/${albumIds[0]}/photos`).set(t.as(staff)).expect(200);
    expect(back.body.photos.map((p: { id: string }) => p.id)).toContain(photoId);
  });

  it('deleting an event hides it from staff; owner restores it', async () => {
    await t.http().delete(`/events/${eventId}`).set(t.as(staff)).expect(403);
    await t.http().delete(`/events/${eventId}`).set(t.as(owner)).expect(204);
    await t.http().get(`/events/${eventId}`).set(t.as(staff)).expect(404);
    await t.http().get(`/albums/${albumIds[0]}/photos`).set(t.as(staff)).expect(404);
    const list = await t.http().get(`/workspaces/${ws}/events`).set(t.as(staff)).expect(200);
    expect(list.body.events).toEqual([]);
    await t
      .http()
      .post(`/workspaces/${ws}/trash/restore`)
      .set(t.as(owner))
      .send({ kind: 'event', ids: [eventId] })
      .expect(201);
    await t.http().get(`/events/${eventId}`).set(t.as(staff)).expect(200);
  });

  it('deletes and restores are audit-logged', async () => {
    const me = await t.http().get('/me').set(t.as(owner)).expect(200);
    const { auditLog, eq } = await import('@snap5/db');
    const rows = await t.app
      .get(DbService)
      .asUser(me.body.user.id, (tx) =>
        tx.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.workspaceId, ws)),
      );
    expect(rows.map((r) => r.a)).toEqual(
      expect.arrayContaining([
        'event.create',
        'photo.delete',
        'photo.restore',
        'event.delete',
        'event.restore',
        'album.delete',
        'client.delete',
      ]),
    );
  });
});
