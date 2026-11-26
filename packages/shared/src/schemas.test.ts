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
  it('invites cannot grant owner and must bind to one identity', () => {
    expect(createInviteSchema.safeParse({ role: 'owner', email: 'a@b.co' }).success).toBe(false);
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
