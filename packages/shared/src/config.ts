/** Single source of truth for the product name. Change here, not in copy. */
export const APP_NAME = 'Snapbase';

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

// ---------- Sprint 5: lifecycle, downloads, billing ----------
/** Read-only grace after a plan ends (CLAUDE.md: 15–30 days). PLACEHOLDER: confirm. */
export const GRACE_DAYS = 21;
/** After grace, events are archived (owner-only) for this long, then deleted. */
export const ARCHIVE_DAYS = 30;
/** Free trial length for new workspaces (with TRIAL_STORAGE_BYTES). PLACEHOLDER: confirm. */
export const TRIAL_DAYS = 30;
/** ZIP links expire after this many hours (within the 24–72h policy). */
export const ZIP_TTL_HOURS = 48;
/** Max size of one ZIP part. */
export const ZIP_PART_BYTES = 2 * 1024 * 1024 * 1024;
/** GST on SaaS (SAC 998315 — hosting & IT infrastructure). Plan prices are GST-inclusive. */
export const GST_RATE_PERCENT = 18;
export const GST_SAC = '998315';
