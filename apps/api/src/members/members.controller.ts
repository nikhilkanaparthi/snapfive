import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  acceptInviteSchema,
  createInviteSchema,
  groupSchema,
  updateMemberSchema,
  type CreateInviteInput,
  type GroupInput,
  type UpdateMemberInput,
} from '@snap5/shared';
import { CurrentSession, type Session } from '../auth/session';
import { ZodPipe } from '../common/zod.pipe';
import { MembersService } from './members.service';

@Controller()
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get('events/:eventId/people')
  people(@CurrentSession() s: Session, @Param('eventId') id: string) {
    return this.members.people(s.userId, id);
  }
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('events/:eventId/invites')
  invite(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(createInviteSchema)) b: CreateInviteInput,
  ) {
    return this.members.invite(s.userId, id, b);
  }
  @HttpCode(204)
  @Delete('events/:eventId/invites/:inviteId')
  revokeInvite(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Param('inviteId') inv: string,
  ) {
    return this.members.revokeInvite(s.userId, id, inv);
  }
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('invites/accept')
  accept(
    @CurrentSession() s: Session,
    @Body(new ZodPipe(acceptInviteSchema)) b: { token: string },
  ) {
    return this.members.accept(s.userId, b.token);
  }
  @Patch('events/:eventId/members/:memberId')
  update(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Param('memberId') m: string,
    @Body(new ZodPipe(updateMemberSchema)) b: UpdateMemberInput,
  ) {
    return this.members.updateMember(s.userId, id, m, b);
  }
  @HttpCode(204)
  @Delete('events/:eventId/members/:memberId')
  revoke(@CurrentSession() s: Session, @Param('eventId') id: string, @Param('memberId') m: string) {
    return this.members.revoke(s.userId, id, m);
  }
  @Post('events/:eventId/groups')
  createGroup(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(groupSchema)) b: GroupInput,
  ) {
    return this.members.upsertGroup(s.userId, id, b);
  }
  @Put('events/:eventId/groups/:groupId')
  updateGroup(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Param('groupId') g: string,
    @Body(new ZodPipe(groupSchema)) b: GroupInput,
  ) {
    return this.members.upsertGroup(s.userId, id, b, g);
  }
  @HttpCode(204)
  @Delete('events/:eventId/groups/:groupId')
  removeGroup(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Param('groupId') g: string,
  ) {
    return this.members.removeGroup(s.userId, id, g);
  }
  @Get('me/shared')
  shared(@CurrentSession() s: Session) {
    return this.members.sharedWithMe(s.userId);
  }
  @Get('workspaces/:ws/audit')
  audit(@CurrentSession() s: Session, @Param('ws') ws: string, @Query('before') before?: string) {
    return this.members.audit(s.userId, ws, before);
  }
}
