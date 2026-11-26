/**
 * Per-event roles and the permission matrix from CLAUDE.md.
 * This is the ONLY place permission rules live; the API guard, the UI and the
 * tests all call `can()`. Database RLS is a second, independent layer.
 */
export const WORKSPACE_TYPES = ['studio', 'personal'] as const;
export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];

export const EVENT_ROLES = ['owner', 'studio_staff', 'host', 'viewer'] as const;
export type EventRole = (typeof EVENT_ROLES)[number];

export const ACTIONS = [
  'event.view',
  'photo.view',
  'photo.download',
  'photo.download_original',
  'photo.upload',
  'member.invite',
  'content.delete',
  'content.restore',
  'event.transfer',
  /** Manage event theme & background décor (owner, studio staff, host). */
  'decor.manage',
] as const;
export type Action = (typeof ACTIONS)[number];

export interface PermissionContext {
  role: EventRole;
  workspaceType: WorkspaceType;
  /** Event setting: may hosts upload? (CLAUDE.md: "optional") */
  hostCanUpload?: boolean;
  /** Owner allowed downloads for this viewer/guest. */
  viewerCanDownload?: boolean;
}

/** Roles that make sense in each workspace type. */
export function isRoleValidForWorkspace(role: EventRole, type: WorkspaceType): boolean {
  if (type === 'personal') return role === 'owner' || role === 'viewer';
  return true;
}

export function can(ctx: PermissionContext, action: Action): boolean {
  if (!isRoleValidForWorkspace(ctx.role, ctx.workspaceType)) return false;

  switch (ctx.role) {
    case 'owner':
      return true;
    case 'studio_staff':
      return (
        action !== 'content.delete' && action !== 'content.restore' && action !== 'event.transfer'
      );
    case 'host':
      switch (action) {
        case 'event.view':
        case 'photo.view':
        case 'photo.download':
        case 'photo.download_original':
        case 'member.invite':
        case 'decor.manage':
          return true;
        case 'photo.upload':
          return ctx.hostCanUpload === true;
        default:
          return false;
      }
    case 'viewer':
      switch (action) {
        case 'event.view':
        case 'photo.view':
          return true; // album-level grants are checked separately
        case 'photo.download':
          return ctx.viewerCanDownload === true; // web-size only, never originals
        default:
          return false;
      }
  }
}

/** Which roles may an inviter hand out? Prevents privilege escalation via invites. */
export function assignableRoles(inviter: EventRole, type: WorkspaceType): EventRole[] {
  if (!isRoleValidForWorkspace(inviter, type)) return [];
  const byInviter: Record<EventRole, EventRole[]> = {
    owner: ['studio_staff', 'host', 'viewer'],
    studio_staff: ['host', 'viewer'],
    host: ['host', 'viewer'],
    viewer: [],
  };
  return byInviter[inviter].filter((r) => isRoleValidForWorkspace(r, type));
}
