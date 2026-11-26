# Snap5

Invite-only event photo hosting for studios and families. See `CLAUDE.md` for product and security rules.

## Layout

| Path              | What                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js marketing site, onboarding, studio dashboard preview, themed demo galleries (`/demo/{wedding,birthday,corporate,school,festival,custom}`) |
| `apps/api`        | NestJS API: Firebase auth guard, central `PermissionService` + `@RequireAction()`, per-request RLS context                                        |
| `apps/worker`     | BullMQ worker skeleton (image / zip / lifecycle queues)                                                                                           |
| `packages/shared` | `APP_NAME`, role/permission matrix (`can()`), event types + themes, plans, Zod schemas                                                            |
| `packages/db`     | Drizzle schema, SQL migrations incl. **row-level security**, cross-tenant test suite                                                              |

## Getting started

```bash
pnpm install
pnpm build                      # builds shared + db first
pnpm --filter @snap5/web dev    # http://localhost:3000 (no backend needed)
pnpm test                       # incl. RLS suite on embedded Postgres (PGlite)
```

Full stack (needs Docker): `cp .env.example .env && pnpm infra:up && pnpm db:migrate && pnpm dev`.

## Security model (Phase 0)

- API connects as `snap5_app` (non-owner, `NOBYPASSRLS`). User context is set with
  transaction-local `set_config('app.user_id')` from the verified Firebase token only.
- Every tenant table has RLS. No session context ⇒ zero rows.
- `snap5_app` has **no DELETE** privilege; soft deletes only, and a trigger lets only the
  workspace owner change `deleted_at`. `audit_log` is append-only.
- Triggers reject child rows whose `workspace_id` doesn't match their parent (forged tenant IDs).
- Unknown/foreign event IDs return 404, not 403 (no existence oracle).
