import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MIGRATIONS = path.join(__dirname, '..', '..', 'migrations');

/** Fresh embedded Postgres with all migrations applied (as superuser/owner). */
export async function createTestDb() {
  const pg = new PGlite();
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8'),
  ) as {
    entries: { tag: string }[];
  };
  for (const { tag } of journal.entries) {
    const sqlText = readFileSync(path.join(MIGRATIONS, `${tag}.sql`), 'utf8');
    for (const stmt of sqlText.split('--> statement-breakpoint')) {
      if (stmt.trim()) await pg.exec(stmt);
    }
  }
  return pg;
}

/**
 * Run queries exactly as the API would: as the non-owner `snap5_app` role,
 * with the user context set transaction-locally. `userId = null` simulates a
 * request with no session context.
 */
export async function asUser<T>(
  pg: PGlite,
  userId: string | null,
  fn: (q: Q) => Promise<T>,
): Promise<T> {
  return pg.transaction(async (tx) => {
    if (userId) await tx.query(`select set_config('app.user_id', $1, true)`, [userId]);
    await tx.exec('set local role snap5_app');
    return fn({
      rows: async (text, params) =>
        (await tx.query(text, params)).rows as Record<string, unknown>[],
      exec: async (text, params) => {
        const r = await tx.query(text, params);
        return r.affectedRows ?? 0;
      },
    });
  });
}
export interface Q {
  rows(text: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
  exec(text: string, params?: unknown[]): Promise<number>;
}
