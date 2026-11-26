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
