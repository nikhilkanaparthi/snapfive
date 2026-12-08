# Snapbase — operations runbook

## Local stack (no Docker)

```bash
pnpm db:init && pnpm postgres     # Postgres 16 in ./.data/postgres (Homebrew)
pnpm redis && pnpm storage        # Redis + MinIO (Homebrew), data in ./.data
pnpm storage:setup && pnpm db:migrate
pnpm emulators                    # Firebase Auth emulator (UI :4001)
pnpm --filter @snap5/api dev      # :4000
pnpm --filter @snap5/worker dev   # image/décor/notify/zip/lifecycle
pnpm --filter @snap5/web dev      # :3000
```

Invite messages land in `.data/outbox.log` locally. OTP codes: http://localhost:4001/auth.

## Roles

| Role           | Used by             | Can                                                                                   |
| -------------- | ------------------- | ------------------------------------------------------------------------------------- |
| `snap5_owner`  | migrations, backups | owns tables (never used by apps)                                                      |
| `snap5_app`    | API                 | RLS-enforced; no DELETE except access-grant join rows                                 |
| `snap5_worker` | worker              | reads what it processes; updates processing/status columns; purges only via functions |

## Daily lifecycle job

Runs 03:00 IST via BullMQ scheduler. Run now: `pnpm --filter @snap5/worker lifecycle:once` (prints a report).
Moves events forward only (active → grace → archived → deleted). Paying is the only way back.

## Backups & restore drill

- Backup: `pnpm db:backup` (custom-format, checksummed). Prod: schedule daily, copy to a separate versioned bucket, keep 35 daily / 12 monthly.
- Drill: `pnpm db:restore-drill` restores the latest backup into a scratch DB and checks row counts, migrations, and that RLS still holds. Run monthly and after every migration that changes grants.
- Photos: enable R2 bucket versioning/replication; the database backup does not contain photos.

## Load test

`API=… TOKEN=… EVENT=… k6 run infra/k6/gallery.js` (thresholds: p95 < 300/500 ms, < 1% errors).
Last local run (laptop, 1 API instance, 50 VUs): p95 35 ms, 0% errors, ~120 req/s.

## Incidents

- **Suspected data exposure:** revoke the user's/member's access (People panel or `revoked_at`), rotate any leaked invite by revoking it, check `/workspaces/:ws/audit`. DPDP: notify the Data Protection Board and affected users.
- **Payment received but plan missing:** webhook and client callback are idempotent; re-send the Razorpay webhook from the dashboard.
- **Worker backlog:** jobs retry 3× with backoff; photos stuck in `processing` after retries are marked `failed`.

## Production must-haves (env validation refuses to start without them)

Firebase service account, S3/R2 credentials + private bucket, Redis, Razorpay key/secret/webhook secret, seller GSTIN; DATABASE_URL must be the app role; no emulator; no embedded DB.
