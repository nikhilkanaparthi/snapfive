/** Sprint 4: event invites, guest groups, members, audit feed. */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestDb } from './test/harness';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OWNER = id(1),
  HOST = id(2),
  G1 = id(3),
  G2 = id(4),
  NOPHONE = id(5),
  OTHER = id(6),
  P_OWNER = id(7);
const WS = id(100),
  WS_P = id(101),
  EV = id(200),
  EV2 = id(201),
  EV_P = id(202);
const A1 = id(300),
  A2 = id(301),
  A3 = id(302),
  A_OTHER = id(303),
  A_P = id(304);
const GROUP = id(500);
let pg: PGlite;

const invite = (
  who: string,
  o: {
    hash: string;
    role?: string;
    phone?: string;
    email?: string;
    ev?: string;
    ws?: string;
    albums?: string[];
    group?: string;
    dl?: boolean;
    expires?: string;
  },
) =>
  asUser(pg, who, (q) =>
    q.exec(
      `insert into invites (workspace_id, event_id, role, token_hash, target_phone, target_email, album_ids, group_id, can_download, expires_at, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9, ${o.expires ?? "now() + interval '7 days'"}, $10)`,
      [
        o.ws ?? WS,
        o.ev ?? EV,
        o.role ?? 'viewer',
        o.hash,
        o.phone ?? null,
        o.email ?? null,
        o.albums ? JSON.stringify(o.albums) : null,
        o.group ?? null,
        o.dl ?? false,
        who,
      ],
    ),
  );
const accept = (who: string, hash: string) =>
  asUser(pg, who, (q) => q.rows(`select app.accept_event_invite($1) as ev`, [hash]));
const albumsSeen = (who: string, ev = EV) =>
  asUser(pg, who, (q) =>
    q.rows(`select id from albums where event_id = $1 order by id`, [ev]),
  ).then((r) => r.map((x) => x.id));
const member = (who: string) =>
  pg
    .query(
      `select role, album_access, can_download, group_id, revoked_at from event_members where user_id = $1 and event_id = $2`,
      [who, EV],
    )
    .then((r) => r.rows[0] as Record<string, unknown>);

beforeAll(async () => {
  pg = await createTestDb();
  await pg.exec(`
    insert into users (id, firebase_uid, phone, email) values
      ('${OWNER}','o','+919800000001',null), ('${HOST}','h','+919800000002',null), ('${G1}','g1','+919800000003',null),
      ('${G2}','g2',null,'g2@x.in'), ('${NOPHONE}','np',null,'np@x.in'), ('${OTHER}','x','+919800000009',null),
      ('${P_OWNER}','po','+919800000007',null);
    insert into workspaces (id, type, name, owner_user_id) values ('${WS}','studio','S','${OWNER}'), ('${WS_P}','personal','P','${P_OWNER}');
    insert into workspace_members (workspace_id, user_id, role) values ('${WS}','${OWNER}','owner'), ('${WS_P}','${P_OWNER}','owner');
    insert into events (id, workspace_id, type, title, created_by) values
      ('${EV}','${WS}','wedding','W','${OWNER}'), ('${EV2}','${WS}','custom','C','${OWNER}'), ('${EV_P}','${WS_P}','birthday','B','${P_OWNER}');
    insert into albums (id, event_id, workspace_id, name) values
      ('${A1}','${EV}','${WS}','Haldi'), ('${A2}','${EV}','${WS}','Mehendi'), ('${A3}','${EV}','${WS}','Reception'),
      ('${A_OTHER}','${EV2}','${WS}','Other'), ('${A_P}','${EV_P}','${WS_P}','All');
  `);
});

describe('event invites', () => {
  it('owner invites a host; only that phone can accept; single use', async () => {
    await invite(OWNER, { hash: 'h1', role: 'host', phone: '+919800000002' });
    await expect(accept(OTHER, 'h1')).rejects.toThrow('invite not valid');
    expect(await accept(HOST, 'h1')).toEqual([{ ev: EV }]);
    await expect(accept(HOST, 'h1')).rejects.toThrow('invite not valid');
    expect(await member(HOST)).toMatchObject({ role: 'host', album_access: 'all' });
  });

  it('host can invite viewers and hosts but never staff or owner', async () => {
    await expect(
      invite(HOST, { hash: 'hx', role: 'studio_staff', phone: '+919800000009' }),
    ).rejects.toThrow();
    await expect(
      invite(HOST, { hash: 'hy', role: 'owner', phone: '+919800000009' }),
    ).rejects.toThrow();
    await expect(
      invite(HOST, { hash: 'hz', role: 'viewer', phone: '+919800000003', albums: [A1] }),
    ).resolves.toBe(1);
  });

  it('a guest invited to selected albums sees only those albums', async () => {
    await accept(G1, 'hz');
    expect(await albumsSeen(G1)).toEqual([A1]);
  });

  it('invites cannot reference albums or groups from another event', async () => {
    await expect(
      invite(OWNER, { hash: 'bad1', phone: '+919800000009', albums: [A_OTHER] }),
    ).rejects.toThrow(/invalid reference/);
  });

  it('users without the bound identity can never accept (NULL-safe)', async () => {
    await invite(OWNER, { hash: 'ph', phone: '+919811111111' });
    await expect(accept(NOPHONE, 'ph')).rejects.toThrow('invite not valid');
    await invite(OWNER, { hash: 'em', email: 'someone@x.in' });
    await expect(accept(G1, 'em')).rejects.toThrow('invite not valid');
  });

  it('expired and revoked invites fail', async () => {
    await invite(OWNER, {
      hash: 'exp',
      phone: '+919800000009',
      expires: "now() - interval '1 minute'",
    });
    await expect(accept(OTHER, 'exp')).rejects.toThrow('invite not valid');
    await invite(OWNER, { hash: 'rev', phone: '+919800000009' });
    await asUser(pg, OWNER, (q) =>
      q.exec(`update invites set revoked_at = now() where token_hash = 'rev'`),
    );
    await expect(accept(OTHER, 'rev')).rejects.toThrow('invite not valid');
  });

  it('a later viewer invite never downgrades an existing host', async () => {
    await invite(OWNER, { hash: 'down', role: 'viewer', phone: '+919800000002', albums: [A2] });
    await accept(HOST, 'down');
    expect(await member(HOST)).toMatchObject({ role: 'host', album_access: 'all' });
  });

  it('personal accounts can only invite viewers', async () => {
    await expect(
      invite(P_OWNER, {
        hash: 'ph-host',
        role: 'host',
        phone: '+919800000009',
        ev: EV_P,
        ws: WS_P,
      }),
    ).rejects.toThrow();
    await expect(
      invite(P_OWNER, {
        hash: 'ph-view',
        role: 'viewer',
        phone: '+919800000009',
        ev: EV_P,
        ws: WS_P,
      }),
    ).resolves.toBe(1);
  });
});

describe('guest groups', () => {
  it('a group grants its albums to its members', async () => {
    await asUser(pg, HOST, async (q) => {
      await q.exec(
        `insert into event_groups (id, workspace_id, event_id, name) values ($1,$2,$3,'Bride''s family')`,
        [GROUP, WS, EV],
      );
      await q.exec(
        `insert into group_albums (group_id, album_id, workspace_id) values ($1,$2,$3), ($1,$4,$3)`,
        [GROUP, A2, WS, A3],
      );
    });
    await invite(OWNER, { hash: 'grp', email: 'g2@x.in', group: GROUP });
    await accept(G2, 'grp');
    expect(await albumsSeen(G2)).toEqual([A2, A3]);
  });
  it("a group cannot include another event's album", async () => {
    await expect(
      asUser(pg, OWNER, (q) =>
        q.exec(`insert into group_albums (group_id, album_id, workspace_id) values ($1,$2,$3)`, [
          GROUP,
          A_OTHER,
          WS,
        ]),
      ),
    ).rejects.toThrow(/invalid reference/);
  });
  it('guests cannot see or edit groups', async () => {
    expect(await asUser(pg, G2, (q) => q.rows(`select * from event_groups`))).toEqual([]);
    expect(await asUser(pg, G2, (q) => q.exec(`update event_groups set name = 'x'`))).toBe(0);
  });
  it('removing an album from the group removes access at once', async () => {
    await asUser(pg, HOST, (q) =>
      q.exec(`delete from group_albums where group_id = $1 and album_id = $2`, [GROUP, A3]),
    );
    expect(await albumsSeen(G2)).toEqual([A2]);
  });
});

describe('members & revocation', () => {
  it('team and hosts see the people list; guests do not', async () => {
    const people = (who: string) =>
      asUser(pg, who, (q) => q.rows(`select user_id from app.event_people($1)`, [EV]));
    expect((await people(OWNER)).length).toBeGreaterThanOrEqual(3);
    expect((await people(HOST)).length).toBeGreaterThanOrEqual(3);
    expect(await people(G1)).toEqual([]);
    expect(await people(OTHER)).toEqual([]);
  });
  it('a host can revoke a guest; access ends immediately', async () => {
    expect(await albumsSeen(G1)).toEqual([A1]);
    await asUser(pg, HOST, (q) =>
      q.exec(`update event_members set revoked_at = now() where user_id = $1 and event_id = $2`, [
        G1,
        EV,
      ]),
    );
    expect(await albumsSeen(G1)).toEqual([]);
    expect(await asUser(pg, G1, (q) => q.rows(`select * from app.my_shared_events()`))).toEqual([]);
  });
  it('a guest cannot change their own role or albums', async () => {
    expect(
      await asUser(pg, G2, (q) =>
        q.exec(`update event_members set role = 'host', album_access = 'all' where user_id = $1`, [
          G2,
        ]),
      ),
    ).toBe(0);
    expect(await member(G2)).toMatchObject({ role: 'viewer', album_access: 'selected' });
  });
  it('my_shared_events lists only my live memberships', async () => {
    const r = await asUser(pg, G2, (q) =>
      q.rows(`select event_id, role from app.my_shared_events()`),
    );
    expect(r).toEqual([{ event_id: EV, role: 'viewer' }]);
  });
});

describe('audit feed', () => {
  it('is owner-only and includes joins', async () => {
    const feed = (who: string) =>
      asUser(pg, who, (q) => q.rows(`select action from app.audit_feed($1, null, 50)`, [WS]));
    expect((await feed(OWNER)).map((r) => r.action)).toContain('member.join');
    expect(await feed(HOST)).toEqual([]);
    expect(await feed(OTHER)).toEqual([]);
  });
});

describe('host manages grants', () => {
  it("a host can see and remove a guest's individual album grants", async () => {
    const G3 = id(8);
    await pg.query(
      `insert into users (id, firebase_uid, phone) values ($1, 'g3', '+919800000033')`,
      [G3],
    );
    await invite(HOST, { hash: 'g3', phone: '+919800000033', albums: [A1, A2] });
    await accept(G3, 'g3');
    expect(await albumsSeen(G3)).toEqual([A1, A2]);
    const n = await asUser(pg, HOST, (q) =>
      q.exec(
        `delete from album_grants where album_id = $1 and event_member_id = (select id from event_members where user_id = $2)`,
        [A2, G3],
      ),
    );
    expect(n).toBe(1);
    expect(await albumsSeen(G3)).toEqual([A1]);
  });
});
