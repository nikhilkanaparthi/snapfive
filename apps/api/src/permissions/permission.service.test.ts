import 'reflect-metadata';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { PermissionService, type EventAccess } from './permission.service';

const EV = '00000000-0000-4000-8000-000000000200';
const svc = (access: EventAccess | null) => new PermissionService({ load: async () => access });
const base = {
  workspaceId: 'w',
  workspaceType: 'studio',
  hostCanUpload: false,
  canDownload: false,
} as const;

describe('PermissionService', () => {
  it('404s when user has no access (no existence oracle)', async () => {
    await expect(svc(null).assert('u', EV, 'photo.view')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('404s on non-uuid ids without touching the DB', async () => {
    await expect(
      svc({ ...base, role: 'owner' }).assert('u', "1' or 1=1", 'photo.view'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('403s when role lacks the action', async () => {
    await expect(
      svc({ ...base, role: 'studio_staff' }).assert('u', EV, 'content.delete'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      svc({ ...base, role: 'viewer' }).assert('u', EV, 'photo.download'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('allows permitted actions', async () => {
    await expect(
      svc({ ...base, role: 'owner' }).assert('u', EV, 'content.delete'),
    ).resolves.toMatchObject({ role: 'owner' });
    await expect(
      svc({ ...base, role: 'viewer', canDownload: true }).assert('u', EV, 'photo.download'),
    ).resolves.toBeTruthy();
  });
});
