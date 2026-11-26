/**
 * Security rule #10: cross-tenant, role, invite and revocation tests.
 * These run against real Postgres (PGlite) with the real migrations, as the
 * real app role. If any of these fail, CI fails.
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestDb } from './test/harness';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Users
const OWNER_A = id(1); // studio A owner
const STAFF_A = id(2); // studio A staff
const HOST_A = id(3); // client (host) of event A1
const GUEST_ALL = id(4); // viewer, all albums
const GUEST_SEL = id(5); // viewer, only album "Haldi"
const REVOKED = id(6); // viewer whose access was revoked
const OWNER_B = id(7); // studio B owner
const STRANGER = id(8);

// Tenants & content
const WS_A = id(100);
const WS_B = id(101);
const EV_A1 = id(200);
const EV_B1 = id(201);
const ALB_HALDI = id(300);
const ALB_WEDDING = id(301);
const ALB_B = id(302);
const PH_HALDI = id(400);
const PH_WEDDING = id(401);
const PH_B = id(402);

let pg: PGlite;

beforeAll(async () => {
  pg = await createTestDb();
  // Seed as owner (bypasses RLS, like the migration/seed role would).
  const users = [OWNER_A, STAFF_A, HOST_A, GUEST_ALL, GUEST_SEL, REVOKED, OWNER_B, STRANGER];
  for (const u of users)
    await pg.query(`insert into users (id, firebase_uid) values ($1, $2)`, [u, `fb-${u}`]);
  await pg.exec(`
    insert into workspaces (id, type, name, owner_user_id) values
      ('${WS_A}', 'studio', 'Studio A', '${OWNER_A}'),
      ('${WS_B}', 'studio', 'Studio B', '${OWNER_B}');
    insert into workspace_members (workspace_id, user_id, role) values
      ('${WS_A}', '${OWNER_A}', 'owner'), ('${WS_A}', '${STAFF_A}', 'studio_staff'),
      ('${WS_B}', '${OWNER_B}', 'owner');
    insert into events (id, workspace_id, type, title, created_by) values
      ('${EV_A1}', '${WS_A}', 'wedding', 'Riya & Kabir', '${OWNER_A}'),
      ('${EV_B1}', '${WS_B}', 'corporate', 'Offsite', '${OWNER_B}');
    insert into albums (id, event_id, workspace_id, name) values
      ('${ALB_HALDI}', '${EV_A1}', '${WS_A}', 'Haldi'),
      ('${ALB_WEDDING}', '${EV_A1}', '${WS_A}', 'Wedding'),
      ('${ALB_B}', '${EV_B1}', '${WS_B}', 'Keynote');
    insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by) values
      ('${PH_HALDI}', '${WS_A}', '${EV_A1}', '${ALB_HALDI}', 1000, '${OWNER_A}'),
      ('${PH_WEDDING}', '${WS_A}', '${EV_A1}', '${ALB_WEDDING}', 1000, '${OWNER_A}'),
      ('${PH_B}', '${WS_B}', '${EV_B1}', '${ALB_B}', 1000, '${OWNER_B}');
    insert into event_members (id, event_id, workspace_id, user_id, role, album_access, revoked_at) values
      ('${id(500)}', '${EV_A1}', '${WS_A}', '${HOST_A}', 'host', 'all', null),
      ('${id(501)}', '${EV_A1}', '${WS_A}', '${GUEST_ALL}', 'viewer', 'all', null),
      ('${id(502)}', '${EV_A1}', '${WS_A}', '${GUEST_SEL}', 'viewer', 'selected', null),
      ('${id(503)}', '${EV_A1}', '${WS_A}', '${REVOKED}', 'viewer', 'all', now());
    insert into album_grants (event_member_id, album_id, workspace_id) values ('${id(502)}', '${ALB_HALDI}', '${WS_A}');
  `);
});

const photoIds = (userId: string | null) =>
  asUser(pg, userId, (q) => q.rows('select id from photos order by id')).then((r) =>
    r.map((x) => x.id),
  );

describe('cross-tenant isolation', () => {
  it('studio B owner cannot see any of studio A data', async () => {
    await asUser(pg, OWNER_B, async (q) => {
      expect(await q.rows('select id from workspaces')).toEqual([{ id: WS_B }]);
      expect((await q.rows('select id from events')).map((r) => r.id)).toEqual([EV_B1]);
      expect((await q.rows('select id from albums')).map((r) => r.id)).toEqual([ALB_B]);
    });
    expect(await photoIds(OWNER_B)).toEqual([PH_B]);
  });

  it('IDOR: fetching another tenant photo by id returns nothing', async () => {
    const rows = await asUser(pg, OWNER_B, (q) =>
      q.rows('select * from photos where id = $1', [PH_HALDI]),
    );
    expect(rows).toEqual([]);
  });

  it('cannot insert into another tenant (forged workspace_id)', async () => {
    await expect(
      asUser(pg, OWNER_B, (q) =>
        q.exec(`insert into albums (event_id, workspace_id, name) values ($1, $2, 'x')`, [
          EV_A1,
          WS_A,
        ]),
      ),
    ).rejects.toThrow();
    // Own workspace id but another tenant's event: blocked by tenant-consistency trigger.
    await expect(
      asUser(pg, OWNER_B, (q) =>
        q.exec(`insert into albums (event_id, workspace_id, name) values ($1, $2, 'x')`, [
          EV_A1,
          WS_B,
        ]),
      ),
    ).rejects.toThrow(/tenant mismatch/);
  });

  it('cannot update another tenant rows (silently matches zero rows)', async () => {
    const n = await asUser(pg, OWNER_B, (q) =>
      q.exec(`update events set title = 'pwned' where id = $1`, [EV_A1]),
    );
    expect(n).toBe(0);
  });

  it('no session context => nothing visible', async () => {
    expect(await photoIds(null)).toEqual([]);
    expect(await asUser(pg, null, (q) => q.rows('select id from workspaces'))).toEqual([]);
  });

  it('a stranger sees nothing', async () => {
    expect(await photoIds(STRANGER)).toEqual([]);
  });
});

describe('roles', () => {
  it('staff and host see every album of their event', async () => {
    expect(await photoIds(STAFF_A)).toEqual([PH_HALDI, PH_WEDDING]);
    expect(await photoIds(HOST_A)).toEqual([PH_HALDI, PH_WEDDING]);
  });

  it('guest with selected albums sees only granted albums', async () => {
    expect(await photoIds(GUEST_ALL)).toEqual([PH_HALDI, PH_WEDDING]);
    expect(await photoIds(GUEST_SEL)).toEqual([PH_HALDI]);
  });

  it('guest sees branding (workspace name) but not studio members or clients', async () => {
    await asUser(pg, GUEST_ALL, async (q) => {
      expect(await q.rows('select name from workspaces')).toEqual([{ name: 'Studio A' }]);
      expect(await q.rows('select * from workspace_members')).toEqual([]);
      expect(await q.rows('select * from clients')).toEqual([]);
    });
  });

  it('host cannot add studio staff or owners, but can add viewers', async () => {
    const add = (role: string, user: string) =>
      asUser(pg, HOST_A, (q) =>
        q.exec(
          `insert into event_members (event_id, workspace_id, user_id, role) values ($1,$2,$3,$4)`,
          [EV_A1, WS_A, user, role],
        ),
      );
    await expect(add('studio_staff', STRANGER)).rejects.toThrow();
    await expect(add('owner', STRANGER)).rejects.toThrow();
    await expect(add('viewer', STRANGER)).resolves.toBe(1);
  });

  it('host cannot upload unless the event allows it', async () => {
    const upload = () =>
      asUser(pg, HOST_A, (q) =>
        q.exec(
          `insert into photos (workspace_id, event_id, album_id, original_bytes, uploaded_by) values ($1,$2,$3,1,$4)`,
          [WS_A, EV_A1, ALB_HALDI, HOST_A],
        ),
      );
    await expect(upload()).rejects.toThrow();
    await pg.query(`update events set host_can_upload = true where id = $1`, [EV_A1]);
    await expect(upload()).resolves.toBe(1);
    await pg.query(`update events set host_can_upload = false where id = $1`, [EV_A1]);
    await pg.query(`delete from photos where uploaded_by = $1`, [HOST_A]); // cleanup (as owner)
  });

  it('cannot forge uploaded_by / audit actor as someone else', async () => {
    await expect(
      asUser(pg, STAFF_A, (q) =>
        q.exec(
          `insert into photos (workspace_id, event_id, album_id, original_bytes, uploaded_by) values ($1,$2,$3,1,$4)`,
          [WS_A, EV_A1, ALB_HALDI, OWNER_A],
        ),
      ),
    ).rejects.toThrow();
    await expect(
      asUser(pg, STAFF_A, (q) =>
        q.exec(
          `insert into audit_log (workspace_id, actor_user_id, action, entity_type) values ($1,$2,'x','y')`,
          [WS_A, OWNER_A],
        ),
      ),
    ).rejects.toThrow();
  });
});

describe('owner-only delete, soft delete and trash', () => {
  it('app role can never hard-delete', async () => {
    await expect(
      asUser(pg, OWNER_A, (q) => q.exec('delete from photos where id = $1', [PH_WEDDING])),
    ).rejects.toThrow(/permission denied/);
  });

  it('staff cannot trash a photo; owner can, and only owner sees trash', async () => {
    await expect(
      asUser(pg, STAFF_A, (q) =>
        q.exec('update photos set deleted_at = now() where id = $1', [PH_WEDDING]),
      ),
    ).rejects.toThrow(/only the owner/);

    expect(
      await asUser(pg, OWNER_A, (q) =>
        q.exec('update photos set deleted_at = now() where id = $1', [PH_WEDDING]),
      ),
    ).toBe(1);
    expect(await photoIds(HOST_A)).toEqual([PH_HALDI]);
    expect(await photoIds(STAFF_A)).toEqual([PH_HALDI]);
    expect(await photoIds(OWNER_A)).toEqual([PH_HALDI, PH_WEDDING]);

    // restore
    await asUser(pg, OWNER_A, (q) =>
      q.exec('update photos set deleted_at = null where id = $1', [PH_WEDDING]),
    );
    expect(await photoIds(HOST_A)).toEqual([PH_HALDI, PH_WEDDING]);
  });

  it('audit log is append-only', async () => {
    await asUser(pg, OWNER_A, (q) =>
      q.exec(
        `insert into audit_log (workspace_id, actor_user_id, action, entity_type) values ($1,$2,'photo.delete','photo')`,
        [WS_A, OWNER_A],
      ),
    );
    await expect(
      asUser(pg, OWNER_A, (q) => q.exec(`update audit_log set action = 'x'`)),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(pg, OWNER_A, (q) => q.exec(`delete from audit_log`))).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('revocation', () => {
  it('a revoked member sees nothing', async () => {
    expect(await photoIds(REVOKED)).toEqual([]);
    expect(await asUser(pg, REVOKED, (q) => q.rows('select id from events'))).toEqual([]);
  });

  it('revoking access takes effect immediately', async () => {
    expect(await photoIds(GUEST_ALL)).toHaveLength(2);
    await asUser(pg, HOST_A, (q) =>
      q.exec(`update event_members set revoked_at = now() where user_id = $1 and event_id = $2`, [
        GUEST_ALL,
        EV_A1,
      ]),
    );
    expect(await photoIds(GUEST_ALL)).toEqual([]);
  });

  it('removed staff loses workspace access', async () => {
    await asUser(pg, OWNER_A, (q) =>
      q.exec(`update workspace_members set revoked_at = now() where user_id = $1`, [STAFF_A]),
    );
    expect(await photoIds(STAFF_A)).toEqual([]);
  });
});

describe('invites', () => {
  it('invites must be bound to exactly one identity and never grant owner', async () => {
    const ins = (role: string, email: string | null, phone: string | null) =>
      asUser(pg, OWNER_A, (q) =>
        q.exec(
          `insert into invites (workspace_id, event_id, role, token_hash, target_email, target_phone, expires_at, created_by)
           values ($1,$2,$3,$4,$5,$6, now() + interval '7 days', $7)`,
          [WS_A, EV_A1, role, `h-${Math.random()}`, email, phone, OWNER_A],
        ),
      );
    await expect(ins('viewer', null, null)).rejects.toThrow();
    await expect(ins('viewer', 'a@b.co', '+919876543210')).rejects.toThrow();
    await expect(ins('owner', 'a@b.co', null)).rejects.toThrow();
    await expect(ins('viewer', 'a@b.co', null)).resolves.toBe(1);
  });

  it('other tenants cannot read invites', async () => {
    expect(await asUser(pg, OWNER_B, (q) => q.rows('select * from invites'))).toEqual([]);
  });
});

describe('app.resolve_user / app.event_access', () => {
  it('creates a user once and returns a stable id', async () => {
    const a = await asUser(pg, null, (q) =>
      q.rows(`select app.resolve_user('fb-new', 'X@Y.co', null, 'X') as id`),
    );
    const b = await asUser(pg, null, (q) =>
      q.rows(`select app.resolve_user('fb-new', null, null, null) as id`),
    );
    expect(a[0]!.id).toBe(b[0]!.id);
  });

  it('event_access returns the effective role, and nothing for outsiders', async () => {
    const access = (u: string) =>
      asUser(pg, u, (q) => q.rows(`select * from app.event_access($1)`, [EV_A1]));
    expect((await access(OWNER_A))[0]).toMatchObject({ role: 'owner', workspace_type: 'studio' });
    expect((await access(HOST_A))[0]).toMatchObject({ role: 'host' });
    expect(await access(OWNER_B)).toEqual([]);
    expect(await access(REVOKED)).toEqual([]);
  });
});
