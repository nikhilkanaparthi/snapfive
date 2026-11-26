import { Controller, Get } from '@nestjs/common';
import { users } from '@snap5/db';
import { eq } from '@snap5/db';
import { CurrentSession, type Session } from '../auth/session';
import { DbService } from '../db/db.module';
import { MembersService } from '../members/members.service';
import { WorkspacesService } from '../workspaces/workspaces.service';

@Controller('me')
export class MeController {
  constructor(
    private readonly db: DbService,
    private readonly workspaces: WorkspacesService,
    private readonly members: MembersService,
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
    return {
      user,
      provider: s.provider,
      workspaces: await this.workspaces.listMine(s.userId),
      sharedEvents: (await this.members.sharedWithMe(s.userId)).map((e) => ({
        id: e.event_id,
        title: e.title,
        type: e.type,
        role: e.role,
        by: e.workspace_name,
        byType: e.workspace_type,
      })),
    };
  }
}
