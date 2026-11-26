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
    originalBytes: bigint('original_bytes', { mode: 'number' }).notNull(),
    mimeType: text('mime_type'),
    width: integer('width'),
    height: integer('height'),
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
