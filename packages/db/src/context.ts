import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Run `fn` in a transaction whose RLS context is the given user.
 * `userId` MUST come from the verified session (never URL/body).
 * `set_config(..., true)` is transaction-local, so the context can never
 * leak to another request sharing the pooled connection.
 */
export async function withUserContext<
  TDb extends PgDatabase<PgQueryResultHKT, Record<string, unknown>>,
  T,
>(
  db: TDb,
  userId: string,
  fn: (tx: Parameters<Parameters<TDb['transaction']>[0]>[0]) => Promise<T>,
) {
  if (!UUID_RE.test(userId)) throw new Error('withUserContext: invalid user id');
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx as never);
  });
}
