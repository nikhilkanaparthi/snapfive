/** Sprint 4 end-to-end: invites, members, groups, revocation, audit. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './test/test-app';

let t: TestApp;
const owner = { uid: 'mo', phone: '+919830000001', name: 'Arjun' };
const staff = { uid: 'ms', phone: '+919830000002' };
const host = { uid: 'mh', phone: '+919830000003', name: 'Riya' };
const guest = { uid: 'mg', phone: '+919830000004', name: 'Meera' };
const emailGuest = { uid: 'me', email: 'uncle@family.in' };
const stranger = { uid: 'mx', phone: '+919830000009' };
const solo = { uid: 'mp', phone: '+919830000008' };
let ws: string;
let ev: string;
let albums: { id: string; name: string }[];
const tokenOf = (link: string) => link.split('#token=')[1]!;
const acceptAs = (who: object, link: string) =>
  t
    .http()
    .post('/invites/accept')
    .set(t.as(who as never))
    .send({ token: tokenOf(link) });

beforeAll(async () => {
  t = await createTestApp();
  ws = (
    await t
      .http()
      .post('/workspaces')
      .set(t.as(owner))
      .send({ type: 'studio', name: 'Lumen', phone: owner.phone })
      .expect(201)
  ).body.id;
  const si = await t
    .http()
    .post(`/workspaces/${ws}/staff-invites`)
    .set(t.as(owner))
    .send({ phone: staff.phone })
    .expect(201);
  await t
    .http()
    .post('/staff-invites/accept')
    .set(t.as(staff))
    .send({ token: tokenOf(si.body.link) })
    .expect(201);
  ev = (
    await t
      .http()
      .post(`/workspaces/${ws}/events`)
      .set(t.as(owner))
      .send({ type: 'wedding', title: 'Riya & Kabir' })
      .expect(201)
  ).body.id;
  albums = (await t.http().get(`/events/${ev}`).set(t.as(owner)).expect(200)).body.albums;
});
afterAll(() => t?.app.close());

describe('inviting', () => {
  let hostLink: string;
  it('staff invites the client as host over WhatsApp; a notify job is queued', async () => {
    const r = await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(staff))
      .send({ role: 'host', phone: host.phone })
      .expect(201);
    expect(r.body).toMatchObject({ channel: 'whatsapp', target: host.phone });
    hostLink = r.body.link;
    const job = t.queue.jobs.at(-1)!;
    expect(job).toMatchObject({
      queue: 'notify',
      name: 'event-invite',
      data: { channel: 'whatsapp', to: host.phone, audience: 'studio' },
    });
    expect((job.data as { vars: { link: string } }).vars.link).toBe(hostLink);
  });
  it('only the invited number can join', async () => {
    await acceptAs(stranger, hostLink).expect(400);
    const r = await acceptAs(host, hostLink).expect(201);
    expect(r.body).toEqual({ eventId: ev });
    const me = await t.http().get('/me').set(t.as(host)).expect(200);
    expect(me.body.sharedEvents).toEqual([
      expect.objectContaining({ id: ev, role: 'host', by: 'Lumen', byType: 'studio' }),
    ]);
  });
  it('a host can invite guests but never staff', async () => {
    await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(host))
      .send({ role: 'studio_staff', phone: guest.phone })
      .expect(400);
    const r = await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(host))
      .send({ role: 'viewer', phone: guest.phone, albumIds: [albums[0]!.id] })
      .expect(201);
    await acceptAs(guest, r.body.link).expect(201);
    const g = await t.http().get(`/events/${ev}`).set(t.as(guest)).expect(200);
    expect(g.body.albums.map((a: { id: string }) => a.id)).toEqual([albums[0]!.id]);
    expect(g.body.permissions['member.invite']).toBe(false);
  });
  it('guests cannot invite anyone or see the people list', async () => {
    await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(guest))
      .send({ role: 'viewer', phone: stranger.phone })
      .expect(403);
    await t.http().get(`/events/${ev}/people`).set(t.as(guest)).expect(403);
    await t.http().get(`/events/${ev}/people`).set(t.as(stranger)).expect(404);
  });
  it('rejects albums or groups from elsewhere, and mismatched channels', async () => {
    const other = (
      await t
        .http()
        .post(`/workspaces/${ws}/events`)
        .set(t.as(owner))
        .send({ type: 'custom', title: 'Other' })
        .expect(201)
    ).body.id;
    const otherAlbum = (await t.http().get(`/events/${other}`).set(t.as(owner)).expect(200)).body
      .albums[0].id;
    await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(owner))
      .send({ role: 'viewer', phone: stranger.phone, albumIds: [otherAlbum] })
      .expect(400);
    await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(owner))
      .send({ role: 'viewer', email: 'a@b.in', channel: 'sms' })
      .expect(400);
  });
  it('a revoked invite cannot be used; "link" invites send nothing', async () => {
    const before = t.queue.jobs.length;
    const r = await t
      .http()
      .post(`/events/${ev}/invites`)
      .set(t.as(owner))
      .send({ role: 'viewer', phone: stranger.phone, channel: 'link' })
      .expect(201);
    expect(t.queue.jobs.length).toBe(before);
    await t.http().delete(`/events/${ev}/invites/${r.body.id}`).set(t.as(host)).expect(204);
    await acceptAs(stranger, r.body.link).expect(400);
  });
  it('personal accounts can invite guests but not hosts', async () => {
    const pws = (
      await t
        .http()
        .post('/workspaces')
        .set(t.as(solo))
        .send({ type: 'personal', name: 'Asha', phone: solo.phone })
        .expect(201)
    ).body.id;
    const pev = (
      await t
        .http()
        .post(`/workspaces/${pws}/events`)
        .set(t.as(solo))
        .send({ type: 'birthday', title: 'Aarav 5' })
        .expect(201)
    ).body.id;
    await t
      .http()
      .post(`/events/${pev}/invites`)
      .set(t.as(solo))
      .send({ role: 'host', phone: stranger.phone })
      .expect(403);
    const r = await t
      .http()
      .post(`/events/${pev}/invites`)
      .set(t.as(solo))
      .send({ role: 'viewer', email: emailGuest.email })
      .expect(201);
    expect(t.queue.jobs.at(-1)).toMatchObject({ data: { channel: 'email', audience: 'personal' } });
    await acceptAs(emailGuest, r.body.link).expect(201);
  });
});

describe('people, groups and revocation', () => {
  it('hosts see contacts masked; the team sees them in full', async () => {
    const asHost = await t.http().get(`/events/${ev}/people`).set(t.as(host)).expect(200);
    const g = asHost.body.members.find((m: { name: string }) => m.name === 'Meera');
    expect(g.phone).toContain('•');
    expect(asHost.body.assignableRoles).toEqual(['host', 'viewer']);
    const asOwner = await t.http().get(`/events/${ev}/people`).set(t.as(owner)).expect(200);
    expect(asOwner.body.members.find((m: { name: string }) => m.name === 'Meera').phone).toBe(
      guest.phone,
    );
  });
  it('a group gives its guests exactly its albums', async () => {
    const r = await t
      .http()
      .post(`/events/${ev}/groups`)
      .set(t.as(host))
      .send({ name: "Bride's family", albumIds: [albums[1]!.id, albums[2]!.id] })
      .expect(201);
    const group = r.body.groups[0];
    const meera = r.body.members.find((m: { name: string }) => m.name === 'Meera');
    await t
      .http()
      .patch(`/events/${ev}/members/${meera.memberId}`)
      .set(t.as(host))
      .send({ groupId: group.id, albumIds: [] })
      .expect(200);
    const g = await t.http().get(`/events/${ev}`).set(t.as(guest)).expect(200);
    expect(g.body.albums.map((a: { id: string }) => a.id)).toEqual([albums[1]!.id, albums[2]!.id]);
  });
  it('switching a guest to all albums and enabling downloads takes effect at once', async () => {
    const p = await t.http().get(`/events/${ev}/people`).set(t.as(owner)).expect(200);
    const meera = p.body.members.find((m: { name: string }) => m.name === 'Meera');
    await t
      .http()
      .patch(`/events/${ev}/members/${meera.memberId}`)
      .set(t.as(owner))
      .send({ albumAccess: 'all', canDownload: true })
      .expect(200);
    const g = await t.http().get(`/events/${ev}`).set(t.as(guest)).expect(200);
    expect(g.body.albums).toHaveLength(5);
    expect(g.body.permissions['photo.download']).toBe(true);
    expect(g.body.permissions['photo.download_original']).toBe(false);
  });
  it('a host cannot promote anyone to staff, nor demote themselves', async () => {
    const p = await t.http().get(`/events/${ev}/people`).set(t.as(host)).expect(200);
    const me = p.body.members.find((m: { isYou: boolean }) => m.isYou);
    await t
      .http()
      .patch(`/events/${ev}/members/${me.memberId}`)
      .set(t.as(host))
      .send({ role: 'viewer' })
      .expect(400);
    await t
      .http()
      .patch(`/events/${ev}/members/${me.memberId}`)
      .set(t.as(host))
      .send({ role: 'studio_staff' })
      .expect(400);
  });
  it('revoking a guest ends their access on the next request', async () => {
    const p = await t.http().get(`/events/${ev}/people`).set(t.as(host)).expect(200);
    const meera = p.body.members.find((m: { name: string }) => m.name === 'Meera');
    await t.http().get(`/albums/${albums[0]!.id}/photos`).set(t.as(guest)).expect(200);
    await t.http().delete(`/events/${ev}/members/${meera.memberId}`).set(t.as(host)).expect(204);
    await t.http().get(`/events/${ev}`).set(t.as(guest)).expect(404);
    await t.http().get(`/albums/${albums[0]!.id}/photos`).set(t.as(guest)).expect(404);
    expect((await t.http().get('/me').set(t.as(guest)).expect(200)).body.sharedEvents).toEqual([]);
  });
});

describe('activity log', () => {
  it('owner sees the trail; staff and hosts cannot', async () => {
    const r = await t.http().get(`/workspaces/${ws}/audit`).set(t.as(owner)).expect(200);
    const actions = r.body.map((x: { action: string }) => x.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'member.invite',
        'member.join',
        'member.update',
        'member.revoke',
        'group.create',
        'invite.revoke',
      ]),
    );
    await t.http().get(`/workspaces/${ws}/audit`).set(t.as(staff)).expect(403);
    await t.http().get(`/workspaces/${ws}/audit`).set(t.as(host)).expect(404);
  });
});
