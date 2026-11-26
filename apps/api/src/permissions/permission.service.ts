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

export interface AccessLoader {
  load(userId: string, eventId: string): Promise<EventAccess | null>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The one central permission service. Answers: is this an active member?
 * is the action allowed for their role? Album-level and quota checks are
 * added in later sprints on top of this.
 */
@Injectable()
export class PermissionService {
  constructor(@Inject(DbService) private readonly source: DbService | AccessLoader) {}

  async loadAccess(userId: string, eventId: string): Promise<EventAccess | null> {
    if (!UUID_RE.test(eventId)) return null;
    if ('load' in this.source) return this.source.load(userId, eventId);
    const rows = await this.source.asUser(userId, (tx) =>
      tx.execute<{
        role: EventRole;
        workspace_id: string;
        workspace_type: WorkspaceType;
        host_can_upload: boolean;
        can_download: boolean;
      }>(sql`select * from app.event_access(${eventId}::uuid)`),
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

  /**
   * Throws 404 (not 403) when the user has no access at all, so callers
   * cannot probe which event ids exist in other tenants.
   */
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
}
