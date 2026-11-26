import { z } from 'zod';
import { EVENT_ROLES, WORKSPACE_TYPES } from './roles';
import { EVENT_TYPES } from './event-types';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const INDIAN_PHONE = /^\+91[6-9]\d{9}$/;

export const phoneSchema = z.string().trim().regex(INDIAN_PHONE, 'Use +91 followed by 10 digits');

export const createWorkspaceSchema = z
  .object({
    type: z.enum(WORKSPACE_TYPES),
    name: z.string().trim().min(2).max(80),
    phone: phoneSchema,
    city: z.string().trim().max(60).optional(),
    gstin: z.string().trim().toUpperCase().regex(GSTIN, 'Invalid GSTIN').optional(),
    brandColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    subdomain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/)
      .optional(),
  })
  .strict()
  .refine((v) => v.type === 'studio' || (!v.gstin && !v.subdomain), {
    message: 'GSTIN and subdomain are studio-only',
  });
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const createEventSchema = z
  .object({
    type: z.enum(EVENT_TYPES),
    title: z.string().trim().min(2).max(120),
    eventDate: z.string().date().optional(),
    clientId: z.string().uuid().optional(),
    useAlbumTemplates: z.boolean().default(true),
  })
  .strict();
export type CreateEventInput = z.infer<typeof createEventSchema>;

export const createAlbumSchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();

export const createInviteSchema = z
  .object({
    role: z.enum(EVENT_ROLES).exclude(['owner']),
    email: z.string().trim().toLowerCase().email().optional(),
    phone: phoneSchema.optional(),
    albumIds: z.array(z.string().uuid()).max(100).optional(),
    canDownload: z.boolean().default(false),
  })
  .strict()
  .refine((v) => Boolean(v.email) !== Boolean(v.phone), {
    message: 'Invite must be bound to exactly one email or phone',
  });
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

/** Owner invites a studio team member, bound to exactly one email or phone. */
export const createStaffInviteSchema = z
  .object({ email: emailSchema.optional(), phone: phoneSchema.optional() })
  .strict()
  .refine((v) => Boolean(v.email) !== Boolean(v.phone), {
    message: 'Invite must be bound to exactly one email or phone',
  });
export type CreateStaffInviteInput = z.infer<typeof createStaffInviteSchema>;

export const acceptInviteSchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid invite token') })
  .strict();
