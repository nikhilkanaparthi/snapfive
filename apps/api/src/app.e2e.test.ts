/**
 * End-to-end API tests: real AppModule, real guards, real migrations + RLS on
 * an in-memory Postgres (PGlite). Only Firebase token verification is faked.
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { auditLog } from '@snap5/db';
import { eq } from '@snap5/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module';
import { FirebaseService } from './auth/firebase.service';
import { ENV } from './config/env';
import { DbService } from './db/db.module';
import { FakeFirebase } from './test/fake-firebase';

let app: INestApplication;
const fb = new FakeFirebase();
const http = () => request(app.getHttpServer());
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// People
const owner = { uid: 'fb-owner', phone: '+919800000001', name: 'Arjun' };
const staff = { uid: 'fb-staff', phone: '+919800000002', name: 'Priya' };
const editor = { uid: 'fb-editor', email: 'editor@lumen.in' };
const stranger = { uid: 'fb-stranger', phone: '+919800000009' };
const rival = { uid: 'fb-rival', phone: '+919800000005' };

let studioId: string;
let rivalStudioId: string;

beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: 'pglite:memory',
    WEB_ORIGIN: 'http://localhost:3000',
    FIREBASE_PROJECT_ID: 'demo-snap5',
  });
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(FirebaseService)
    .useValue(fb)
    .compile();
  app = mod.createNestApplication();
  await app.init();
});
afterAll(() => app?.close());

describe('authentication', () => {
  it('rejects missing and forged tokens', async () => {
    await http().get('/me').expect(401);
    await http()
      .get('/me')
      .set(auth('x'.repeat(40)))
      .expect(401);
    await http().get('/health').expect(200);
  });

  it('creates the user on first sign-in and returns no workspaces yet', async () => {
    const res = await http()
      .get('/me')
      .set(auth(fb.issue(owner)))
      .expect(200);
    expect(res.body.user.phone).toBe(owner.phone);
    expect(res.body.workspaces).toEqual([]);
    expect(res.body.sharedEvents).toEqual([]);
  });
});

describe('workspace sign-up', () => {
  it('creates a studio with the caller as owner', async () => {
    const res = await http()
      .post('/workspaces')
      .set(auth(fb.issue(owner)))
      .send({ type: 'studio', name: 'Lumen Studio', phone: '+919800000001', city: 'Jaipur' })
      .expect(201);
    expect(res.body).toMatchObject({ type: 'studio', name: 'Lumen Studio', role: 'owner' });
    studioId = res.body.id;
    const me = await http()
      .get('/me')
      .set(auth(fb.issue(owner)))
      .expect(200);
    expect(me.body.workspaces).toEqual([
      { id: studioId, type: 'studio', name: 'Lumen Studio', role: 'owner' },
    ]);
  });

  it('rejects unknown fields (no mass assignment of owner or ids)', async () => {
    await http()
      .post('/workspaces')
      .set(auth(fb.issue(stranger)))
      .send({
        type: 'studio',
        name: 'X',
        phone: '+919800000009',
        ownerUserId: '00000000-0000-4000-8000-000000000001',
      })
      .expect(400);
  });

  it('allows only one personal account per person', async () => {
    const body = { type: 'personal', name: 'Arjun', phone: '+919800000001' };
    await http()
      .post('/workspaces')
      .set(auth(fb.issue(owner)))
      .send(body)
      .expect(201);
    const res = await http()
      .post('/workspaces')
      .set(auth(fb.issue(owner)))
      .send(body)
      .expect(409);
    expect(res.body.message).toMatch(/already have a personal account/);
  });

  it('other people cannot read the studio; bad ids are 404', async () => {
    const r = await http()
      .post('/workspaces')
      .set(auth(fb.issue(rival)))
      .send({ type: 'studio', name: 'Rival Studio', phone: '+919800000005' })
      .expect(201);
    rivalStudioId = r.body.id;
    await http()
      .get(`/workspaces/${studioId}`)
      .set(auth(fb.issue(rival)))
      .expect(404);
    await http()
      .get(`/workspaces/${studioId}/team`)
      .set(auth(fb.issue(stranger)))
      .expect(404);
    await http()
      .get(`/workspaces/not-a-uuid`)
      .set(auth(fb.issue(owner)))
      .expect(404);
  });
});

describe('private beta gate', () => {
  it('only allow-listed people can create workspaces; invitees are unaffected', async () => {
    const env = app.get<{ BETA_ALLOWLIST?: string }>(ENV);
    env.BETA_ALLOWLIST = '+919800000077, Beta@Lumen.in';
    try {
      const r = await http()
        .post('/workspaces')
        .set(auth(fb.issue({ uid: 'fb-nobeta', phone: '+919800000076' })))
        .send({ type: 'personal', name: 'Not Yet', phone: '+919800000076' })
        .expect(403);
      expect(r.body.code).toBe('beta_closed');
      await http()
        .post('/workspaces')
        .set(auth(fb.issue({ uid: 'fb-beta', email: 'beta@lumen.in' })))
        .send({ type: 'personal', name: 'Beta Tester', phone: '+919800000075' })
        .expect(201);
    } finally {
      env.BETA_ALLOWLIST = undefined;
    }
  });
});

describe('studio staff', () => {
  let phoneInviteLink: string;

  it('adding staff requires a recent sign-in (step-up)', async () => {
    const stale = fb.issue({ ...owner, signedInAgo: 600 });
    const res = await http()
      .post(`/workspaces/${studioId}/staff-invites`)
      .set(auth(stale))
      .send({ phone: staff.phone })
      .expect(401);
    expect(res.body).toMatchObject({ code: 'recent_auth_required', provider: 'phone' });
  });

  it('owner invites by phone; the token only appears in the link fragment', async () => {
    const res = await http()
      .post(`/workspaces/${studioId}/staff-invites`)
      .set(auth(fb.issue(owner)))
      .send({ phone: staff.phone })
      .expect(201);
    expect(res.body.link).toMatch(/^http:\/\/localhost:3000\/join\/staff#token=[A-Za-z0-9_-]{43}$/);
    phoneInviteLink = res.body.link;
  });

  it('a rival owner cannot invite into this studio', async () => {
    await http()
      .post(`/workspaces/${studioId}/staff-invites`)
      .set(auth(fb.issue(rival)))
      .send({ phone: '+919800000005' })
      .expect(404);
  });

  it('personal accounts cannot have staff', async () => {
    const me = await http()
      .get('/me')
      .set(auth(fb.issue(owner)))
      .expect(200);
    const personal = me.body.workspaces.find((w: { type: string }) => w.type === 'personal');
    await http()
      .post(`/workspaces/${personal.id}/staff-invites`)
      .set(auth(fb.issue(owner)))
      .send({ phone: staff.phone })
      .expect(403);
  });

  const tokenOf = (link: string) => link.split('#token=')[1]!;

  it('only the invited phone can accept', async () => {
    const token = tokenOf(phoneInviteLink);
    await http()
      .post('/staff-invites/accept')
      .set(auth(fb.issue(stranger)))
      .send({ token })
      .expect(400);
    const ok = await http()
      .post('/staff-invites/accept')
      .set(auth(fb.issue(staff)))
      .send({ token })
      .expect(201);
    expect(ok.body).toEqual({ workspaceId: studioId });
  });

  it('invite links are single-use', async () => {
    await http()
      .post('/staff-invites/accept')
      .set(auth(fb.issue(staff)))
      .send({ token: tokenOf(phoneInviteLink) })
      .expect(400);
  });

  it('an unverified email cannot claim an email invite', async () => {
    const inv = await http()
      .post(`/workspaces/${studioId}/staff-invites`)
      .set(auth(fb.issue(owner)))
      .send({ email: editor.email })
      .expect(201);
    const token = tokenOf(inv.body.link);
    await http()
      .post('/staff-invites/accept')
      .set(auth(fb.issue({ uid: 'fb-impostor', email: editor.email, emailVerified: false })))
      .send({ token })
      .expect(400);
    await http()
      .post('/staff-invites/accept')
      .set(auth(fb.issue(editor)))
      .send({ token })
      .expect(201);
  });

  it('staff see the team with masked contacts, owner sees full', async () => {
    const asStaff = await http()
      .get(`/workspaces/${studioId}/team`)
      .set(auth(fb.issue(staff)))
      .expect(200);
    expect(asStaff.body.viewerRole).toBe('studio_staff');
    expect(asStaff.body.invites).toEqual([]);
    const ownerRow = asStaff.body.members.find((m: { role: string }) => m.role === 'owner');
    expect(ownerRow.phone).toContain('•');
    const asOwner = await http()
      .get(`/workspaces/${studioId}/team`)
      .set(auth(fb.issue(owner)))
      .expect(200);
    expect(asOwner.body.members.map((m: { name: string | null }) => m.name)).toEqual(
      expect.arrayContaining(['Arjun', 'Priya']),
    );
    expect(asOwner.body.members.find((m: { role: string }) => m.role === 'owner').phone).toBe(
      owner.phone,
    );
  });

  it('staff cannot invite staff or remove anyone', async () => {
    await http()
      .post(`/workspaces/${studioId}/staff-invites`)
      .set(auth(fb.issue(staff)))
      .send({ phone: '+919800000007' })
      .expect(403);
    const me = await http()
      .get('/me')
      .set(auth(fb.issue(owner)))
      .expect(200);
    await http()
      .delete(`/workspaces/${studioId}/members/${me.body.user.id}`)
      .set(auth(fb.issue(staff)))
      .expect(403);
  });

  it('the owner cannot remove themselves', async () => {
    const me = await http()
      .get('/me')
      .set(auth(fb.issue(owner)))
      .expect(200);
    await http()
      .delete(`/workspaces/${studioId}/members/${me.body.user.id}`)
      .set(auth(fb.issue(owner)))
      .expect(400);
  });

  it('removing staff cuts access on the very next request', async () => {
    const staffMe = await http()
      .get('/me')
      .set(auth(fb.issue(staff)))
      .expect(200);
    await http()
      .get(`/workspaces/${studioId}`)
      .set(auth(fb.issue(staff)))
      .expect(200);
    await http()
      .delete(`/workspaces/${studioId}/members/${staffMe.body.user.id}`)
      .set(auth(fb.issue(owner)))
      .expect(204);
    await http()
      .get(`/workspaces/${studioId}`)
      .set(auth(fb.issue(staff)))
      .expect(404);
    const after = await http()
      .get('/me')
      .set(auth(fb.issue(staff)))
      .expect(200);
    expect(after.body.workspaces).toEqual([]);
  });

  it('a rival owner cannot remove our staff', async () => {
    const editorMe = await http()
      .get('/me')
      .set(auth(fb.issue(editor)))
      .expect(200);
    await http()
      .delete(`/workspaces/${studioId}/members/${editorMe.body.user.id}`)
      .set(auth(fb.issue(rival)))
      .expect(404);
    expect(rivalStudioId).toBeTruthy();
  });

  it('owner can revoke a pending invite', async () => {
    const inv = await http()
      .post(`/workspaces/${studioId}/staff-invites`)
      .set(auth(fb.issue(owner)))
      .send({ phone: '+919800000008' })
      .expect(201);
    await http()
      .delete(`/workspaces/${studioId}/staff-invites/${inv.body.id}`)
      .set(auth(fb.issue(owner)))
      .expect(204);
    await http()
      .post('/staff-invites/accept')
      .set(auth(fb.issue({ uid: 'fb-8', phone: '+919800000008' })))
      .send({ token: tokenOf(inv.body.link) })
      .expect(400);
  });

  it('every staff change is audit-logged', async () => {
    const me = await http()
      .get('/me')
      .set(auth(fb.issue(owner)))
      .expect(200);
    const rows = await app
      .get(DbService)
      .asUser(me.body.user.id, (tx) =>
        tx
          .select({ action: auditLog.action })
          .from(auditLog)
          .where(eq(auditLog.workspaceId, studioId)),
      );
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining([
        'workspace.create',
        'staff.invite',
        'staff.join',
        'staff.remove',
        'staff.invite_revoke',
      ]),
    );
  });
});

describe('rate limiting', () => {
  it('throttles invite acceptance attempts', async () => {
    const t = fb.issue({ uid: 'fb-brute', phone: '+919800000010' });
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await http()
        .post('/staff-invites/accept')
        .set(auth(t))
        .send({ token: 'a'.repeat(43) });
      codes.push(r.status);
    }
    expect(codes).toContain(429);
  });
});
