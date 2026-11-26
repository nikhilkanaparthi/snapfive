import { describe, expect, it } from 'vitest';
import { ACTIONS, assignableRoles, can, type Action, type EventRole } from './roles';

const studio = (role: EventRole, extra = {}) => ({
  role,
  workspaceType: 'studio' as const,
  ...extra,
});
const personal = (role: EventRole, extra = {}) => ({
  role,
  workspaceType: 'personal' as const,
  ...extra,
});

describe('permission matrix', () => {
  it('owner can do everything', () => {
    for (const a of ACTIONS) expect(can(studio('owner'), a)).toBe(true);
    for (const a of ACTIONS) expect(can(personal('owner'), a)).toBe(true);
  });

  it('only the owner can delete, restore or transfer', () => {
    const ownerOnly: Action[] = ['content.delete', 'content.restore', 'event.transfer'];
    for (const role of ['studio_staff', 'host', 'viewer'] as const) {
      for (const a of ownerOnly) {
        expect(can(studio(role, { hostCanUpload: true, viewerCanDownload: true }), a)).toBe(false);
      }
    }
  });

  it('studio staff view, download, upload, invite', () => {
    for (const a of [
      'photo.view',
      'photo.download_original',
      'photo.upload',
      'member.invite',
    ] as const)
      expect(can(studio('studio_staff'), a)).toBe(true);
  });

  it('host upload is optional, originals allowed', () => {
    expect(can(studio('host'), 'photo.upload')).toBe(false);
    expect(can(studio('host', { hostCanUpload: true }), 'photo.upload')).toBe(true);
    expect(can(studio('host'), 'photo.download_original')).toBe(true);
    expect(can(studio('host'), 'member.invite')).toBe(true);
  });

  it('décor: owner, staff and host manage it; guests never', () => {
    expect(can(studio('owner'), 'decor.manage')).toBe(true);
    expect(can(studio('studio_staff'), 'decor.manage')).toBe(true);
    expect(can(studio('host'), 'decor.manage')).toBe(true);
    expect(can(studio('viewer', { viewerCanDownload: true }), 'decor.manage')).toBe(false);
  });

  it('viewer downloads only when allowed, never originals, never uploads/invites', () => {
    expect(can(studio('viewer'), 'photo.download')).toBe(false);
    expect(can(studio('viewer', { viewerCanDownload: true }), 'photo.download')).toBe(true);
    expect(can(studio('viewer', { viewerCanDownload: true }), 'photo.download_original')).toBe(
      false,
    );
    expect(can(studio('viewer'), 'photo.upload')).toBe(false);
    expect(can(studio('viewer'), 'member.invite')).toBe(false);
  });

  it('staff and host roles are invalid in personal workspaces', () => {
    for (const a of ACTIONS) {
      expect(can(personal('studio_staff'), a)).toBe(false);
      expect(can(personal('host', { hostCanUpload: true }), a)).toBe(false);
    }
  });
});

describe('assignableRoles (no privilege escalation)', () => {
  it('nobody can assign owner', () => {
    for (const r of ['owner', 'studio_staff', 'host', 'viewer'] as const)
      expect(assignableRoles(r, 'studio')).not.toContain('owner');
  });
  it('host cannot create staff; viewer cannot invite', () => {
    expect(assignableRoles('host', 'studio')).toEqual(['host', 'viewer']);
    expect(assignableRoles('viewer', 'studio')).toEqual([]);
  });
  it('personal owner can only invite viewers', () => {
    expect(assignableRoles('owner', 'personal')).toEqual(['viewer']);
  });
});
