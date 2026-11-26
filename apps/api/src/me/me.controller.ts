import { Controller, Get } from '@nestjs/common';
import { users } from '@snap5/db';
import { eq } from 'drizzle-orm';
import { CurrentSession, type Session } from '../auth/session';
import { DbService } from '../db/db.module';
import { WorkspacesService } from '../workspaces/workspaces.service';

@Controller('me')
export class MeController {
  constructor(
    private readonly db: DbService,
    private readonly workspaces: WorkspacesService,
  ) {}

  @Get()
  async get(@CurrentSession() s: Session) {
    const [user] = await this.db.asUser(s.userId, (tx) =>
      tx
        .select({
          id: users.id,
          displayName: users.displayName,
          email: users.email,
          phone: users.phone,
        })
        .from(users)
        .where(eq(users.id, s.userId)),
    );
    return { user, provider: s.provider, workspaces: await this.workspaces.listMine(s.userId) };
  }
}
