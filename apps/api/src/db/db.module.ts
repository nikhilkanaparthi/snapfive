import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { createDb, withUserContext, type Db } from '@snap5/db';
import { ENV, type Env } from '../config/env';

export const DB = Symbol('DB');

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly db: Db;
  private readonly close: () => Promise<void>;

  constructor(@Inject(ENV) env: Env) {
    const { db, close } = createDb(env.DATABASE_URL);
    this.db = db;
    this.close = close;
  }

  /** All tenant data access goes through here, with the verified session user. */
  asUser<T>(userId: string, fn: Parameters<typeof withUserContext<Db, T>>[2]): Promise<T> {
    return withUserContext(this.db, userId, fn);
  }

  async onModuleDestroy() {
    await this.close();
  }
}

@Global()
@Module({ providers: [DbService], exports: [DbService] })
export class DbModule {}
