import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import path from 'node:path';
import postgres from 'postgres';

/** Runs as the OWNER role (DATABASE_URL_OWNER), never the app role. */
async function main() {
  const url = process.env.DATABASE_URL_OWNER;
  if (!url) throw new Error('DATABASE_URL_OWNER is required');
  const client = postgres(url, { max: 1 });
  await migrate(drizzle(client), { migrationsFolder: path.join(__dirname, '..', 'migrations') });
  await client.end();
  console.log('migrations applied');
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
