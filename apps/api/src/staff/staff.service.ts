import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { auditLog, workspaceInvites, workspaceMembers } from '@snap5/db';
import { STAFF_INVITE_TTL_DAYS, type CreateStaffInviteInput } from '@snap5/shared';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { ENV, type Env } from '../config/env';
import { DbService } from '../db/db.module';
import { PermissionService, UUID_RE } from '../permissions/permission.service';

export const hashToken = (token: string) =>
  createHash('sha256').update(token, 'utf8').digest('hex');

/** Show enough to recognise a contact without exposing it in full. */
export function maskContact(value: string): string {
  if (value.includes('@')) {
    const [local, domain] = value.split('@');
    return `${local!.slice(0, 2)}•••@${domain}`;
  }
  return `${value.slice(0, 5)}•••••${value.slice(-3)}`;
}

@Injectable()
export class StaffService {
  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Team members (any team member may view); pending invites are owner-only. */
  async team(userId: string, workspaceId: string) {
    const role = await this.permissions.assertWorkspace(userId, workspaceId, [
      'owner',
      'studio_staff',
    ]);
    return this.db.asUser(userId, async (tx) => {
      const members = await DbService.rows<{
        user_id: string;
        role: string;
        display_name: string | null;
        email: string | null;
        phone: string | null;
        joined_at: string;
      }>(tx, sql`select * from app.workspace_team(${workspaceId}::uuid)`);
      const invites =
        role === 'owner'
          ? await tx
              .select({
                id: workspaceInvites.id,
                email: workspaceInvites.targetEmail,
                phone: workspaceInvites.targetPhone,
                expiresAt: workspaceInvites.expiresAt,
                createdAt: workspaceInvites.createdAt,
              })
              .from(workspaceInvites)
              .where(
                and(
                  eq(workspaceInvites.workspaceId, workspaceId),
                  isNull(workspaceInvites.usedAt),
                  isNull(workspaceInvites.revokedAt),
                  gt(workspaceInvites.expiresAt, sql`now()`),
                ),
              )
              .orderBy(desc(workspaceInvites.createdAt))
          : [];
      return {
        viewerRole: role,
        members: members.map((m) => ({
          userId: m.user_id,
          role: m.role,
          name: m.display_name,
          // Team members see each other's contact masked; the owner (and you, for yourself) see it in full.
          email:
            m.email && (role === 'owner' || m.user_id === userId ? m.email : maskContact(m.email)),
          phone:
            m.phone && (role === 'owner' || m.user_id === userId ? m.phone : maskContact(m.phone)),
          joinedAt: m.joined_at,
          isYou: m.user_id === userId,
        })),
        invites: invites.map((i) => ({
          id: i.id,
          target: i.email ?? i.phone,
          expiresAt: i.expiresAt,
          createdAt: i.createdAt,
        })),
      };
    });
  }

  /**
   * Owner invites a team member. The raw token is returned once, inside the
   * link's #fragment (never sent to servers or logged); only its hash is stored.
   */
  async invite(userId: string, workspaceId: string, input: CreateStaffInviteInput) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + STAFF_INVITE_TTL_DAYS * 86_400_000);
    const target = input.email ?? input.phone!;
    const [row] = await this.db.asUser(userId, async (tx) => {
      const inserted = await tx
        .insert(workspaceInvites)
        .values({
          workspaceId,
          tokenHash: hashToken(token),
          targetEmail: input.email ?? null,
          targetPhone: input.phone ?? null,
          expiresAt,
          createdBy: userId,
        })
        .returning({ id: workspaceInvites.id });
      await tx.insert(auditLog).values({
        workspaceId,
        actorUserId: userId,
        action: 'staff.invite',
        entityType: 'workspace_invite',
        entityId: inserted[0]!.id,
        meta: { channel: input.email ? 'email' : 'phone', target: maskContact(target) },
      });
      return inserted;
    });
    return {
      id: row!.id,
      target,
      expiresAt: expiresAt.toISOString(),
      link: `${this.env.WEB_ORIGIN}/join/staff#token=${token}`,
    };
  }

  async revokeInvite(userId: string, workspaceId: string, inviteId: string) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    if (!UUID_RE.test(inviteId)) throw new NotFoundException();
    const n = await this.db.asUser(userId, async (tx) => {
      const updated = await tx
        .update(workspaceInvites)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(workspaceInvites.id, inviteId),
            eq(workspaceInvites.workspaceId, workspaceId),
            isNull(workspaceInvites.usedAt),
            isNull(workspaceInvites.revokedAt),
          ),
        )
        .returning({ id: workspaceInvites.id });
      if (updated.length) {
        await tx.insert(auditLog).values({
          workspaceId,
          actorUserId: userId,
          action: 'staff.invite_revoke',
          entityType: 'workspace_invite',
          entityId: inviteId,
        });
      }
      return updated.length;
    });
    if (!n) throw new NotFoundException();
  }

  /** Same error for every failure: unknown, used, expired, revoked or wrong person. */
  async accept(userId: string, token: string) {
    try {
      const rows = await this.db.asUser(userId, (tx) =>
        DbService.rows<{ ws: string }>(
          tx,
          sql`select app.accept_workspace_invite(${hashToken(token)}) as ws`,
        ),
      );
      return { workspaceId: rows[0]!.ws };
    } catch {
      throw new BadRequestException(
        'This invite link is not valid for your account. Ask the studio for a new one.',
      );
    }
  }

  /** Owner removes a team member. Access ends on their very next request. */
  async remove(userId: string, workspaceId: string, memberUserId: string) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    if (!UUID_RE.test(memberUserId)) throw new NotFoundException();
    if (memberUserId === userId) throw new BadRequestException('The owner cannot be removed');
    const n = await this.db.asUser(userId, async (tx) => {
      const updated = await tx
        .update(workspaceMembers)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, memberUserId),
            eq(workspaceMembers.role, 'studio_staff'),
            isNull(workspaceMembers.revokedAt),
          ),
        )
        .returning({ userId: workspaceMembers.userId });
      if (updated.length) {
        await tx.insert(auditLog).values({
          workspaceId,
          actorUserId: userId,
          action: 'staff.remove',
          entityType: 'workspace_member',
          entityId: memberUserId,
        });
      }
      return updated.length;
    });
    if (!n) throw new NotFoundException();
  }
}
