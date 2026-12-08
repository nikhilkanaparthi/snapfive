/** Sprint 5: orders, fulfilment, lifecycle visibility, ZIP privacy, purge. */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestDb } from './test/harness';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OWNER = id(1),
  STAFF = id(2),
  GUEST = id(3),
  OTHER = id(4);
const WS = id(100),
  EV = id(200),
  EV2 = id(201),
  ALB = id(300),
  ALB2 = id(301),
  PH = id(400);
let pg: PGlite;
const invoice = {
  kind: 'tax_invoice',
  buyerName: 'Lumen',
  buyerGstin: '',
  description: 'Studio plan',
  taxable: 1271102,
  cgst: 114399,
  sgst: 114398,
  igst: 0,
};

async function asWorker<T>(
  fn: (q: { rows: (s: string, p?: unknown[]) => Promise<Record<string, unknown>[]> }) => Promise<T>,
) {
  return pg.transaction(async (tx) => {
    await tx.exec('set local role snap5_worker');
    return fn({ rows: async (s, p) => (await tx.query(s, p)).rows as Record<string, unknown>[] });
  });
}

beforeAll(async () => {
  pg = await createTestDb();
  await pg.exec(`
    insert into users (id, firebase_uid, phone) values ('${OWNER}','o','+919800000001'),('${STAFF}','s','+919800000002'),('${GUEST}','g','+919800000003'),('${OTHER}','x','+919800000004');
    insert into workspaces (id, type, name, owner_user_id) values ('${WS}','studio','Lumen','${OWNER}');
    insert into workspace_members (workspace_id, user_id, role) values ('${WS}','${OWNER}','owner'),('${WS}','${STAFF}','studio_staff');
    insert into events (id, workspace_id, type, title, created_by) values ('${EV}','${WS}','wedding','W','${OWNER}'),('${EV2}','${WS}','custom','C','${OWNER}');
    insert into albums (id, event_id, workspace_id, name) values ('${ALB}','${EV}','${WS}','A'),('${ALB2}','${EV2}','${WS}','B');
    insert into event_members (event_id, workspace_id, user_id, role) values ('${EV}','${WS}','${GUEST}','viewer');
    insert into photos (id, workspace_id, event_id, album_id, original_bytes, uploaded_by, status) values ('${PH}','${WS}','${EV}','${ALB}',100,'${OWNER}','ready');
  `);
});

const newOrder = (who: string, extra = '') =>
  asUser(pg, who, (q) =>
    q.rows(
      `insert into orders (workspace_id, plan_id, amount_paise, created_by ${extra ? ', status' : ''}) values ($1, 'studio-1t-12m', 1499900, $2 ${extra ? `, '${extra}'` : ''}) returning id`,
      [WS, who],
    ),
  );
const fulfil = (orderId: string, amount = 1499900, pay = 'pay_1') =>
  asUser(pg, OWNER, (q) =>
    q.rows(`select app.fulfill_order($1, $2, $3, $4, 12, $5) as sub`, [
      orderId,
      pay,
      amount,
      1024 ** 4,
      JSON.stringify(invoice),
    ]),
  );

describe('orders & plans', () => {
  let orderId: string;
  it('only the owner creates orders, and only as unpaid', async () => {
    await expect(newOrder(STAFF)).rejects.toThrow();
    await expect(newOrder(OWNER, 'paid')).rejects.toThrow();
    orderId = (await newOrder(OWNER))[0]!.id as string;
  });
  it('refuses an amount that is not the order amount', async () => {
    await expect(fulfil(orderId, 100)).rejects.toThrow(/amount mismatch/);
  });
  it('fulfilment grants storage, issues a numbered invoice and is idempotent', async () => {
    const a = await fulfil(orderId);
    const b = await fulfil(orderId, 1499900, 'pay_dupe');
    expect(a[0]!.sub).toBe(b[0]!.sub);
    const plan = await asUser(pg, STAFF, (q) =>
      q.rows(`select storage_bytes, ever_paid from app.workspace_plan($1)`, [WS]),
    );
    expect(Number(plan[0]!.storage_bytes)).toBe(1024 ** 4);
    expect(plan[0]!.ever_paid).toBe(true);
    const inv = await asUser(pg, OWNER, (q) => q.rows(`select number, total_paise from invoices`));
    expect(inv).toHaveLength(1);
    expect(inv[0]!.number).toMatch(/^SNAPBASE\/\d{4}-\d{2}\/000001$/);
  });
  it('a renewal starts when the current plan ends', async () => {
    const o2 = (await newOrder(OWNER))[0]!.id as string;
    await fulfil(o2, 1499900, 'pay_2');
    const subs = await asUser(pg, OWNER, (q) =>
      q.rows(`select starts_at, ends_at from subscriptions order by starts_at`),
    );
    expect(subs).toHaveLength(2);
    expect(new Date(subs[1]!.starts_at as string).getTime()).toBe(
      new Date(subs[0]!.ends_at as string).getTime(),
    );
  });
  it('billing is invisible to staff and outsiders', async () => {
    for (const who of [STAFF, GUEST, OTHER]) {
      expect(await asUser(pg, who, (q) => q.rows(`select * from orders`))).toEqual([]);
      expect(await asUser(pg, who, (q) => q.rows(`select * from invoices`))).toEqual([]);
    }
    // nobody can mark an order paid by hand
    await expect(
      asUser(pg, OWNER, (q) => q.exec(`update orders set status = 'paid'`)),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('lifecycle visibility', () => {
  it('grace is still visible; archived is owner-only', async () => {
    const seen = (who: string) =>
      asUser(pg, who, (q) => q.rows(`select id from events where id = $1`, [EV]));
    await pg.query(`update events set status = 'grace' where id = $1`, [EV]);
    expect(await seen(GUEST)).toHaveLength(1);
    await pg.query(`update events set status = 'archived' where id = $1`, [EV]);
    expect(await seen(GUEST)).toEqual([]);
    expect(await seen(STAFF)).toEqual([]);
    expect(await seen(OWNER)).toHaveLength(1);
    expect(await asUser(pg, GUEST, (q) => q.rows(`select id from photos`))).toEqual([]);
    expect(await asUser(pg, GUEST, (q) => q.rows(`select * from app.my_shared_events()`))).toEqual(
      [],
    );
  });
  it('paying brings archived events back', async () => {
    const o = (await newOrder(OWNER))[0]!.id as string;
    await fulfil(o, 1499900, 'pay_3');
    const r = await pg.query(`select status from events where id = $1`, [EV]);
    expect((r.rows[0] as { status: string }).status).toBe('active');
  });
});

describe('ZIP exports', () => {
  it('only the requester can see their export; outsiders cannot create one', async () => {
    await asUser(pg, GUEST, (q) =>
      q.exec(
        `insert into zip_exports (workspace_id, event_id, requested_by, quality, photo_ids, expires_at) values ($1,$2,$3,'web',$4, now() + interval '2 days')`,
        [WS, EV, GUEST, `{${PH}}`],
      ),
    );
    expect(await asUser(pg, GUEST, (q) => q.rows(`select id from zip_exports`))).toHaveLength(1);
    expect(await asUser(pg, OWNER, (q) => q.rows(`select id from zip_exports`))).toEqual([]);
    await expect(
      asUser(pg, OTHER, (q) =>
        q.exec(
          `insert into zip_exports (workspace_id, event_id, requested_by, quality, photo_ids, expires_at) values ($1,$2,$3,'web','{}', now())`,
          [WS, EV, OTHER],
        ),
      ),
    ).rejects.toThrow();
  });
});

describe('worker purge', () => {
  it('worker cannot read users or delete directly, but can purge trashed events via the function', async () => {
    await expect(asWorker((q) => q.rows(`select * from users`))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asWorker((q) => q.rows(`delete from events where id = '${EV2}'`))).rejects.toThrow(
      /permission denied/,
    );
    // live event: purge is a no-op
    await asWorker((q) => q.rows(`select app.purge_event($1)`, [EV2]));
    expect((await pg.query(`select id from events where id = $1`, [EV2])).rows).toHaveLength(1);
    // Seed "trashed 31 days ago" as the owner (the owner-only delete guard applies even to seeding).
    await pg.transaction(async (tx) => {
      await tx.query(`select set_config('app.user_id', $1, true)`, [OWNER]);
      await tx.query(`update events set deleted_at = now() - interval '31 days' where id = $1`, [
        EV2,
      ]);
    });
    await pg.query(
      `insert into orders (workspace_id, event_id, plan_id, amount_paise, created_by) values ($1,$2,'event-25g-6m',99900,$3)`,
      [WS, EV2, OWNER],
    );
    await asWorker((q) => q.rows(`select app.purge_event($1)`, [EV2]));
    expect((await pg.query(`select id from events where id = $1`, [EV2])).rows).toEqual([]);
    expect((await pg.query(`select id from albums where id = $1`, [ALB2])).rows).toEqual([]);
    // financial records survive, detached from the event
    expect(
      (await pg.query(`select event_id from orders where plan_id = 'event-25g-6m'`)).rows,
    ).toEqual([{ event_id: null }]);
    expect(
      (await pg.query(`select action from audit_log where action = 'event.purge'`)).rows,
    ).toHaveLength(1);
  });
  it('the app role can never call purge functions', async () => {
    await expect(
      asUser(pg, OWNER, (q) => q.rows(`select app.purge_event($1)`, [EV])),
    ).rejects.toThrow(/permission denied/);
  });
});
