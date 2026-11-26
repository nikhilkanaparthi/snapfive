import { describe, expect, it } from 'vitest';
import { createInviteSchema, createWorkspaceSchema } from './schemas';

describe('schemas', () => {
  it('rejects unknown fields (no mass-assignment of e.g. workspaceId)', () => {
    const r = createWorkspaceSchema.safeParse({
      type: 'personal',
      name: 'Asha',
      phone: '+919876543210',
      workspaceId: 'x',
    });
    expect(r.success).toBe(false);
  });
  it('GSTIN is studio-only', () => {
    expect(
      createWorkspaceSchema.safeParse({
        type: 'personal',
        name: 'Asha',
        phone: '+919876543210',
        gstin: '27AAPFU0939F1ZV',
      }).success,
    ).toBe(false);
    expect(
      createWorkspaceSchema.safeParse({
        type: 'studio',
        name: 'Lumen',
        phone: '+919876543210',
        gstin: '27AAPFU0939F1ZV',
      }).success,
    ).toBe(true);
  });
  it('invites cannot grant owner or staff and must bind to one identity', () => {
    expect(createInviteSchema.safeParse({ role: 'owner', email: 'a@b.co' }).success).toBe(false);
    expect(createInviteSchema.safeParse({ role: 'studio_staff', email: 'a@b.co' }).success).toBe(
      false,
    );
    expect(
      createInviteSchema.safeParse({ role: 'viewer', email: 'a@b.co', channel: 'whatsapp' })
        .success,
    ).toBe(false);
    expect(createInviteSchema.safeParse({ role: 'viewer' }).success).toBe(false);
    expect(
      createInviteSchema.safeParse({ role: 'viewer', email: 'a@b.co', phone: '+919876543210' })
        .success,
    ).toBe(false);
    expect(createInviteSchema.safeParse({ role: 'host', phone: '+919876543210' }).success).toBe(
      true,
    );
  });
});

describe('staff invite schemas', () => {
  it('binds to exactly one identity and normalises email', async () => {
    const { createStaffInviteSchema } = await import('./schemas');
    expect(createStaffInviteSchema.safeParse({}).success).toBe(false);
    expect(
      createStaffInviteSchema.safeParse({ email: 'a@b.in', phone: '+919876543210' }).success,
    ).toBe(false);
    expect(createStaffInviteSchema.parse({ email: ' Editor@Lumen.IN ' })).toEqual({
      email: 'editor@lumen.in',
    });
  });
  it('accept token must be a 32-byte base64url value', async () => {
    const { acceptInviteSchema } = await import('./schemas');
    expect(acceptInviteSchema.safeParse({ token: 'short' }).success).toBe(false);
    expect(acceptInviteSchema.safeParse({ token: 'a'.repeat(43) }).success).toBe(true);
  });
});

describe('upload schemas', () => {
  it('rejects oversize files, unknown types and path tricks in names', async () => {
    const { createUploadSchema } = await import('./schemas');
    const base = {
      albumId: '00000000-0000-4000-8000-000000000001',
      size: 1000,
      contentType: 'image/jpeg',
    };
    expect(
      createUploadSchema.safeParse({ ...base, filename: 'a.jpg', size: 101 * 1024 * 1024 }).success,
    ).toBe(false);
    expect(
      createUploadSchema.safeParse({ ...base, filename: 'a.svg', contentType: 'image/svg+xml' })
        .success,
    ).toBe(false);
    expect(
      createUploadSchema.parse({ ...base, filename: '../../etc/pass\u0000wd.jpg' }).filename,
    ).toBe('passwd.jpg');
  });
});
