import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DbService } from '../db/db.module';

export interface VerifiedIdentity {
  uid: string;
  email?: string;
  phone?: string;
  name?: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly db: DbService) {}

  /** Map a verified Firebase identity to users.id (creating it on first sign-in). */
  async resolve(t: VerifiedIdentity): Promise<string> {
    const rows = await this.db.asAnonymous((tx) =>
      DbService.rows<{ id: string }>(
        tx,
        sql`select app.resolve_user(${t.uid}, ${t.email ?? null}, ${t.phone ?? null}, ${t.name ?? null}) as id`,
      ),
    );
    return rows[0]!.id;
  }
}
