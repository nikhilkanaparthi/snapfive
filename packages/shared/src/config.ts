/** Single source of truth for the product name. Change here, not in copy. */
export const APP_NAME = 'Snap5';

/** Signed URL lifetime bounds (security rule #2: 5–15 minutes). */
export const SIGNED_URL_TTL = { minSeconds: 300, maxSeconds: 900 } as const;

/** Soft-deleted content is restorable for this many days, then purged. */
export const TRASH_RETENTION_DAYS = 30;

/** Plan expiry reminder schedule (days before end). */
export const EXPIRY_REMINDER_DAYS = [30, 7, 1] as const;

/** Read-only grace period after a plan ends. */
export const GRACE_PERIOD_DAYS = { min: 15, max: 30 } as const;

/** ZIP download links live this long, tied to the requesting user. */
export const ZIP_LINK_TTL_HOURS = { min: 24, max: 72 } as const;

/** Step-up: risky actions need a sign-in no older than this (CLAUDE.md rule 7). */
export const STEP_UP_MAX_AGE_SECONDS = 300;

/** Staff invite links expire after this many days. */
export const STAFF_INVITE_TTL_DAYS = 7;

/** Largest single photo we accept (originals from pro cameras; RAW is out of scope). */
export const MAX_PHOTO_BYTES = 100 * 1024 * 1024;

/** Accepted upload types; the worker re-checks real type via magic bytes. */
export const ALLOWED_PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
  'image/webp',
] as const;

/** Multipart upload part size (S3 minimum is 5 MiB except the last part). */
export const UPLOAD_PART_BYTES = 10 * 1024 * 1024;

/**
 * Storage a workspace gets before buying a plan.
 * PLACEHOLDER — confirm the free/trial allowance with the business. Sprint 5
 * replaces this with purchased plans (storage × period).
 */
export const TRIAL_STORAGE_BYTES = 2 * 1024 * 1024 * 1024;

/** Event invite links expire after this many days. */
export const EVENT_INVITE_TTL_DAYS = 7;
