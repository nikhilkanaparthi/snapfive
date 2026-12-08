/**
 * Sprint 3 end-to-end: signed gallery URLs, per-role downloads, guest album
 * limits, and event décor (themes, uploads, limits, quota, visibility).
 */
import { albumGrants, eventMembers, photos, eq, themeMedia } from '@snap5/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_HANDLE, type DbHandle } from './db/db.module';
import { createTestApp, type TestApp } from './test/test-app';

let t: TestApp;
let raw: DbHandle['db']; // superuser handle: test seeding only (bypasses RLS)
const owner = { uid: 'go', phone: '+919810000001' };
const staff = { uid: 'gs', phone: '+919810000002' };
const host = { uid: 'gh', phone: '+919810000003' };
const guest = { uid: 'gg', phone: '+919810000004' };
const guestDl = { uid: 'gd', phone: '+919810000005' };
const outsider = { uid: 'gx', phone: '+919810000006' };
let ws: string;
let ev: string;
let albums: { id: string; name: string }[];
let readyPhoto: string;

const userId = async (who: object) =>
  (
    await t
      .http()
      .get('/me')
      .set(t.as(who as never))
      .expect(200)
  ).body.user.id as string;

beforeAll(async () => {
  t = await createTestApp();
  raw = t.app.get<DbHandle>(DB_HANDLE).db;
  ws = (
    await t
      .http()
      .post('/workspaces')
      .set(t.as(owner))
      .send({ type: 'studio', name: 'G Studio', phone: owner.phone })
      .expect(201)
  ).body.id;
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
  ev = (
    await t
      .http()
      .post(`/workspaces/${ws}/events`)
      .set(t.as(owner))
      .send({ type: 'wedding', title: 'Gallery Test' })
      .expect(201)
  ).body.id;
  albums = (await t.http().get(`/events/${ev}`).set(t.as(owner)).expect(200)).body.albums;

  // Event members (Sprint 4 creates these via invites; seeded directly here).
  const add = async (who: object, role: 'host' | 'viewer', extra: object = {}) =>
    (
      await raw
        .insert(eventMembers)
        .values({ eventId: ev, workspaceId: ws, userId: await userId(who), role, ...extra })
        .returning()
    )[0]!;
  await add(host, 'host');
  const g = await add(guest, 'viewer', { albumAccess: 'selected' });
  await raw
    .insert(albumGrants)
    .values({ eventMemberId: g.id, albumId: albums[0]!.id, workspaceId: ws });
  await add(guestDl, 'viewer', { canDownload: true });

  // One ready photo in album 0, one still processing.
  const up = await t
    .http()
    .post(`/events/${ev}/uploads`)
    .set(t.as(owner))
    .send({ albumId: albums[0]!.id, filename: 'DSC_1.jpg', size: 2000, contentType: 'image/jpeg' })
    .expect(201);
  await t
    .http()
    .post(`/uploads/${up.body.photoId}/complete`)
    .set(t.as(owner))
    .send({ uploadId: up.body.uploadId, parts: [{ PartNumber: 1, ETag: 'e' }] })
    .expect(201);
  readyPhoto = up.body.photoId;
  await raw
    .update(photos)
    // One stored value is not a colour: the API must never pass it on.
    .set({ status: 'ready', width: 3000, height: 2000, colors: ['#f0a01e', 'url(x)', '#0a5a50'] })
    .where(eq(photos.id, readyPhoto));
  await t
    .http()
    .post(`/events/${ev}/uploads`)
    .set(t.as(owner))
    .send({ albumId: albums[0]!.id, filename: 'DSC_2.jpg', size: 2000, contentType: 'image/jpeg' })
    .expect(201);
});
afterAll(() => t?.app.close());

describe('gallery: signed URLs', () => {
  it('ready photos come with short-lived thumb/web URLs; others do not', async () => {
    const r = await t.http().get(`/albums/${albums[0]!.id}/photos`).set(t.as(guest)).expect(200);
    const ready = r.body.photos.find((p: { id: string }) => p.id === readyPhoto);
    expect(ready.thumbUrl).toMatch(new RegExp(`tenants/${ws}/events/${ev}/thumb/.+\\.webp`));
    expect(ready.webUrl).toMatch(/\/web\/.+\.webp/);
    expect(ready).not.toHaveProperty('objectKey');
    // Main colours for the photo-matched theme: strict #rrggbb only.
    expect(ready.colors).toEqual(['#f0a01e', '#0a5a50']);
    // Guests don't see photos still uploading/processing? They see the tile but no URLs.
    expect(r.body.photos.filter((p: { thumbUrl: string | null }) => !p.thumbUrl)).toHaveLength(1);
  });

  it('a guest limited to one album cannot list the others; outsiders see nothing', async () => {
    await t.http().get(`/albums/${albums[1]!.id}/photos`).set(t.as(guest)).expect(404);
    await t.http().get(`/albums/${albums[1]!.id}/photos`).set(t.as(guestDl)).expect(200);
    await t.http().get(`/albums/${albums[0]!.id}/photos`).set(t.as(outsider)).expect(404);
    const evGuest = await t.http().get(`/events/${ev}`).set(t.as(guest)).expect(200);
    expect(evGuest.body.albums.map((a: { id: string }) => a.id)).toEqual([albums[0]!.id]);
    expect(evGuest.body.quota).toBeNull();
  });
});

describe('gallery: downloads by role', () => {
  const dl = (who: object) =>
    t
      .http()
      .get(`/photos/${readyPhoto}/download`)
      .set(t.as(who as never));
  it('owner, staff and host get the original', async () => {
    for (const who of [owner, staff, host]) {
      const r = await dl(who).expect(200);
      expect(r.body.quality).toBe('original');
      expect(r.body.url).toContain('/original/');
    }
  });
  it('guest without permission gets 403; guest with permission gets web size only', async () => {
    await dl(guest).expect(403);
    const r = await dl(guestDl).expect(200);
    expect(r.body).toMatchObject({ quality: 'web' });
    expect(r.body.url).toContain('/web/');
    expect(r.body.url).not.toContain('/original/');
  });
  it('outsiders get 404', async () => {
    await dl(outsider).expect(404);
  });
});

describe('décor', () => {
  it('a new theme starts from the event type preset; staff and hosts can restyle it', async () => {
    const r = await t
      .http()
      .put(`/events/${ev}/theme`)
      .set(t.as(staff))
      .send({ intervalSec: 10 })
      .expect(200);
    expect(r.body.theme).toMatchObject({ preset: 'royal', accent: '#c9a45c', intervalSec: 10 });
    const h = await t
      .http()
      .put(`/events/${ev}/theme`)
      .set(t.as(host))
      .send({ preset: 'floral' })
      .expect(200);
    expect(h.body.theme).toMatchObject({
      preset: 'floral',
      font: 'serif_italic',
      overlayMode: 'light',
    });
  });
  it('guests and outsiders cannot change décor', async () => {
    await t
      .http()
      .put(`/events/${ev}/theme`)
      .set(t.as(guestDl))
      .send({ preset: 'party' })
      .expect(403);
    await t
      .http()
      .put(`/events/${ev}/theme`)
      .set(t.as(outsider))
      .send({ preset: 'party' })
      .expect(404);
    await t
      .http()
      .put(`/events/${ev}/theme`)
      .set(t.as(staff))
      .send({ intervalSec: 30 })
      .expect(400);
  });

  const startDecor = (who: object, body: object) =>
    t
      .http()
      .post(`/events/${ev}/decor/uploads`)
      .set(t.as(who as never))
      .send(body);
  const finish = async (who: object, r: { body: { mediaId: string; uploadId: string } }) =>
    t
      .http()
      .post(`/decor-uploads/${r.body.mediaId}/complete`)
      .set(t.as(who as never))
      .send({ uploadId: r.body.uploadId, parts: [{ PartNumber: 1, ETag: 'e' }] });

  it('uploads décor directly to storage and queues processing', async () => {
    const r = await startDecor(host, {
      kind: 'image',
      filename: 'bg.jpg',
      size: 5000,
      contentType: 'image/jpeg',
    }).expect(201);
    t.storage.nextSize = 4000;
    expect((await finish(host, r)).status).toBe(201);
    expect(t.queue.jobs.at(-1)).toMatchObject({
      queue: 'decor-process',
      data: { mediaId: r.body.mediaId },
    });
  });

  it('enforces type and size per kind', async () => {
    await startDecor(staff, {
      kind: 'image',
      filename: 'x.mp4',
      size: 5000,
      contentType: 'video/mp4',
    }).expect(400);
    await startDecor(staff, {
      kind: 'video',
      filename: 'x.mp4',
      size: 300 * 1024 * 1024,
      contentType: 'video/mp4',
    }).expect(400);
    await startDecor(staff, {
      kind: 'audio',
      filename: 'x.exe',
      size: 5000,
      contentType: 'application/x-msdownload',
    }).expect(400);
  });

  it('caps décor at 10 items per theme', async () => {
    for (let i = 0; i < 9; i++)
      await startDecor(staff, {
        kind: 'image',
        filename: `b${i}.jpg`,
        size: 1000,
        contentType: 'image/jpeg',
      }).expect(201);
    const r = await startDecor(staff, {
      kind: 'image',
      filename: 'b10.jpg',
      size: 1000,
      contentType: 'image/jpeg',
    }).expect(400);
    expect(r.body.message).toMatch(/Up to 10/);
  });

  it('only décor beyond the 500 MB free allowance counts toward quota', async () => {
    // Fresh event; workspace quota is 1 MB in tests, so any overage is refused.
    const ev2 = (
      await t
        .http()
        .post(`/workspaces/${ws}/events`)
        .set(t.as(owner))
        .send({ type: 'birthday', title: 'Decor quota' })
        .expect(201)
    ).body.id;
    const big = {
      kind: 'video',
      filename: 'v.mp4',
      size: 190 * 1024 * 1024,
      contentType: 'video/mp4',
    };
    for (let i = 0; i < 2; i++)
      await t.http().post(`/events/${ev2}/decor/uploads`).set(t.as(owner)).send(big).expect(201);
    const r = await t
      .http()
      .post(`/events/${ev2}/decor/uploads`)
      .set(t.as(owner))
      .send(big)
      .expect(413);
    expect(r.body.code).toBe('quota_exceeded');
  });

  it('music: a new track replaces the old one', async () => {
    const a1 = await startDecor(host, {
      kind: 'audio',
      filename: 'one.mp3',
      size: 3000,
      contentType: 'audio/mpeg',
    }).expect(201);
    expect((await finish(host, a1)).status).toBe(201);
    const a2 = await startDecor(host, {
      kind: 'audio',
      filename: 'two.mp3',
      size: 3000,
      contentType: 'audio/mpeg',
    }).expect(201);
    expect((await finish(host, a2)).status).toBe(201);
    const [old] = await raw
      .select({ deletedAt: themeMedia.deletedAt })
      .from(themeMedia)
      .where(eq(themeMedia.id, a1.body.mediaId));
    expect(old!.deletedAt).not.toBeNull();
    const th = await t.http().get(`/events/${ev}/theme`).set(t.as(host)).expect(200);
    expect(th.body.theme.musicMediaId).toBe(a2.body.mediaId);
    expect(th.body.theme.musicEnabled).toBe(false); // off by default
  });

  it('guests only ever see READY décor with signed URLs, and never filenames', async () => {
    const [m] = await raw
      .select({ id: themeMedia.id })
      .from(themeMedia)
      .where(eq(themeMedia.filename, 'bg.jpg'));
    await raw.update(themeMedia).set({ status: 'ready' }).where(eq(themeMedia.id, m!.id));
    const r = await t.http().get(`/events/${ev}/theme`).set(t.as(guest)).expect(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ id: m!.id, filename: null });
    expect(r.body.items[0].url).toMatch(/\/decor\/.+\.webp/);
    expect(r.body.canManage).toBe(false);
    expect(r.body.usage).toBeNull();
  });

  it('album overrides stay private to people who can see that album', async () => {
    await t
      .http()
      .put(`/events/${ev}/theme`)
      .set(t.as(staff))
      .send({ albumId: albums[2]!.id, preset: 'party' })
      .expect(200);
    await t.http().get(`/events/${ev}/theme?albumId=${albums[2]!.id}`).set(t.as(guest)).expect(404);
    const ok = await t
      .http()
      .get(`/events/${ev}/theme?albumId=${albums[2]!.id}`)
      .set(t.as(guestDl))
      .expect(200);
    expect(ok.body.theme.preset).toBe('party');
    // An album without an override inherits the event theme.
    const inh = await t
      .http()
      .get(`/events/${ev}/theme?albumId=${albums[0]!.id}`)
      .set(t.as(guest))
      .expect(200);
    expect(inh.body).toMatchObject({ inherited: true, theme: { preset: 'floral' } });
  });

  it('removing an album override falls back to the event theme', async () => {
    await t
      .http()
      .delete(`/events/${ev}/albums/${albums[2]!.id}/theme`)
      .set(t.as(host))
      .expect(204);
    const r = await t
      .http()
      .get(`/events/${ev}/theme?albumId=${albums[2]!.id}`)
      .set(t.as(guestDl))
      .expect(200);
    expect(r.body).toMatchObject({ inherited: true, theme: { preset: 'floral' } });
  });

  it('managers can remove décor; guests cannot', async () => {
    const [m] = await raw
      .select({ id: themeMedia.id })
      .from(themeMedia)
      .where(eq(themeMedia.filename, 'bg.jpg'));
    await t.http().delete(`/decor/${m!.id}`).set(t.as(guestDl)).expect(403);
    await t.http().delete(`/decor/${m!.id}`).set(t.as(host)).expect(204);
    const r = await t.http().get(`/events/${ev}/theme`).set(t.as(guest)).expect(200);
    expect(r.body.items).toHaveLength(0);
  });
});
