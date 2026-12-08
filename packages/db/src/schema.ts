import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Every tenant table carries `workspace_id` so RLS policies and object keys
 * (tenants/{workspace_id}/...) can be checked without joins.
 * Soft deletes use `deleted_at`; the app DB role has no DELETE privilege.
 */

export const workspaceType = pgEnum('workspace_type', ['studio', 'personal']);
export const workspaceRole = pgEnum('workspace_role', ['owner', 'studio_staff']);
export const eventRole = pgEnum('event_role', ['owner', 'studio_staff', 'host', 'viewer']);
export const eventType = pgEnum('event_type', [
  'wedding',
  'birthday',
  'corporate',
  'school',
  'festival',
  'custom',
]);
export const lifecycleStatus = pgEnum('lifecycle_status', [
  'active',
  'grace',
  'archived',
  'deleted',
]);
export const albumAccess = pgEnum('album_access', ['all', 'selected']);
export const vibePreset = pgEnum('vibe_preset', [
  'royal',
  'floral',
  'minimal',
  'party',
  'corporate',
  'custom',
]);
export const themeFont = pgEnum('theme_font', ['serif', 'serif_italic', 'sans']);
export const overlayMode = pgEnum('overlay_mode', ['dark', 'light', 'blur']);
export const themeTransition = pgEnum('theme_transition', ['crossfade', 'zoom']);
export const themePlacement = pgEnum('theme_placement', ['cover', 'cover_and_grid']);
export const zipStatus = pgEnum('zip_status', ['queued', 'building', 'ready', 'failed', 'expired']);
export const zipQuality = pgEnum('zip_quality', ['original', 'web']);
export const orderStatus = pgEnum('order_status', ['created', 'paid', 'failed']);
export const subscriptionStatus = pgEnum('subscription_status', [
  'active',
  'grace',
  'archived',
  'deleted',
]);
export const mediaKind = pgEnum('media_kind', ['image', 'video', 'audio']);
export const photoStatus = pgEnum('photo_status', ['pending', 'processing', 'ready', 'failed']);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  firebaseUid: text('firebase_uid').notNull().unique(),
  email: text('email'),
  phone: text('phone'),
  displayName: text('display_name'),
  mfaEnrolled: boolean('mfa_enrolled').notNull().default(false),
  createdAt: createdAt(),
});

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: workspaceType('type').notNull(),
    name: text('name').notNull(),
    subdomain: text('subdomain').unique(),
    city: text('city'),
    phone: text('phone'),
    gstin: text('gstin'),
    brandColor: text('brand_color'),
    logoKey: text('logo_key'),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  // A person has at most one personal workspace (studios may run several).
  (t) => [
    uniqueIndex('one_personal_workspace_per_user')
      .on(t.ownerUserId)
      .where(sql`type = 'personal'`),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: workspaceRole('role').notNull(),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index().on(t.userId)],
);

/**
 * Workspace-level invites for studio staff. Single-use, expiring, stored as a
 * SHA-256 hash, bound to exactly one phone or email (security rule #6).
 * Redeemed only via app.accept_workspace_invite().
 */
export const workspaceInvites = pgTable(
  'workspace_invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    role: workspaceRole('role').notNull().default('studio_staff'),
    tokenHash: text('token_hash').notNull().unique(),
    targetEmail: text('target_email'),
    targetPhone: text('target_phone'),
    expiresAt: ts('expires_at').notNull(),
    usedAt: ts('used_at'),
    usedBy: uuid('used_by').references(() => users.id),
    revokedAt: ts('revoked_at'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.workspaceId),
    check(
      'ws_invite_bound_to_identity',
      sql`(${t.targetEmail} IS NOT NULL) <> (${t.targetPhone} IS NOT NULL)`,
    ),
    check('ws_invite_staff_only', sql`${t.role} = 'studio_staff'`),
  ],
);

export const clients = pgTable(
  'clients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    name: text('name').notNull(),
    phone: text('phone'),
    email: text('email'),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index().on(t.workspaceId)],
);

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    clientId: uuid('client_id').references(() => clients.id),
    type: eventType('type').notNull(),
    title: text('title').notNull(),
    eventDate: date('event_date'),
    hostCanUpload: boolean('host_can_upload').notNull().default(false),
    status: lifecycleStatus('status').notNull().default('active'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index().on(t.workspaceId)],
);

export const eventMembers = pgTable(
  'event_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: eventRole('role').notNull(),
    albumAccess: albumAccess('album_access').notNull().default('all'),
    canDownload: boolean('can_download').notNull().default(false),
    /** Guest group (e.g. "Bride's family"); its albums are granted to the member. */
    groupId: uuid('group_id'),
    invitedBy: uuid('invited_by').references(() => users.id),
    createdAt: createdAt(),
    revokedAt: ts('revoked_at'),
  },
  (t) => [unique().on(t.eventId, t.userId), index().on(t.userId)],
);

export const albums = pgTable(
  'albums',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index().on(t.eventId)],
);

export const albumGrants = pgTable(
  'album_grants',
  {
    eventMemberId: uuid('event_member_id')
      .notNull()
      .references(() => eventMembers.id),
    albumId: uuid('album_id')
      .notNull()
      .references(() => albums.id),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.eventMemberId, t.albumId] })],
);

export const photos = pgTable(
  'photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    albumId: uuid('album_id')
      .notNull()
      .references(() => albums.id),
    /** Random UUID used in the R2 key; never derived from user input. */
    objectKey: uuid('object_key').notNull().unique().defaultRandom(),
    /** Original filename, sanitised; for display and downloads only (never used in keys). */
    filename: text('filename'),
    /** S3 multipart upload id while status = 'pending'. */
    uploadId: text('upload_id'),
    takenAt: ts('taken_at'),
    /** Bytes of the derived copies (usage/cost tracking; quota counts originals only). */
    webBytes: bigint('web_bytes', { mode: 'number' }),
    thumbBytes: bigint('thumb_bytes', { mode: 'number' }),
    originalBytes: bigint('original_bytes', { mode: 'number' }).notNull(),
    mimeType: text('mime_type'),
    width: integer('width'),
    height: integer('height'),
    /** Main colours (#rrggbb, most dominant first), set by the image worker. */
    colors: jsonb('colors').$type<string[]>(),
    status: photoStatus('status').notNull().default('pending'),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index().on(t.albumId), index().on(t.workspaceId)],
);

export const invites = pgTable(
  'invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    role: eventRole('role').notNull(),
    /** SHA-256 of the token; the raw token is only ever in the invite link. */
    tokenHash: text('token_hash').notNull().unique(),
    targetEmail: text('target_email'),
    targetPhone: text('target_phone'),
    albumIds: jsonb('album_ids').$type<string[]>(),
    canDownload: boolean('can_download').notNull().default(false),
    groupId: uuid('group_id'),
    channel: text('channel'),
    expiresAt: ts('expires_at').notNull(),
    usedAt: ts('used_at'),
    revokedAt: ts('revoked_at'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'invite_bound_to_identity',
      sql`(${t.targetEmail} IS NOT NULL) <> (${t.targetPhone} IS NOT NULL)`,
    ),
    check('invite_not_owner', sql`${t.role} <> 'owner'`),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    meta: jsonb('meta'),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.workspaceId, t.createdAt)],
);

/**
 * Event theme & background décor (CLAUDE.md "Event themes and background
 * décor"). One theme per event (album_id NULL) and optionally one per album
 * (album override).
 */
export const themes = pgTable(
  'themes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    albumId: uuid('album_id').references(() => albums.id),
    preset: vibePreset('preset').notNull().default('minimal'),
    accent: text('accent').notNull().default('#c9a45c'),
    font: themeFont('font').notNull().default('serif'),
    overlayMode: overlayMode('overlay_mode').notNull().default('dark'),
    overlayStrength: integer('overlay_strength').notNull().default(35),
    transition: themeTransition('transition').notNull().default('crossfade'),
    intervalSec: integer('interval_sec').notNull().default(8),
    placement: themePlacement('placement').notNull().default('cover'),
    shuffle: boolean('shuffle').notNull().default(false),
    musicMediaId: uuid('music_media_id'),
    musicEnabled: boolean('music_enabled').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [
    uniqueIndex('one_event_theme')
      .on(t.eventId)
      .where(sql`album_id IS NULL AND deleted_at IS NULL`),
    uniqueIndex('one_album_theme')
      .on(t.albumId)
      .where(sql`album_id IS NOT NULL AND deleted_at IS NULL`),
    check('theme_interval', sql`${t.intervalSec} BETWEEN 5 AND 15`),
    check('theme_overlay', sql`${t.overlayStrength} BETWEEN 0 AND 80`),
    check('theme_accent', sql`${t.accent} ~ '^#[0-9a-fA-F]{6}$'`),
  ],
);

export const themeMedia = pgTable(
  'theme_media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    themeId: uuid('theme_id')
      .notNull()
      .references(() => themes.id),
    kind: mediaKind('kind').notNull(),
    objectKey: uuid('object_key').notNull().unique().defaultRandom(),
    posterKey: uuid('poster_key'),
    filename: text('filename'),
    mimeType: text('mime_type'),
    width: integer('width'),
    height: integer('height'),
    durationSec: integer('duration_sec'),
    /** Original upload size (counts toward quota beyond the free décor allowance). */
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
    processedBytes: bigint('processed_bytes', { mode: 'number' }),
    sortOrder: integer('sort_order').notNull().default(0),
    status: photoStatus('status').notNull().default('pending'),
    uploadId: text('upload_id'),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index().on(t.themeId), index().on(t.eventId)],
);

/** Guest groups: a named set of albums shared with a set of guests. */
export const eventGroups = pgTable(
  'event_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    name: text('name').notNull(),
    createdAt: createdAt(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index().on(t.eventId)],
);

export const groupAlbums = pgTable(
  'group_albums',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => eventGroups.id),
    albumId: uuid('album_id')
      .notNull()
      .references(() => albums.id),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.albumId] })],
);

/** Album/event ZIP downloads: built by the worker, tied to the requesting user. */
export const zipExports = pgTable(
  'zip_exports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    albumId: uuid('album_id').references(() => albums.id),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id),
    quality: zipQuality('quality').notNull(),
    /** Snapshot of exactly the photos the requester could see at request time. */
    photoIds: uuid('photo_ids').array().notNull(),
    status: zipStatus('status').notNull().default('queued'),
    parts: jsonb('parts').$type<{ key: string; bytes: number; count: number }[]>(),
    totalBytes: bigint('total_bytes', { mode: 'number' }),
    error: text('error'),
    expiresAt: ts('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.requestedBy), index().on(t.eventId)],
);

/** Razorpay orders; amounts in paise. */
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id').references(() => events.id),
    planId: text('plan_id').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    razorpayOrderId: text('razorpay_order_id').unique(),
    razorpayPaymentId: text('razorpay_payment_id').unique(),
    status: orderStatus('status').notNull().default('created'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    paidAt: ts('paid_at'),
  },
  (t) => [index().on(t.workspaceId)],
);

/** Prepaid storage × period. Studio plans are pooled (event_id NULL). */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    eventId: uuid('event_id').references(() => events.id),
    planId: text('plan_id').notNull(),
    storageBytes: bigint('storage_bytes', { mode: 'number' }).notNull(),
    startsAt: ts('starts_at').notNull(),
    endsAt: ts('ends_at').notNull(),
    status: subscriptionStatus('status').notNull().default('active'),
    orderId: uuid('order_id').references(() => orders.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.workspaceId)],
);

/** GST tax invoices (studios with GSTIN) and receipts (personal). */
export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id),
  orderId: uuid('order_id')
    .notNull()
    .unique()
    .references(() => orders.id),
  number: text('number').notNull().unique(),
  kind: text('kind').notNull(), // 'tax_invoice' | 'receipt'
  buyerName: text('buyer_name').notNull(),
  buyerGstin: text('buyer_gstin'),
  description: text('description').notNull(),
  taxablePaise: integer('taxable_paise').notNull(),
  cgstPaise: integer('cgst_paise').notNull().default(0),
  sgstPaise: integer('sgst_paise').notNull().default(0),
  igstPaise: integer('igst_paise').notNull().default(0),
  totalPaise: integer('total_paise').notNull(),
  issuedAt: ts('issued_at').notNull().defaultNow(),
});

/** Lifecycle reminders already sent (prevents duplicates across daily runs). */
export const lifecycleNotices = pgTable(
  'lifecycle_notices',
  {
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => subscriptions.id),
    kind: text('kind').notNull(),
    sentAt: ts('sent_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.subscriptionId, t.kind] })],
);
