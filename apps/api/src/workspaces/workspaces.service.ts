import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { auditLog, users, workspaceMembers, workspaces } from '@snap5/db';
import { APP_NAME, type CreateWorkspaceInput } from '@snap5/shared';
import { and, eq, isNull } from '@snap5/db';
import { ENV, type Env } from '../config/env';
import { DbService } from '../db/db.module';
import { PermissionService } from '../permissions/permission.service';

export interface WorkspaceSummary {
  id: string;
  type: 'studio' | 'personal';
  name: string;
  role: 'owner' | 'studio_staff';
}

const isUniqueViolation = (e: unknown) =>
  (e as { code?: string })?.code === '23505' ||
  (e as { cause?: { code?: string } })?.cause?.code === '23505';

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Private beta: only allow-listed (verified) phones/emails may create workspaces. */
  private async assertBetaAccess(userId: string) {
    const list = (this.env.BETA_ALLOWLIST ?? '')
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    if (!list.length) return;
    const [u] = await this.db.asUser(userId, (tx) =>
      tx.select({ phone: users.phone, email: users.email }).from(users).where(eq(users.id, userId)),
    );
    const ids = [u?.phone, u?.email].filter(Boolean).map((x) => x!.toLowerCase());
    if (!ids.some((x) => list.includes(x))) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'beta_closed',
        message: `${APP_NAME} is in private beta. We’ll let you in soon!`,
      });
    }
  }

  /**
   * Creates the workspace and the owner's membership in ONE transaction, under
   * RLS as the signed-in user. owner_user_id always comes from the session.
   */
  async create(userId: string, input: CreateWorkspaceInput): Promise<WorkspaceSummary> {
    await this.assertBetaAccess(userId);
    try {
      return await this.db.asUser(userId, async (tx) => {
        const [ws] = await tx
          .insert(workspaces)
          .values({
            type: input.type,
            name: input.name,
            phone: input.phone,
            city: input.city,
            gstin: input.gstin,
            brandColor: input.brandColor,
            subdomain: input.subdomain,
            ownerUserId: userId,
          })
          .returning({ id: workspaces.id, type: workspaces.type, name: workspaces.name });
        await tx.insert(workspaceMembers).values({ workspaceId: ws!.id, userId, role: 'owner' });
        await tx.insert(auditLog).values({
          workspaceId: ws!.id,
          actorUserId: userId,
          action: 'workspace.create',
          entityType: 'workspace',
          entityId: ws!.id,
          meta: { type: input.type },
        });
        return { ...ws!, role: 'owner' as const };
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          input.type === 'personal'
            ? 'You already have a personal account'
            : 'That subdomain is taken',
        );
      }
      throw e;
    }
  }

  /** Workspaces where the user is an active team member (RLS-scoped). */
  listMine(userId: string): Promise<WorkspaceSummary[]> {
    return this.db.asUser(userId, (tx) =>
      tx
        .select({
          id: workspaces.id,
          type: workspaces.type,
          name: workspaces.name,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
        .where(
          and(
            eq(workspaceMembers.userId, userId),
            isNull(workspaceMembers.revokedAt),
            isNull(workspaces.deletedAt),
          ),
        )
        .orderBy(workspaces.createdAt),
    );
  }

  async get(userId: string, workspaceId: string) {
    const role = await this.permissions.assertWorkspace(userId, workspaceId, [
      'owner',
      'studio_staff',
    ]);
    const [ws] = await this.db.asUser(userId, (tx) =>
      tx
        .select({
          id: workspaces.id,
          type: workspaces.type,
          name: workspaces.name,
          city: workspaces.city,
          brandColor: workspaces.brandColor,
          subdomain: workspaces.subdomain,
        })
        .from(workspaces)
        .where(and(eq(workspaces.id, workspaceId), isNull(workspaces.deletedAt))),
    );
    if (!ws) throw new NotFoundException();
    return { ...ws, role };
  }
}
