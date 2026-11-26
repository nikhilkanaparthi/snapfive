import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import {
  APP_ROLE,
  createDb,
  createPgliteDb,
  rowsOf,
  withUserContext,
  type AppDb,
  type Tx,
} from '@snap5/db';
import type { SQL } from 'drizzle-orm';
import { ENV, type Env } from '../config/env';

export interface DbHandle {
  db: AppDb;
  close(): Promise<void>;
  /** Set only for the embedded dev/test DB, which connects as superuser. */
  setRole?: string;
}
export const DB_HANDLE = Symbol('DB_HANDLE');
export type AppTx = Tx<AppDb>;

export async function openDb(url: string): Promise<DbHandle> {
  if (url.startsWith('pglite:')) {
    const loc = url.slice('pglite:'.length);
    const { db, close } = await createPgliteDb(loc === 'memory' ? undefined : loc);
    return { db: db as unknown as AppDb, close, setRole: APP_ROLE };
  }
  const { db, close } = createDb(url);
  return { db: db as unknown as AppDb, close };
}

@Injectable()
export class DbService implements OnModuleDestroy {
  constructor(@Inject(DB_HANDLE) private readonly handle: DbHandle) {}

  /** All tenant data access goes through here, with the verified session user. */
  asUser<T>(userId: string, fn: (tx: AppTx) => Promise<T>): Promise<T> {
    return withUserContext(this.handle.db, userId, fn, { setRole: this.handle.setRole });
  }

  /** No user context: only SECURITY DEFINER entry points (e.g. resolve_user) work. */
  asAnonymous<T>(fn: (tx: AppTx) => Promise<T>): Promise<T> {
    return withUserContext(this.handle.db, null, fn, { setRole: this.handle.setRole });
  }

  /** Run a raw statement inside a context and return plain rows. */
  static async rows<T>(tx: AppTx, query: SQL): Promise<T[]> {
    return rowsOf<T>(await tx.execute(query));
  }

  async onModuleDestroy() {
    await this.handle.close();
  }
}

@Global()
@Module({
  providers: [
    { provide: DB_HANDLE, inject: [ENV], useFactory: (env: Env) => openDb(env.DATABASE_URL) },
    DbService,
  ],
  exports: [DbService],
})
export class DbModule {}
