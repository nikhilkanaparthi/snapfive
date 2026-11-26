import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  albumGrants,
  albums,
  and,
  auditLog,
  desc,
  eq,
  eventGroups,
  eventMembers,
  events,
  groupAlbums,
  gt,
  inArray,
  invites,
  isNull,
  sql,
  users,
  workspaces,
} from '@snap5/db';
import {
  APP_NAME,
  assignableRoles,
  EVENT_INVITE_TTL_DAYS,
  type CreateInviteInput,
  type GroupInput,
  type UpdateMemberInput,
} from '@snap5/shared';
import { randomBytes } from 'node:crypto';
import { ENV, type Env } from '../config/env';
import { DbService, type AppTx } from '../db/db.module';
import { PermissionService, UUID_RE, type EventAccess } from '../permissions/permission.service';
import { QueueService, QUEUES } from '../queue/queue.service';
import { hashToken, maskContact } from '../staff/staff.service';

const TEAM = new Set(['owner', 'studio_staff']);

@Injectable()
export class MembersService {
  private readonly log = new Logger('Members');

  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    private readonly queue: QueueService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Owner, staff and hosts manage people on an event (member.invite). */
  private async manage(userId: string, eventId: string): Promise<EventAccess> {
    return this.permissions.assert(userId, eventId, 'member.invite');
  }

  private allowedRoles(access: EventAccess) {
    return assignableRoles(access.role, access.workspaceType).filter(
      (r) => r === 'host' || r === 'viewer',
    );
  }

  private async checkAlbums(tx: AppTx, eventId: string, ids: string[] | undefined) {
    if (!ids?.length) return;
    const found = await tx
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.eventId, eventId), inArray(albums.id, ids), isNull(albums.deletedAt)));
    if (found.length !== new Set(ids).size) throw new BadRequestException('Unknown album');
  }

  private async checkGroup(tx: AppTx, eventId: string, groupId: string | null | undefined) {
    if (!groupId) return;
    const [g] = await tx
      .select({ id: eventGroups.id })
      .from(eventGroups)
      .where(
        and(
          eq(eventGroups.id, groupId),
          eq(eventGroups.eventId, eventId),
          isNull(eventGroups.deletedAt),
        ),
      );
    if (!g) throw new BadRequestException('Unknown group');
  }

  // ------------------------------------------------------------------ people
  async people(userId: string, eventId: string) {
    const access = await this.manage(userId, eventId);
    const isTeam = TEAM.has(access.role);
    return this.db.asUser(userId, async (tx) => {
      const rows = await DbService.rows<{
        member_id: string;
        user_id: string;
        role: 'host' | 'viewer';
        album_access: 'all' | 'selected';
        can_download: boolean;
        group_id: string | null;
        joined_at: string;
        display_name: string | null;
        email: string | null;
        phone: string | null;
      }>(tx, sql`select * from app.event_people(${eventId}::uuid)`);
      const ids = rows.map((r) => r.member_id);
      const grants = ids.length
        ? await tx.select().from(albumGrants).where(inArray(albumGrants.eventMemberId, ids))
        : [];
      const pending = await tx
        .select({
          id: invites.id,
          role: invites.role,
          email: invites.targetEmail,
          phone: invites.targetPhone,
          channel: invites.channel,
          expiresAt: invites.expiresAt,
          createdAt: invites.createdAt,
        })
        .from(invites)
        .where(
          and(
            eq(invites.eventId, eventId),
            isNull(invites.usedAt),
            isNull(invites.revokedAt),
            gt(invites.expiresAt, sql`now()`),
          ),
        )
        .orderBy(desc(invites.createdAt));
      const groups = await tx
        .select({ id: eventGroups.id, name: eventGroups.name })
        .from(eventGroups)
        .where(and(eq(eventGroups.eventId, eventId), isNull(eventGroups.deletedAt)));
      const ga = groups.length
        ? await tx
            .select()
            .from(groupAlbums)
            .where(
              inArray(
                groupAlbums.groupId,
                groups.map((g) => g.id),
              ),
            )
        : [];
      // Hosts are the studio's clients: they see contacts masked; the team sees them in full.
      const show = (v: string | null) => (v && !isTeam ? maskContact(v) : v);
      return {
        viewerRole: access.role,
        assignableRoles: this.allowedRoles(access),
        members: rows.map((r) => ({
          memberId: r.member_id,
          userId: r.user_id,
          role: r.role,
          albumAccess: r.album_access,
          albumIds: grants.filter((g) => g.eventMemberId === r.member_id).map((g) => g.albumId),
          canDownload: r.can_download,
          groupId: r.group_id,
          joinedAt: r.joined_at,
          name: r.display_name,
          email: show(r.email),
          phone: show(r.phone),
          isYou: r.user_id === userId,
        })),
        invites: pending.map((i) => ({ ...i, target: show(i.email ?? i.phone) })),
        groups: groups.map((g) => ({
          ...g,
          albumIds: ga.filter((x) => x.groupId === g.id).map((x) => x.albumId),
        })),
      };
    });
  }

  // ------------------------------------------------------------------ invites
  /**
   * Create a single-use invite bound to one phone/email and send it. The raw
   * token exists only in the link (#fragment) and the transient notify job; we
   * store just its SHA-256.
   */
  async invite(userId: string, eventId: string, input: CreateInviteInput) {
    const access = await this.manage(userId, eventId);
    if (!this.allowedRoles(access).includes(input.role))
      throw new ForbiddenException('You can’t invite that role');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + EVENT_INVITE_TTL_DAYS * 86_400_000);
    const channel = input.channel ?? (input.email ? 'email' : 'whatsapp');
    const ctx = await this.db.asUser(userId, async (tx) => {
      await this.checkAlbums(tx, eventId, input.albumIds);
      await this.checkGroup(tx, eventId, input.groupId);
      const [inv] = await tx
        .insert(invites)
        .values({
          workspaceId: access.workspaceId,
          eventId,
          role: input.role,
          tokenHash: hashToken(token),
          targetEmail: input.email ?? null,
          targetPhone: input.phone ?? null,
          albumIds: input.albumIds?.length ? input.albumIds : null,
          groupId: input.groupId ?? null,
          canDownload: input.role === 'host' ? true : input.canDownload,
          channel,
          expiresAt,
          createdBy: userId,
        })
        .returning({ id: invites.id });
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: 'member.invite',
        entityType: 'invite',
        entityId: inv!.id,
        meta: {
          eventId,
          role: input.role,
          channel,
          target: maskContact(input.email ?? input.phone!),
        },
      });
      const [info] = await tx
        .select({ title: events.title, wsName: workspaces.name, wsType: workspaces.type })
        .from(events)
        .innerJoin(workspaces, eq(workspaces.id, events.workspaceId))
        .where(eq(events.id, eventId));
      const [me] = await tx
        .select({ name: users.displayName, phone: users.phone })
        .from(users)
        .where(eq(users.id, userId));
      return { id: inv!.id, info: info!, inviter: me?.name ?? null };
    });
    const link = `${this.env.WEB_ORIGIN}/join/event#token=${token}`;
    if (channel !== 'link') {
      await this.queue
        .add(
          QUEUES.notify,
          'event-invite',
          {
            channel,
            to: input.email ?? input.phone,
            audience: ctx.info.wsType,
            vars: {
              inviter: ctx.inviter,
              studio: ctx.info.wsName,
              event: ctx.info.title,
              app: APP_NAME,
              link,
            },
          },
          { jobId: `invite-${ctx.id}` },
        )
        .catch((e) => this.log.error(`notify enqueue failed: ${(e as Error).message}`));
    }
    return {
      id: ctx.id,
      target: input.email ?? input.phone,
      channel,
      expiresAt: expiresAt.toISOString(),
      link,
    };
  }

  async revokeInvite(userId: string, eventId: string, inviteId: string) {
    const access = await this.manage(userId, eventId);
    if (!UUID_RE.test(inviteId)) throw new NotFoundException();
    await this.db.asUser(userId, async (tx) => {
      const r = await tx
        .update(invites)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(invites.id, inviteId),
            eq(invites.eventId, eventId),
            isNull(invites.usedAt),
            isNull(invites.revokedAt),
          ),
        )
        .returning({ id: invites.id });
      if (!r.length) throw new NotFoundException();
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: 'invite.revoke',
        entityType: 'invite',
        entityId: inviteId,
      });
    });
  }

  async accept(userId: string, token: string) {
    try {
      const rows = await this.db.asUser(userId, (tx) =>
        DbService.rows<{ ev: string }>(
          tx,
          sql`select app.accept_event_invite(${hashToken(token)}) as ev`,
        ),
      );
      return { eventId: rows[0]!.ev };
    } catch {
      throw new BadRequestException(
        'This invite link is not valid for your account. Ask for a new one.',
      );
    }
  }

  // ------------------------------------------------------------------ members
  private async target(tx: AppTx, eventId: string, memberId: string) {
    if (!UUID_RE.test(memberId)) throw new NotFoundException();
    const [m] = await tx
      .select()
      .from(eventMembers)
      .where(
        and(
          eq(eventMembers.id, memberId),
          eq(eventMembers.eventId, eventId),
          isNull(eventMembers.revokedAt),
        ),
      );
    if (!m) throw new NotFoundException();
    return m;
  }

  async updateMember(userId: string, eventId: string, memberId: string, input: UpdateMemberInput) {
    const access = await this.manage(userId, eventId);
    if (input.role && !this.allowedRoles(access).includes(input.role))
      throw new ForbiddenException('You can’t assign that role');
    await this.db.asUser(userId, async (tx) => {
      const m = await this.target(tx, eventId, memberId);
      if (access.role === 'host' && m.userId === userId && input.role === 'viewer') {
        throw new BadRequestException('Ask the owner to change your own role');
      }
      await this.checkAlbums(tx, eventId, input.albumIds);
      await this.checkGroup(tx, eventId, input.groupId);
      await tx
        .update(eventMembers)
        .set({
          ...(input.role ? { role: input.role } : {}),
          ...(input.albumAccess ? { albumAccess: input.albumAccess } : {}),
          ...(input.canDownload !== undefined ? { canDownload: input.canDownload } : {}),
          ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
        })
        .where(eq(eventMembers.id, memberId));
      if (input.albumIds) {
        await tx.delete(albumGrants).where(eq(albumGrants.eventMemberId, memberId));
        if (input.albumIds.length) {
          await tx.insert(albumGrants).values(
            input.albumIds.map((albumId) => ({
              eventMemberId: memberId,
              albumId,
              workspaceId: access.workspaceId,
            })),
          );
        }
      }
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: 'member.update',
        entityType: 'event_member',
        entityId: memberId,
        meta: { eventId, ...input },
      });
    });
    return this.people(userId, eventId);
  }

  /** Revocation: access ends on the member's very next request. */
  async revoke(userId: string, eventId: string, memberId: string) {
    const access = await this.manage(userId, eventId);
    await this.db.asUser(userId, async (tx) => {
      const m = await this.target(tx, eventId, memberId);
      if (access.role === 'host' && m.userId === userId)
        throw new BadRequestException('Ask the owner to remove you');
      await tx
        .update(eventMembers)
        .set({ revokedAt: new Date() })
        .where(eq(eventMembers.id, memberId));
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: 'member.revoke',
        entityType: 'event_member',
        entityId: memberId,
        meta: { eventId, role: m.role },
      });
    });
  }

  // ------------------------------------------------------------------ groups
  async upsertGroup(userId: string, eventId: string, input: GroupInput, groupId?: string) {
    const access = await this.manage(userId, eventId);
    await this.db.asUser(userId, async (tx) => {
      await this.checkAlbums(tx, eventId, input.albumIds);
      let id = groupId;
      if (id) {
        if (!UUID_RE.test(id)) throw new NotFoundException();
        const r = await tx
          .update(eventGroups)
          .set({ name: input.name })
          .where(
            and(
              eq(eventGroups.id, id),
              eq(eventGroups.eventId, eventId),
              isNull(eventGroups.deletedAt),
            ),
          )
          .returning({ id: eventGroups.id });
        if (!r.length) throw new NotFoundException();
        await tx.delete(groupAlbums).where(eq(groupAlbums.groupId, id));
      } else {
        const [g] = await tx
          .insert(eventGroups)
          .values({ workspaceId: access.workspaceId, eventId, name: input.name })
          .returning({ id: eventGroups.id });
        id = g!.id;
      }
      if (input.albumIds.length) {
        await tx.insert(groupAlbums).values(
          input.albumIds.map((albumId) => ({
            groupId: id!,
            albumId,
            workspaceId: access.workspaceId,
          })),
        );
      }
      await tx.insert(auditLog).values({
        workspaceId: access.workspaceId,
        actorUserId: userId,
        action: groupId ? 'group.update' : 'group.create',
        entityType: 'event_group',
        entityId: id,
        meta: { eventId, albums: input.albumIds.length },
      });
    });
    return this.people(userId, eventId);
  }

  async removeGroup(userId: string, eventId: string, groupId: string) {
    await this.manage(userId, eventId);
    if (!UUID_RE.test(groupId)) throw new NotFoundException();
    await this.db.asUser(userId, async (tx) => {
      const r = await tx
        .update(eventGroups)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(eventGroups.id, groupId),
            eq(eventGroups.eventId, eventId),
            isNull(eventGroups.deletedAt),
          ),
        )
        .returning({ id: eventGroups.id });
      if (!r.length) throw new NotFoundException();
      await tx
        .update(eventMembers)
        .set({ groupId: null })
        .where(and(eq(eventMembers.eventId, eventId), eq(eventMembers.groupId, groupId)));
    });
  }

  // ------------------------------------------------------------------ guests' home
  async sharedWithMe(userId: string) {
    return this.db.asUser(userId, (tx) =>
      DbService.rows<{
        event_id: string;
        title: string;
        type: string;
        event_date: string | null;
        role: string;
        workspace_name: string;
        workspace_type: string;
      }>(tx, sql`select * from app.my_shared_events()`),
    );
  }

  /** Owner's activity log. */
  async audit(userId: string, workspaceId: string, before?: string) {
    await this.permissions.assertWorkspace(userId, workspaceId, ['owner']);
    if (before && Number.isNaN(Date.parse(before))) throw new BadRequestException();
    return this.db.asUser(userId, (tx) =>
      DbService.rows<{
        id: string;
        action: string;
        entity_type: string;
        entity_id: string | null;
        meta: Record<string, unknown> | null;
        created_at: string;
        actor_name: string | null;
        actor_contact: string | null;
      }>(
        tx,
        sql`select * from app.audit_feed(${workspaceId}::uuid, ${before ?? null}::timestamptz, 100)`,
      ),
    );
  }
}
