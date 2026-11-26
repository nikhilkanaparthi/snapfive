import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { can, type Action, type EventRole, type WorkspaceType } from '@snap5/shared';
import { sql } from 'drizzle-orm';
import { DbService } from '../db/db.module';

export interface EventAccess {
  role: EventRole;
  workspaceId: string;
  workspaceType: WorkspaceType;
  hostCanUpload: boolean;
  canDownload: boolean;
}

export type WorkspaceRole = 'owner' | 'studio_staff';

export interface AccessLoader {
  load(userId: string, eventId: string): Promise<EventAccess | null>;
  workspaceRole?(userId: string, workspaceId: string): Promise<WorkspaceRole | null>;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The one central permission service. Answers: is this an active member?
 * is the action allowed for their role? Album-level and quota checks are
 * layered on top in later sprints. Every "no access at all" answer is a 404
 * so callers cannot probe which ids exist in other tenants.
 */
@Injectable()
export class PermissionService {
  constructor(@Inject(DbService) private readonly source: DbService | AccessLoader) {}

  async loadAccess(userId: string, eventId: string): Promise<EventAccess | null> {
    if (!UUID_RE.test(eventId)) return null;
    if ('load' in this.source) return this.source.load(userId, eventId);
    const rows = await this.source.asUser(userId, (tx) =>
      DbService.rows<{
        role: EventRole;
        workspace_id: string;
        workspace_type: WorkspaceType;
        host_can_upload: boolean;
        can_download: boolean;
      }>(tx, sql`select * from app.event_access(${eventId}::uuid)`),
    );
    const r = rows[0];
    return r
      ? {
          role: r.role,
          workspaceId: r.workspace_id,
          workspaceType: r.workspace_type,
          hostCanUpload: r.host_can_upload,
          canDownload: r.can_download,
        }
      : null;
  }

  async assert(userId: string, eventId: string, action: Action): Promise<EventAccess> {
    const access = await this.loadAccess(userId, eventId);
    if (!access) throw new NotFoundException();
    const allowed = can(
      {
        role: access.role,
        workspaceType: access.workspaceType,
        hostCanUpload: access.hostCanUpload,
        viewerCanDownload: access.canDownload,
      },
      action,
    );
    if (!allowed) throw new ForbiddenException();
    return access;
  }

  async workspaceRole(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
    if (!UUID_RE.test(workspaceId)) return null;
    if ('load' in this.source)
      return (await this.source.workspaceRole?.(userId, workspaceId)) ?? null;
    const rows = await this.source.asUser(userId, (tx) =>
      DbService.rows<{ role: WorkspaceRole | null }>(
        tx,
        sql`select app.workspace_role(${workspaceId}::uuid) as role`,
      ),
    );
    return rows[0]?.role ?? null;
  }

  /** 404 if not a team member; 403 if a member without one of `roles`. */
  async assertWorkspace(
    userId: string,
    workspaceId: string,
    roles: WorkspaceRole[],
  ): Promise<WorkspaceRole> {
    const role = await this.workspaceRole(userId, workspaceId);
    if (!role) throw new NotFoundException();
    if (!roles.includes(role)) throw new ForbiddenException();
    return role;
  }
}
