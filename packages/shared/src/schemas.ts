import { z } from 'zod';
import { WORKSPACE_TYPES } from './roles';
import { EVENT_TYPES } from './event-types';
import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES } from './config';
import { normalizeMobile } from './phone';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
/** Any country's mobile number, stored in E.164 (e.g. +919876543210, +447911123456). */
export const phoneSchema = z
  .string()
  .trim()
  .max(32)
  .transform((v, ctx) => {
    const e164 = normalizeMobile(v);
    if (!e164) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid mobile number for the selected country',
      });
      return z.NEVER;
    }
    return e164;
  });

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

export const INVITE_CHANNELS = ['whatsapp', 'sms', 'email', 'link'] as const;

/** Event invite (host or guest), bound to exactly one phone or email. */
export const createInviteSchema = z
  .object({
    role: z.enum(['host', 'viewer']),
    email: z.string().trim().toLowerCase().email().optional(),
    phone: phoneSchema.optional(),
    channel: z.enum(INVITE_CHANNELS).optional(),
    albumIds: z.array(z.string().uuid()).max(100).optional(),
    groupId: z.string().uuid().optional(),
    canDownload: z.boolean().default(false),
  })
  .strict()
  .refine((v) => Boolean(v.email) !== Boolean(v.phone), {
    message: 'Invite must be bound to exactly one email or phone',
  })
  .refine((v) => !(v.email && (v.channel === 'whatsapp' || v.channel === 'sms')), {
    message: 'WhatsApp and SMS need a phone number',
  })
  .refine((v) => !(v.phone && v.channel === 'email'), { message: 'Email needs an email address' });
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

// ---------- Sprint 2: clients, events, albums, uploads ----------

const uuid = z.string().uuid();

export const createClientSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    phone: phoneSchema.optional(),
    email: emailSchema.optional(),
  })
  .strict();
export type CreateClientInput = z.infer<typeof createClientSchema>;
export const updateClientSchema = createClientSchema.partial().strict();

export const updateEventSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    eventDate: z.string().date().nullable().optional(),
    hostCanUpload: z.boolean().optional(),
    clientId: uuid.nullable().optional(),
  })
  .strict();
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const updateAlbumSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .strict();

/** Keep a display-safe filename: no paths, no control chars, bounded length. */
export const filenameSchema = z
  .string()
  .transform((s) =>
    s
      .split(/[\\/]/)
      .pop()!
      // eslint-disable-next-line no-control-regex -- stripping control chars is the point
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 200),
  )
  .pipe(z.string().min(1));

export const createUploadSchema = z
  .object({
    albumId: uuid,
    filename: filenameSchema,
    size: z.number().int().positive().max(MAX_PHOTO_BYTES, 'File is too large (max 100 MB)'),
    contentType: z.enum(ALLOWED_PHOTO_TYPES, {
      message: 'Only JPEG, PNG, HEIC and WebP photos are supported',
    }),
  })
  .strict();
export type CreateUploadInput = z.infer<typeof createUploadSchema>;

export const completeUploadSchema = z
  .object({
    uploadId: z.string().min(1).max(1024),
    parts: z
      .array(
        z
          .object({
            PartNumber: z.number().int().min(1).max(10_000),
            ETag: z.string().min(1).max(200),
          })
          .strict(),
      )
      .min(1)
      .max(10_000),
  })
  .strict();
export type CompleteUploadInput = z.infer<typeof completeUploadSchema>;

export const idListSchema = z.object({ ids: z.array(uuid).min(1).max(500) }).strict();

// ---------- Sprint 4: members & groups ----------
export const updateMemberSchema = z
  .object({
    role: z.enum(['host', 'viewer']).optional(),
    albumAccess: z.enum(['all', 'selected']).optional(),
    albumIds: z.array(uuid).max(100).optional(),
    canDownload: z.boolean().optional(),
    groupId: uuid.nullable().optional(),
  })
  .strict();
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

export const groupSchema = z
  .object({ name: z.string().trim().min(1).max(60), albumIds: z.array(uuid).max(100) })
  .strict();
export type GroupInput = z.infer<typeof groupSchema>;

// ---------- Sprint 5: downloads & billing ----------
export const createZipSchema = z.object({ albumId: uuid.optional() }).strict();
export const createOrderSchema = z
  .object({ planId: z.string().min(3).max(40), eventId: uuid.optional() })
  .strict();
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export const verifyPaymentSchema = z
  .object({
    razorpay_order_id: z.string().min(5).max(60),
    razorpay_payment_id: z.string().min(5).max(60),
    razorpay_signature: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
