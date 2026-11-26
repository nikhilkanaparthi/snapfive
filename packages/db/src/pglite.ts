import { mkdirSync } from 'node:fs';
import path from 'node:path';
import * as schema from './schema';

export const APP_ROLE = 'snap5_app';

/**
 * Embedded Postgres (PGlite) for local dev and tests — no Docker needed.
 * Applies all migrations on open. It connects as a superuser, so callers MUST
 * run every query through withUserContext(..., { setRole: APP_ROLE }) to keep
 * RLS enforced. Never used in production (the API's env validation refuses it).
 */
export async function createPgliteDb(dataDir?: string) {
  // Lazy-load so production never loads the WASM runtime.
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(__dirname, '..', 'migrations') });
  return { db, client, close: () => client.close() };
}
