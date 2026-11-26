import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type * as schema from './schema';

/** Driver-agnostic database type (postgres-js in prod, PGlite in dev/tests). */
export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Normalise raw `execute()` results: postgres-js returns an array, PGlite `{ rows }`. */
export function rowsOf<T>(result: unknown): T[] {
  return Array.isArray(result) ? (result as T[]) : ((result as { rows: T[] }).rows ?? []);
}
