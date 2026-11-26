/**
 * Sprint 1: staff invites, membership integrity, workspace creation via RLS.
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestDb } from './test/harness';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OWNER = id(1);
const STAFF = id(2); // will be invited by phone
const EMAIL_USER = id(3); // will be invited by email
const OTHER = id(4); // someone else entirely
const OTHER_OWNER = id(5);
const NO_EMAIL = id(6); // phone-only user
const NO_PHONE = id(7); // Google-only user
const WS = id(100);
const WS_PERSONAL = id(101);
const WS_OTHER = id(102);

let pg: PGlite;

async function invite(opts: {
  hash: string;
  email?: string;
  phone?: string;
  ws?: string;
  expires?: string;
}) {
  return asUser(pg, opts.ws === WS_OTHER ? OTHER_OWNER : OWNER, (q) =>
    q.exec(
      `insert into workspace_invites (workspace_id, token_hash, target_email, target_phone, expires_at, created_by)
       values ($1, $2, $3, $4, ${opts.expires ?? "now() + interval '7 days'"}, $5)`,
      [
        opts.ws ?? WS,
        opts.hash,
        opts.email ?? null,
        opts.phone ?? null,
        opts.ws === WS_OTHER ? OTHER_OWNER : OWNER,
      ],
    ),
  );
}
const accept = (user: string, hash: string) =>
  asUser(pg, user, (q) => q.rows(`select app.accept_workspace_invite($1) as ws`, [hash]));
const teamIds = (user: string, ws = WS) =>
  asUser(pg, user, (q) => q.rows(`select user_id from app.workspace_team($1)`, [ws])).then((r) =>
    r.map((x) => x.user_id),
  );

beforeAll(async () => {
  pg = await createTestDb();
  await pg.exec(`
    insert into users (id, firebase_uid, phone, email) values
      ('${OWNER}', 'fb-owner', '+919800000001', null),
      ('${STAFF}', 'fb-staff', '+919800000002', null),
      ('${EMAIL_USER}', 'fb-email', null, 'editor@lumen.in'),
      ('${OTHER}', 'fb-other', '+919800000004', 'other@x.in'),
      ('${OTHER_OWNER}', 'fb-oo', '+919800000005', null),
      ('${NO_EMAIL}', 'fb-noemail', '+919800000006', null),
      ('${NO_PHONE}', 'fb-nophone', null, 'g@x.in');
  `);
  // Workspaces are created through RLS exactly as the API does it.
  for (const [ws, type, owner] of [
    [WS, 'studio', OWNER],
    [WS_PERSONAL, 'personal', OWNER],
    [WS_OTHER, 'studio', OTHER_OWNER],
  ]) {
    await asUser(pg, owner!, async (q) => {
      await q.exec(
        `insert into workspaces (id, type, name, owner_user_id) values ($1, $2, 'W', $3)`,
        [ws, type, owner],
      );
      await q.exec(
        `insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`,
        [ws, owner],
      );
    });
  }
});

describe('workspace creation', () => {
  it('a user cannot create a workspace owned by someone else', async () => {
    await expect(
      asUser(pg, OTHER, (q) =>
        q.exec(`insert into workspaces (type, name, owner_user_id) values ('studio', 'x', $1)`, [
          OWNER,
        ]),
      ),
    ).rejects.toThrow();
  });
  it("a user cannot self-join someone else's workspace as owner or staff", async () => {
    for (const role of ['owner', 'studio_staff']) {
      await expect(
        asUser(pg, OTHER, (q) =>
          q.exec(
            `insert into workspace_members (workspace_id, user_id, role) values ($1, $2, $3)`,
            [WS, OTHER, role],
          ),
        ),
      ).rejects.toThrow();
    }
  });
  it('at most one personal workspace per person', async () => {
    await expect(
      asUser(pg, OWNER, (q) =>
        q.exec(
          `insert into workspaces (type, name, owner_user_id) values ('personal', 'again', $1)`,
          [OWNER],
        ),
      ),
    ).rejects.toThrow(/one_personal_workspace_per_user/);
  });
});

describe('staff invites', () => {
  it('only the owner of a studio can create invites', async () => {
    await expect(
      asUser(pg, OTHER, (q) =>
        q.exec(
          `insert into workspace_invites (workspace_id, token_hash, target_phone, expires_at, created_by) values ($1,'x1','+919800000004', now() + interval '1 day', $2)`,
          [WS, OTHER],
        ),
      ),
    ).rejects.toThrow();
    // personal workspaces have no staff
    await expect(
      asUser(pg, OWNER, (q) =>
        q.exec(
          `insert into workspace_invites (workspace_id, token_hash, target_phone, expires_at, created_by) values ($1,'x2','+919800000002', now() + interval '1 day', $2)`,
          [WS_PERSONAL, OWNER],
        ),
      ),
    ).rejects.toThrow();
  });

  it('invite must be bound to exactly one identity', async () => {
    await expect(invite({ hash: 'nobind' })).rejects.toThrow();
    await expect(
      invite({ hash: 'both', email: 'a@b.in', phone: '+919800000002' }),
    ).rejects.toThrow();
  });

  it('only the bound person can accept; others get a generic error and the invite survives', async () => {
    await invite({ hash: 'h-phone', phone: '+919800000002' });
    await expect(accept(OTHER, 'h-phone')).rejects.toThrow('invite not valid');
    expect(await accept(STAFF, 'h-phone')).toEqual([{ ws: WS }]);
    expect(await teamIds(STAFF)).toContain(STAFF);
  });

  it('users missing the bound identity can never accept (NULL-safe matching)', async () => {
    await invite({ hash: 'h-null-email', email: 'someone@lumen.in' });
    await expect(accept(NO_EMAIL, 'h-null-email')).rejects.toThrow('invite not valid');
    await invite({ hash: 'h-null-phone', phone: '+919811111111' });
    await expect(accept(NO_PHONE, 'h-null-phone')).rejects.toThrow('invite not valid');
  });

  it('invites are single-use', async () => {
    await expect(accept(STAFF, 'h-phone')).rejects.toThrow('invite not valid');
  });

  it('email binding is case-insensitive', async () => {
    await invite({ hash: 'h-email', email: 'Editor@Lumen.in' });
    expect(await accept(EMAIL_USER, 'h-email')).toEqual([{ ws: WS }]);
  });

  it('expired and revoked invites cannot be used', async () => {
    await invite({ hash: 'h-exp', phone: '+919800000004', expires: "now() - interval '1 minute'" });
    await expect(accept(OTHER, 'h-exp')).rejects.toThrow('invite not valid');
    await invite({ hash: 'h-rev', phone: '+919800000004' });
    await asUser(pg, OWNER, (q) =>
      q.exec(`update workspace_invites set revoked_at = now() where token_hash = 'h-rev'`),
    );
    await expect(accept(OTHER, 'h-rev')).rejects.toThrow('invite not valid');
  });

  it('no session => cannot accept', async () => {
    await invite({ hash: 'h-anon', phone: '+919800000004' });
    await expect(
      asUser(pg, null, (q) => q.rows(`select app.accept_workspace_invite('h-anon')`)),
    ).rejects.toThrow();
  });

  it('other tenants cannot see invites or the team', async () => {
    expect(
      await asUser(pg, OTHER_OWNER, (q) =>
        q.rows(`select * from workspace_invites where workspace_id = $1`, [WS]),
      ),
    ).toEqual([]);
    expect(await teamIds(OTHER_OWNER)).toEqual([]);
    // staff cannot see invites either (owner-only)
    expect(await asUser(pg, STAFF, (q) => q.rows(`select * from workspace_invites`))).toEqual([]);
  });

  it('staff joining is audit-logged', async () => {
    const rows = await asUser(pg, OWNER, (q) =>
      q.rows(`select action, actor_user_id from audit_log where workspace_id = $1`, [WS]),
    );
    expect(rows).toEqual(expect.arrayContaining([{ action: 'staff.join', actor_user_id: STAFF }]));
  });
});

describe('membership integrity', () => {
  it('staff cannot remove other staff; owner can, and access ends immediately', async () => {
    const n = await asUser(pg, STAFF, (q) =>
      q.exec(`update workspace_members set revoked_at = now() where user_id = $1`, [EMAIL_USER]),
    );
    expect(n).toBe(0);
    await asUser(pg, OWNER, (q) =>
      q.exec(`update workspace_members set revoked_at = now() where user_id = $1`, [EMAIL_USER]),
    );
    expect(await teamIds(EMAIL_USER)).toEqual([]);
    expect(await teamIds(OWNER)).not.toContain(EMAIL_USER);
  });

  it('the owner cannot be revoked or demoted, and staff cannot be promoted to owner', async () => {
    await expect(
      asUser(pg, OWNER, (q) =>
        q.exec(
          `update workspace_members set revoked_at = now() where user_id = $1 and workspace_id = $2`,
          [OWNER, WS],
        ),
      ),
    ).rejects.toThrow(/owner cannot be removed/);
    await expect(
      asUser(pg, OWNER, (q) =>
        q.exec(
          `update workspace_members set role = 'studio_staff' where user_id = $1 and workspace_id = $2`,
          [OWNER, WS],
        ),
      ),
    ).rejects.toThrow(/owner cannot be removed/);
    await expect(
      asUser(pg, OWNER, (q) =>
        q.exec(`update workspace_members set role = 'owner' where user_id = $1`, [STAFF]),
      ),
    ).rejects.toThrow(/ownership transfer/);
  });

  it('a removed staff member can be re-invited', async () => {
    await invite({ hash: 'h-again', email: 'editor@lumen.in' });
    await accept(EMAIL_USER, 'h-again');
    expect(await teamIds(EMAIL_USER)).toContain(EMAIL_USER);
  });
});

describe('sprint 2: trash visibility and usage', () => {
  const EV = id(200);
  const ALB = id(300);
  const PH = id(400);
  it('a trashed event hides its photos from staff but not the owner', async () => {
    // fresh staff member for this check
    await invite({ hash: 'h-s2', phone: '+919800000004' });
    await accept(OTHER, 'h-s2');
    await asUser(pg, OWNER, async (q) => {
      await q.exec(
        `insert into events (id, workspace_id, type, title, created_by) values ($1,$2,'wedding','E',$3)`,
        [EV, WS, OWNER],
      );
      await q.exec(`insert into albums (id, event_id, workspace_id, name) values ($1,$2,$3,'A')`, [
        ALB,
        EV,
        WS,
      ]);
      await q.exec(
        `insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status) values ($1,$2,$3,$4,5000,$5,'ready')`,
        [PH, WS, EV, ALB, OWNER],
      );
    });
    const photos = (u: string) =>
      asUser(pg, u, (q) => q.rows(`select id from photos where id = $1`, [PH]));
    expect(await photos(OTHER)).toHaveLength(1);
    await asUser(pg, OWNER, (q) =>
      q.exec(`update events set deleted_at = now() where id = $1`, [EV]),
    );
    expect(await photos(OTHER)).toEqual([]);
    expect(
      await asUser(pg, OTHER, (q) => q.rows(`select id from events where id = $1`, [EV])),
    ).toEqual([]);
    expect(await photos(OWNER)).toHaveLength(1);
    await asUser(pg, OWNER, (q) =>
      q.exec(`update events set deleted_at = null where id = $1`, [EV]),
    );
  });

  it('usage is workspace-wide for members and NULL for outsiders', async () => {
    const usage = (u: string) =>
      asUser(pg, u, (q) => q.rows(`select app.workspace_usage_bytes($1) as b`, [WS]));
    expect(Number((await usage(OWNER))[0]!.b)).toBe(5000);
    expect((await usage(OTHER_OWNER))[0]!.b).toBeNull();
  });

  it("an uploader can finish their own pending upload but not someone else's", async () => {
    const P2 = id(401);
    await asUser(pg, OTHER, (q) =>
      q.exec(
        `insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by) values ($1,$2,$3,$4,10,$5)`,
        [P2, WS, EV, ALB, OTHER],
      ),
    );
    expect(
      await asUser(pg, OTHER, (q) =>
        q.exec(`update photos set status = 'processing' where id = $1`, [P2]),
      ),
    ).toBe(1);
    expect(
      await asUser(pg, OTHER_OWNER, (q) =>
        q.exec(`update photos set status = 'failed' where id = $1`, [P2]),
      ),
    ).toBe(0);
  });
});
