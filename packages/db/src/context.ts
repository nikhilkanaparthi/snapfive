import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_RE = /^[a-z_][a-z0-9_]*$/;

type AnyPgDb = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
export type Tx<TDb extends AnyPgDb> = Parameters<Parameters<TDb['transaction']>[0]>[0];

export interface ContextOptions {
  /**
   * Switch to this role for the transaction. Only used by the embedded dev/test
   * database, which connects as a superuser; production already connects as
   * the restricted app role.
   */
  setRole?: string;
}

/**
 * Run `fn` in a transaction whose RLS context is the given user (or no user
 * when `userId` is null). `userId` MUST come from the verified session.
 * `set_config(..., true)` is transaction-local, so context can never leak to
 * another request sharing a pooled connection.
 */
export async function withUserContext<TDb extends AnyPgDb, T>(
  db: TDb,
  userId: string | null,
  fn: (tx: Tx<TDb>) => Promise<T>,
  opts: ContextOptions = {},
): Promise<T> {
  if (userId !== null && !UUID_RE.test(userId)) throw new Error('withUserContext: invalid user id');
  if (opts.setRole && !ROLE_RE.test(opts.setRole)) throw new Error('withUserContext: invalid role');
  return db.transaction(async (tx) => {
    if (userId) await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    if (opts.setRole) await tx.execute(sql.raw(`set local role ${opts.setRole}`));
    return fn(tx as Tx<TDb>);
  });
}
