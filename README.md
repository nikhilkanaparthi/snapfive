# Snapbase

Invite-only event photo hosting for studios and families. See `CLAUDE.md` for product and security rules.

## Layout

| Path              | What                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js marketing site, onboarding, studio dashboard preview, themed demo galleries (`/demo/{wedding,birthday,corporate,school,festival,custom}`) |
| `apps/api`        | NestJS API: Firebase auth guard, central `PermissionService` + `@RequireAction()`, per-request RLS context                                        |
| `apps/worker`     | BullMQ worker skeleton (image / zip / lifecycle queues)                                                                                           |
| `packages/shared` | `APP_NAME`, role/permission matrix (`can()`), event types + themes, plans, Zod schemas                                                            |
| `packages/db`     | Drizzle schema, SQL migrations incl. **row-level security**, cross-tenant test suite                                                              |

## Status

All roadmap sprints (0–5) and Phase 2 groundwork are built. See `docs/ops/runbook.md`
(running, backups, load test) and `docs/security/pentest-scope.md` (controls + test scope).

## Getting started (no Docker; Homebrew Postgres/Redis/MinIO/FFmpeg)

```bash
pnpm install && pnpm build && cp .env.example .env
pnpm db:init && pnpm postgres     # terminal 1
pnpm redis                        # terminal 2
pnpm storage                      # terminal 3, then: pnpm storage:setup && pnpm db:migrate
pnpm emulators                    # terminal 4 (OTP codes at http://localhost:4001/auth)
pnpm --filter @snap5/api dev      # terminal 5
pnpm --filter @snap5/worker dev   # terminal 6
pnpm --filter @snap5/web dev      # terminal 7 → http://localhost:3000
pnpm test                         # 200+ tests incl. RLS, API e2e, worker jobs
```

## Security model (Phase 0)

- API connects as `snap5_app` (non-owner, `NOBYPASSRLS`). User context is set with
  transaction-local `set_config('app.user_id')` from the verified Firebase token only.
- Every tenant table has RLS. No session context ⇒ zero rows.
- `snap5_app` has **no DELETE** privilege; soft deletes only, and a trigger lets only the
  workspace owner change `deleted_at`. `audit_log` is append-only.
- Triggers reject child rows whose `workspace_id` doesn't match their parent (forged tenant IDs).
- Unknown/foreign event IDs return 404, not 403 (no existence oracle).
