# Snapbase — Event Photo Hosting SaaS — Project Guide for Claude

Product name: **Snapbase** (renamed from Snap5 on 2026-12-08). Use it in UI copy, emails and
WhatsApp templates. Keep the brand name in one config constant (`APP_NAME`) so it can change
without code edits. Internal identifiers still say `snap5` (`@snap5/*` packages, `snap5_*`
database roles, Firebase project `snap5-dev`, repo folder); they are never shown to users.

## What we are building

A secure, multi-tenant SaaS where photo studios, event companies and individuals buy
**prepaid storage for a fixed period** to host photos from **any event** (weddings,
birthdays, corporate events, school events, festivals, custom), and share them
**only with people they invite**. Market: India first (UPI, WhatsApp, DPDP Act).

Priorities, in order: **1. Security/privacy 2. Profitability 3. Speed for a small team.**

## Domain model

- **Workspace** = tenant. Type `studio` (owner + staff, has clients) or `personal`
  (one person who signed up).
- **Client** (studio workspaces only) → has many **Events**.
- Personal workspace → has many Events directly.
- **Event** → **Albums** → **Photos**. Event types (wedding, birthday, corporate,
  school, festival, custom) only pre-fill album templates and wording. Nothing is
  wedding-specific.
- One global **User** identity; access is granted **per event** via `event_members`.

## Roles and permissions (per event)

| Role           | Who                                                                        | View           | Download        | Upload   | Invite | Delete                        |
| -------------- | -------------------------------------------------------------------------- | -------------- | --------------- | -------- | ------ | ----------------------------- |
| Owner          | account that created the event (studio, or person in a personal workspace) | yes            | originals       | yes      | yes    | **only role that can delete** |
| Studio staff   | **studio workspaces only** (photographers, editors)                        | yes            | yes             | yes      | yes    | no                            |
| Host           | the studio's client for that event; can be more than one person            | yes            | originals       | optional | yes    | no                            |
| Viewer / Guest | anyone invited by owner or host                                            | granted albums | if owner allows | no       | no     | no                            |

- There is **no co-host role**. A second client person (partner, parent) is added as another Host.
- In a personal workspace the owner is the host; only Owner and Viewer/Guest apply.
- Roles enum: `owner | studio_staff | host | viewer` (guest = viewer with restricted albums/downloads).

- Deletes go to a 30-day trash (`deleted_at`), restorable by owner, then purged
  (incl. thumbnails, ZIPs). Every delete/restore is audit-logged.
- Ownership can be transferred (e.g. studio → client).

## Onboarding and audience language

- First onboarding question sets `workspaces.type`: "I'm a photographer or studio" → `studio`;
  "I'm sharing my own event" → `personal`.
- Studio onboarding: name/city/phone → logo, colour, subdomain → GSTIN (optional) → invite team
  → first client → first event → studio plan (pooled) → upload → "Deliver to client".
- Personal onboarding: name/phone → first event → event plan → upload → "Invite people".
- All UI/email/WhatsApp copy comes from next-intl namespaces `studio` and `personal`
  (never scattered if/else). Same setup supports Hindi later.
- Key terms — Studio: Studio, Team members, Clients, Client (host), Guests, "Deliver to client",
  Studio plan, tax invoice with GSTIN. Personal: My account, My events, You (host),
  "People you've invited", "Invite people", Event plan, receipt.
- Guests see studio branding ("Photos by <Studio>") or the person ("Shared by <Name>").
- Personal → studio upgrade allowed (events carry over); studio → personal blocked while it has clients.

## Non-negotiable security rules

1. R2 bucket is private; public access blocked. Object keys are random UUIDs under
   `tenants/{workspace_id}/events/{event_id}/{original|web|thumb}/`.
2. Photos are only ever served via **short-lived signed URLs (5–15 min)**, issued
   after a permission check. Photo bytes never pass through our API.
3. **Postgres row-level security on every tenant table.** Tenant/user context is set
   per request from the verified session only — never from URL params or body.
4. Every request goes through one central permission service (NestJS guards):
   active member? album granted? action allowed? download size allowed?
5. Never trust IDs from the client — always verify ownership (prevent IDOR).
6. Login: Firebase Auth (Google + phone OTP); ID tokens verified server-side.
   Invites are single-use, expiring, hashed, and bound to the invited phone/email.
7. No mandatory MFA / authenticator app for anyone (product decision). Owners and staff
   may opt in later. Hosts and guests sign in with Google or phone OTP only.
   **Step-up re-verification** instead: risky actions (whole-event/album original ZIP
   download, delete, ownership transfer, adding studio staff) require a sign-in within the
   last 5 minutes, checked server-side from the ID token's `auth_time`
   (`@RequireRecentAuth()`). No new-device alerts (product decision).
8. Strip GPS/EXIF from web-size copies. Validate real file type (magic bytes).
   Videos too: drop all metadata (`-map_metadata -1`); duration/size checked with ffprobe.
   FFmpeg/ffprobe run sandboxed: local file input only (`-protocol_whitelist file`),
   CPU/memory/time limits, no network.
9. Secrets only via environment/secrets manager. Never commit keys.
10. Cross-tenant, role, invite and revocation tests must pass on every CI run.

## Business rules

- Plans = storage size × hosting period (prepaid). Studios can have a pooled plan.
- Quota is checked **before** issuing an upload URL (count originals only).
- Lifecycle: active → reminders (30/7/1 days) → grace (read-only, 15–30 days)
  → archived → deleted. Daily job drives transitions.
- Payments: Razorpay; verify webhook signatures and amounts server-side; GST invoices.
- Downloads: single photo = signed URL; albums/events = background ZIP job,
  split into parts, link tied to the requesting user, expires in 24–72h.

## Event themes and background décor (Sprint 3)

- **Who:** Owner, studio staff and Host manage décor (`decor.manage` action; independent of
  the host photo-upload setting). Viewers never manage décor.
- **Items:** up to **10 décor items per theme** — images, or videos **≤60s**. An event has one
  theme; any album can override it with its own theme.
- **Playback:** items roll in the background — crossfade, slow zoom (Ken Burns) on images,
  **5–15s** each, manual reorder or shuffle.
- **Vibe presets:** `royal | floral | minimal | party | corporate | custom` set fonts, colours
  and overlay. Event type only pre-selects a default preset (e.g. wedding → royal).
- **Overlay:** dark / light / blur with a strength value, so text and photos stay readable.
- **Placement:** full-screen on the event welcome page + album headers; optionally
  dimmed/blurred behind the photo grid.
- **Music:** optional host-uploaded background track, **off by default, tap-to-play** (never
  autoplay). Uploader confirms they have rights to it (terms of use).
- **Worker:** FFmpeg → 720p + 1080p H.264 MP4, **audio stripped**, bitrate capped, poster
  frame; images → WebP. Music → AAC, duration/size capped.
- **Client:** videos `muted loop playsinline`; 720p on mobile; **poster-only** on slow network,
  Data Saver or `prefers-reduced-motion`. Load only the current + next item; **photos load
  before décor**. Signed URLs are refreshed before expiry for long-open pages.
- **Storage & quota:** same private bucket, key prefix
  `tenants/{workspace_id}/events/{event_id}/decor/`, signed URLs only. Counts toward quota
  (original upload size) after a **per-event free allowance (500 MB)**; quota checked before
  the upload URL is issued.
- **Tables** (both carry `workspace_id` + RLS; soft delete via `deleted_at`):
  - `themes` — event_id, album_id (NULL = event-level), preset, colours, font, overlay
    (mode + strength), transition, interval_sec (5–15), placement, shuffle,
    music_asset_id. One theme per event and per album (partial unique indexes).
  - `theme_media` — theme_id, kind (`image|video|audio`), object_key, poster_key, width,
    height, duration_sec, bytes, sort_order, status (`pending|ready|failed`).
- **Visibility:** an album's theme and its media follow that album's grants. A guest must
  never see décor for an album that wasn't shared with them.

## Tech stack

- Monorepo: pnpm + Turborepo, TypeScript everywhere
- `apps/web` — Next.js (App Router), Tailwind, shadcn/ui, TanStack Query, Uppy (S3 multipart), PhotoSwipe
- `apps/api` — NestJS, Zod validation, Firebase Admin SDK, AWS SDK v3 S3 client (for R2)
- `apps/worker` — BullMQ workers: sharp, exifr, archiver, file-type, FFmpeg/ffprobe (décor video/audio)
- `packages/db` — Drizzle ORM, migrations, RLS policies
- `packages/shared` — types, permission rules, Zod schemas
- PostgreSQL, Redis, Cloudflare R2 + CDN, MSG91/Gupshup (SMS/WhatsApp), Amazon SES, Razorpay
- Docker + docker-compose for local dev (Postgres, Redis, MinIO as local R2 stand-in)
- GitHub Actions CI; Terraform later; Sentry for errors
- Tests: Vitest (unit/API incl. security tests), Playwright (E2E), k6 (load)

## Roadmap

Status (2026-11-26): Phase 0 and Sprints 1–5 built on stacked branches (`sprint-1` … `sprint-5`,
`phase-2`); Phase 2 groundwork done (restore drill, k6 load test, CSP, private-beta allowlist,
draft legal pages, pen-test scope). External pen test and legal review still to do.

- **Phase 0 (foundation):** monorepo, docker-compose, base schema with RLS, CI, lint/format.
- **Sprint 1:** auth (Google + phone OTP), workspace sign-up (studio/personal), staff roles, cross-tenant test suite.
- **Sprint 2:** clients, events, albums, owner-only delete + trash, direct multipart upload, quota checks.
- **Sprint 3:** image worker (thumb/web/HEIC/EXIF), usage tracking, gallery with signed URLs,
  **event themes & background décor** (vibe presets, décor upload + FFmpeg pipeline, player,
  album overrides, music) — adds ~1–2 weeks.
- **Sprint 4:** invites (WhatsApp/SMS/email), roles/groups/per-album access, members page, revocation, audit log.
- **Sprint 5:** downloads (single + ZIP jobs), plans + Razorpay, lifecycle job.
- **Phase 2:** pen test, load test, backups/restore drill, legal, private beta.

## How to work in this repo

- Build one sprint at a time; propose a short plan before large changes.
- Every feature ships with tests, including permission/isolation tests.
- Keep business logic in services; controllers stay thin.
- Use migrations for every schema change; never edit applied migrations.
- Explain any security-relevant decision in the PR/commit message.
