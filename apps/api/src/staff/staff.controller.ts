import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  acceptInviteSchema,
  createStaffInviteSchema,
  type CreateStaffInviteInput,
} from '@snap5/shared';
import { CurrentSession, RequireRecentAuth, type Session } from '../auth/session';
import { ZodPipe } from '../common/zod.pipe';
import { StaffService } from './staff.service';

@Controller()
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('workspaces/:workspaceId/team')
  team(@CurrentSession() s: Session, @Param('workspaceId') ws: string) {
    return this.staff.team(s.userId, ws);
  }

  /** Adding staff grants access to every client's photos: step-up required. */
  @RequireRecentAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('workspaces/:workspaceId/staff-invites')
  invite(
    @CurrentSession() s: Session,
    @Param('workspaceId') ws: string,
    @Body(new ZodPipe(createStaffInviteSchema)) body: CreateStaffInviteInput,
  ) {
    return this.staff.invite(s.userId, ws, body);
  }

  @HttpCode(204)
  @Delete('workspaces/:workspaceId/staff-invites/:inviteId')
  revokeInvite(
    @CurrentSession() s: Session,
    @Param('workspaceId') ws: string,
    @Param('inviteId') id: string,
  ) {
    return this.staff.revokeInvite(s.userId, ws, id);
  }

  @HttpCode(204)
  @Delete('workspaces/:workspaceId/members/:userId')
  remove(
    @CurrentSession() s: Session,
    @Param('workspaceId') ws: string,
    @Param('userId') member: string,
  ) {
    return this.staff.remove(s.userId, ws, member);
  }

  /** Strict limit: slows token guessing (tokens are 256-bit anyway). */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('staff-invites/accept')
  accept(
    @CurrentSession() s: Session,
    @Body(new ZodPipe(acceptInviteSchema)) body: { token: string },
  ) {
    return this.staff.accept(s.userId, body.token);
  }
}
