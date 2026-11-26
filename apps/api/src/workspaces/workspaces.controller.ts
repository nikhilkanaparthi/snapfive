import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { createWorkspaceSchema, type CreateWorkspaceInput } from '@snap5/shared';
import { CurrentSession, type Session } from '../auth/session';
import { ZodPipe } from '../common/zod.pipe';
import { WorkspacesService } from './workspaces.service';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  create(
    @CurrentSession() s: Session,
    @Body(new ZodPipe(createWorkspaceSchema)) body: CreateWorkspaceInput,
  ) {
    return this.workspaces.create(s.userId, body);
  }

  @Get(':workspaceId')
  get(@CurrentSession() s: Session, @Param('workspaceId') workspaceId: string) {
    return this.workspaces.get(s.userId, workspaceId);
  }
}
