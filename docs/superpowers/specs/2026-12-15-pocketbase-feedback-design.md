# Design Document: Externalize User Feedback to PocketBase with Resend Alerts

- **Date:** 2026-12-15
- **Status:** Approved
- **Author:** Marc & AI Agent
- **Related Roadmap Item:** `#F.4`
- **Related ADRs:**
  - [ADR 0002: Decouple Core Domain from Auxiliary Integrations](../../adr/0002-decouple-core-from-auxiliary-integrations.md)
  - [ADR 0004: Code Quality and Security Tooling](../../adr/0004-code-quality-and-security-tooling.md)
  - [ADR 0008: Role-Based Authorization over Granular Permissions](../../adr/0008-role-based-authorization-over-granular-permissions.md)
  - [ADR 0009: Versioned Prisma Migrate Workflow](../../adr/0009-versioned-prisma-migrate-workflow.md)
  - [ADR 0010: Dokploy / Docker Primary Hosting](../../adr/0010-dokploy-docker-primary-hosting.md)
  - [ADR 0011: Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)
  - [ADR 0012: Multi-Team URL Routing & Isolation on Dokploy](../../adr/0012-dokploy-multi-team-routing-strategy.md)
  - [ADR 0013: Rate-Limiting and PIN-Abuse Architecture](../../adr/0013-rate-limiting-and-pin-abuse-architecture.md)
  - [ADR 0014: Automated Dokploy S3 Backups & Restore Verification](../../adr/0014-automated-dokploy-s3-backups.md)
  - [ADR 0015: Hybrid Type-Aware ESLint, Vitest V8 Coverage & SonarQube Cloud CI](../../adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md)
  - [ADR 0016: Externalize User Feedback Persistence and Alerts to Self-Hosted PocketBase](../../adr/0016-external-pocketbase-feedback-backend.md)

---

## 1. Intent & Work Size

**Work Size:** Project (database migration, Next.js capability & Server Action refactor, removal of legacy admin feedback UI/storage, external PocketBase contract & deployment guide, and documentation sync).

Per [ADR 0016](../../adr/0016-external-pocketbase-feedback-backend.md), **be-quiz** currently stores user bug reports, ideas, and questions inside its team quiz PostgreSQL database (`Feedback` table) and exposes them in `/admin/feedback` to regular Team Admins (`ADMIN`). This mixes developer/ops diagnostics into team data, exposes user screenshots to team captains who do not monitor `/admin/feedback`, and provides no immediate alert when a report arrives.

This design removes all feedback persistence, screenshot storage, and triage UI from **be-quiz** in a single clean release, retaining only:

1. **`FeedbackWidget.tsx`** (rendered only when the `feedback` capability is enabled per `ADR 0002`), and
2. **`submitFeedbackAction`**, refactored into a stateless server-side intake forwarder that enforces `ADR 0013` rate limits and magic-byte image checks before forwarding multipart submissions over HTTP to an independently hosted, version-pinned **PocketBase** instance on Dokploy.

PocketBase lives completely outside the **be-quiz** codebase and CI pipeline—owning its own SQLite database, screenshot storage (`/pb_data`), maintainer-only triage dashboard (`/_/`), and `onRecordAfterCreateSuccess` hook that sends immediate **Resend** email alerts (`notify.marcbogaerts.be`) whenever a feedback record is committed.

---

## 2. Goals, Non-Goals, Anti-Goals, and Constraints

### Goals

- **Capability-Gated Widget (`ADR 0002`):** Add `feedback: boolean` to `AppCapabilities` (`ENABLE_FEEDBACK === "true"` plus `POCKETBASE_FEEDBACK_URL` and `POCKETBASE_FEEDBACK_TOKEN`). When disabled, omit `<FeedbackWidget />` in `src/app/layout.tsx` so local dev, CI, and minimal deployments hide the floating trigger cleanly.
- **Stateless Append-Only Intake in `be-quiz`:** Keep `FeedbackWidget.tsx` and `submitFeedbackAction` (`src/actions/feedbackActions.ts`), enforcing validation, `ADR 0013` rate limits (`feedback_member`, `feedback_ip`, `feedback_ip_unidentified`), and `detectImageMimeType` magic-byte checks before forwarding `FormData` to PocketBase with a write-only `X-Feedback-Token` header.
- **Complete Legacy Removal in `be-quiz` (1-Step Release):**
  - Drop `Feedback` model, `FeedbackCategory` enum, and `Member.feedbacks` from `prisma/schema.prisma` via a versioned Prisma SQL migration (`npm run db:migrate`). Existing production `Feedback` rows are explicitly discarded without backup.
  - Delete `src/app/admin/feedback/page.tsx`, `src/components/AdminFeedbackClient.tsx`, and `src/lib/feedbackStorage.ts`.
  - Remove `toggleFeedbackResolvedAction` and `deleteFeedbackAction` from `src/actions/feedbackActions.ts`.
  - Remove the `Feedback & Problemen` card, `openFeedbackCount` query, and `MessageSquare` import from `src/app/admin/page.tsx`.
  - Remove `feedback` references from `src/lib/db.ts` singleton guard, `src/lib/storagePruner.ts`, and `src/lib/events/types.ts` (`asset.uploaded` becomes `category: "flyer"` only).
  - Delete obsolete feedback tests (`tests/db/feedbackSchema.test.ts`, `tests/ui/adminFeedbackView.test.tsx`) and update all affected unit, integration, component (including all 17 test files constructing `AppCapabilities` literals and `tests/components/ResponsiveLayout.test.tsx` / `tests/unit/storageUploadEvents.test.ts`), and Playwright E2E tests (`tests/e2e-browser/helpers/e2eDb.ts`, `tests/e2e-browser/a11y-viewports.spec.ts`).
- **External PocketBase Deployment Guide (`docs/deployment/pocketbase-feedback.md`):**
  - Document the standalone Dokploy PocketBase Compose setup (version-pinned container image, `/pb_data` volume + Backblaze B2 backup, `feedback` collection schema, append-only API rules, and `pb_hooks/feedback.pb.js` Resend email script) without embedding PocketBase runtime containers or CI jobs inside the **be-quiz** repo.
- **Documentation & Environment Sync:** Update `.env.example`, `docker-compose.prod.yml`, `DEPLOYMENT.md`, `docs/api/openapi.yaml`, `docs/architecture/overview.md`, `docs/architecture/roles-and-permissions.md`, `docs/database/schema.md`, `docs/deployment/overview.md`, `docs/infrastructure/overview.md`, `docs/infrastructure/backing-services.md`, `docs/integrations.md`, and `docs/roadmap.md`.

### Non-Goals

- **No Data Migration or Retention of Legacy `Feedback` Rows:** Confirmed by Marc—prior `Feedback` rows in `be-quiz` PostgreSQL can be discarded cleanly when `prisma migrate deploy` drops `"Feedback"`.
- **No PocketBase Runtime Code or CI Jobs Inside `be-quiz`:** PocketBase is a separate operational service deployed independently on Dokploy; **be-quiz** does not carry PocketBase Dockerfiles, `pb_hooks` source files, or PocketBase CI smoke jobs.
- **No Custom Maintainer Web UI in `be-quiz`:** PocketBase's built-in authenticated superuser dashboard (`/_/`) is the maintainer portal.
- **No Browser-to-PocketBase Direct Submission:** Keeping `submitFeedbackAction` as a server-side proxy avoids exposing `POCKETBASE_FEEDBACK_TOKEN` to the client bundle, preserves `ADR 0013` per-member/per-IP rate limits, and avoids cross-origin CORS setup.

### Anti-Goals

- **Zero Maintenance DB / Resend Secrets in `be-quiz`:** `be-quiz` must never hold `RESEND_API_KEY`, `MAINTAINER_EMAIL`, or SQL credentials to the maintenance database.
- **Zero Quiz `domainEvents` Coupling:** Feedback forwarding must never emit or subscribe to `domainEvents` (`src/lib/events/`).
- **Zero New `be-quiz` npm Dependencies:** Forward to PocketBase using Node's built-in `fetch` and `FormData`; do not add `pocketbase` JS SDK or `resend` SDK to `package.json`.
- **Zero Granular DB Permissions (`ADR 0008`):** Do not add `MAINTAINER` to Prisma `Role`.

### Constraints

- `tests/` runs under Vitest `environment: "node"` (`vitest.config.ts`) without `jsdom`.
- `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) must pass cleanly:
  - Any types/functions exported from `src/lib/pocketbaseFeedback.ts` must either be consumed in `src/` or kept module-internal so `knip:prod` reports zero unused production exports.
  - Test and doc placeholder values for `POCKETBASE_FEEDBACK_TOKEN` / `RESEND_API_KEY` must not match `secretlint` secret patterns.
- PocketBase container image documented in `docs/deployment/pocketbase-feedback.md` must pin an explicit `0.x.y` version tag (never `:latest`).

---

## 3. Approaches Considered

1. **Keep `Feedback` in Quiz PostgreSQL + Quiz `domainEvents` Resend Subscriber _(Rejected)_** — Pollutes quiz DB and team backups with developer telemetry, couples email dispatch to quiz `domainEvents`, and keeps reports inside `/admin`.
2. **Second PostgreSQL Database (`MAINTENANCE_DATABASE_URL`) in `be-quiz` _(Rejected)_** — Gives `be-quiz` direct SQL write access and schema coupling to the maintenance DB, requires a second Prisma client/migration pipeline, and keeps Resend secrets inside `be-quiz`.
3. **Sentry Free Developer Plan _(Rejected)_** — Introduces a 30-day retention cap, external SaaS hosting, disables built-in mobile screenshots, or requires bundling `@sentry/nextjs` in the browser.
4. **Self-Hosted PocketBase on Dokploy + Thin `be-quiz` Intake Proxy _(Selected — `ADR 0016`)_** — Isolates maintenance storage (`/pb_data`), maintainer UI (`/_/`), and Resend `onRecordAfterCreateSuccess` alerting into a ~25 MB RAM standalone service outside **be-quiz**, with strictly append-only intake from `be-quiz`, unlimited retention, and B2 backup parity.

---

## 4. Architecture & Detailed Design

### 4.1 Capability Registry & Layout Gating (`src/features/capabilities/`, `src/app/layout.tsx`)

- **`src/features/capabilities/types.ts`:** Add `feedback: boolean;` to `AppCapabilities`.
- **`src/features/capabilities/CapabilitiesContext.tsx`:** Add `feedback: false` to `defaultCapabilities`.
- **`src/features/capabilities/capabilities.ts`:**
  ```ts
  const hasFeedbackTarget = Boolean(
    env.POCKETBASE_FEEDBACK_URL?.trim() && env.POCKETBASE_FEEDBACK_TOKEN?.trim()
  );
  // inside returned object:
  feedback: env.ENABLE_FEEDBACK === "true" && hasFeedbackTarget,
  ```
- **`src/app/layout.tsx`:** Conditionally render `<FeedbackWidget />` only when `capabilities.feedback` is `true`:
  ```tsx
  {
    capabilities.feedback && <FeedbackWidget currentMemberName={sessionMember?.name} />;
  }
  ```
  Wait—in actual TSX inside `CapabilitiesProvider`, write `{capabilities.feedback && <FeedbackWidget currentMemberName={sessionMember?.name} />}` without a trailing semicolon. `FeedbackWidget.tsx` itself does **not** check `useCapabilities().feedback` so standalone component tests (e.g. `tests/components/AuthPinAccessibility.test.tsx`) continue rendering `<FeedbackWidget />` directly without requiring a capability override wrapper.

### 4.2 PocketBase Intake Client & `submitFeedbackAction` (`src/lib/pocketbaseFeedback.ts`, `src/actions/feedbackActions.ts`)

Create a focused server module `src/lib/pocketbaseFeedback.ts` (keep internal helper types unexported unless imported by `src/actions/feedbackActions.ts` so `knip:prod` passes cleanly):

- **Input Contract (`forwardFeedbackToPocketBase(payload)`):**
  - `category`: `"BUG" | "IDEA" | "QUESTION"`
  - `message`: `string`
  - `pageUrl`: `string`
  - `userAgent`: `string | null`
  - `memberName`: `string | null`
  - `appOrigin`: `string`
  - `screenshot`: `{ buffer: Buffer; mimeType: "image/jpeg" | "image/png" | "image/webp" } | null`
- **Endpoint & Transport:**
  - Reads `POCKETBASE_FEEDBACK_URL` (trailing slashes trimmed) and `POCKETBASE_FEEDBACK_TOKEN`, posting to `${baseUrl}/api/collections/feedback/records`.
  - Builds standard global `FormData`: appends `category`, `message`, `pageUrl`, `appOrigin`, `isResolved: "false"`, optional `userAgent`, optional `memberName`, and optional `screenshot` (`new Blob([new Uint8Array(screenshot.buffer)], { type: screenshot.mimeType })`, filename `screenshot.${ext}` where `image/jpeg -> jpg`, `image/png -> png`, `image/webp -> webp`).
  - Sends header `X-Feedback-Token: <token>` (never logged) with `AbortSignal.timeout(10_000)`.
- **Error Isolation:** Non-`2xx` responses or network/timeout exceptions log structured diagnostics (`status`, target URL origin only, safe error message—never `POCKETBASE_FEEDBACK_TOKEN`) and return `{ ok: false }`. On `2xx`, parses `{ id?: string }` safely and returns `{ ok: true, feedbackId }`.
- **`submitFeedbackAction(formData: FormData)` in `src/actions/feedbackActions.ts`:**
  1. Validates `message` (`3..2000` trimmed chars), `category` (`"BUG" | "IDEA" | "QUESTION"`, defaulting to `"BUG"`), `pageUrl` (sliced to `500`), `userAgent` (nullable, sliced to `500`).
  2. Checks `getCapabilities().feedback`; if `false`, returns `{ success: false, error: "Feedback is momenteel uitgeschakeld." }` before consuming rate-limit points.
  3. Resolves `sessionMember = await getSessionMember().catch(() => null)` and `appOrigin = await getAppOriginFromHeaders()` (from `src/lib/requestUrl.ts`, which safely falls back to `APP_URL` / `"http://localhost:3000"` outside a Next.js request context).
  4. Consumes `ADR 0013` rate limits (`feedback_member`, `feedback_ip`, `feedback_ip_unidentified`) via `src/lib/rateLimit.ts`.
  5. Enforces `2 MB` (anon) / `5 MB` (authenticated) size cap and `detectImageMimeType` magic-byte check (`image/jpeg`, `image/png`, `image/webp`), passing the validated `Buffer` + `mimeType` directly to `forwardFeedbackToPocketBase(...)` with zero disk or Vercel Blob writes.
  6. Returns `{ success: true, feedbackId }` on `ok: true`, or `{ success: false, error: "Fout bij versturen van feedback. Probeer het later opnieuw." }` on `ok: false`.
  7. Remove `toggleFeedbackResolvedAction` and `deleteFeedbackAction` completely.

### 4.3 Legacy Removal, Prisma Schema Cleanup & Test Updates

- **`prisma/schema.prisma`:** Delete `enum FeedbackCategory`, `model Feedback`, and `feedbacks Feedback[]` on `model Member`.
- **Migration (`ADR 0009`):** Generate `prisma/migrations/<timestamp>_remove_feedback_model/migration.sql` dropping `"Feedback"` and `"FeedbackCategory"`.
- **`src/lib/db.ts`:** Update the `globalForPrisma.prisma` hot-reload guard from `"feedback" in globalForPrisma.prisma` to `"quiz" in globalForPrisma.prisma`.
- **Deleted Files:**
  - `src/app/admin/feedback/page.tsx`
  - `src/components/AdminFeedbackClient.tsx`
  - `src/lib/feedbackStorage.ts`
  - `tests/db/feedbackSchema.test.ts`
  - `tests/ui/adminFeedbackView.test.tsx`
- **`src/app/admin/page.tsx`:** Remove `openFeedbackCount` query, `MessageSquare` import, and the `Feedback & Problemen` link card; adjust grid classes to `grid-cols-1 gap-3 md:grid-cols-2 md:gap-4` and subtitle to `"Kies een onderdeel om leden of teaminstellingen te beheren."`.
- **`src/lib/storagePruner.ts` & `src/lib/events/types.ts`:**
  - Remove `feedback` from `PrunePrismaClient` and `getReferencedStorageKeys`.
  - Narrow `asset.uploaded` event payload to `category: "flyer"`.
- **Updated Test Files & Contracts:**
  - **All 17 test files constructing `AppCapabilities` literals** (adding `feedback: false`): `tests/features/capabilities.test.ts`, `tests/features/CapabilitiesContext.test.tsx`, `tests/instrumentation.test.ts`, `tests/api/extract.test.ts`, `tests/components/AppFooter.test.tsx`, `tests/components/AuthPinAccessibility.test.tsx`, `tests/components/ResponsiveLayout.test.tsx`, and the remaining `tests/components/` + `tests/ui/` files importing/mocking `AppCapabilities`.
  - **`tests/components/ResponsiveLayout.test.tsx`:** Remove `AdminFeedbackClient` import, `prisma.feedback.count` mock, and `<AdminFeedbackClient>` render tests; update the `AdminHomePage()` assertion from `lg:grid-cols-3` to `md:grid-cols-2` and verify `/admin/feedback` is absent.
  - **`tests/unit/storageUploadEvents.test.ts`:** Remove `saveUploadedFeedbackImage` import and `"feedback"` `asset.uploaded` test case, keeping flyer upload event coverage.
  - **`tests/unit/storagePruner.test.ts`:** Remove `feedback` mock methods and update flyer-only pruning expectations.
  - **`tests/e2e-browser/helpers/e2eDb.ts` & `tests/e2e-browser/a11y-viewports.spec.ts`:** Remove `prisma.feedback.deleteMany`, `prisma.feedback.create`, and `"/admin/feedback"` from `AUTHENTICATED_ROUTE_PATTERNS`.
  - **`tests/services/feedbackActions.test.ts` & `tests/integration/antiAbuseQuotas.test.ts`:** Refactor from `prisma.feedback` DB assertions to stubbing global `fetch` and verifying forwarded multipart `FormData` fields (`category`, `message`, `pageUrl`, `memberName`, `appOrigin`, `screenshot`), `X-Feedback-Token` header, capability-disabled rejection, upstream error handling, `ADR 0013` rate limits, `2 MB`/`5 MB` caps, and magic-byte validation.
  - **`tests/api/uploads-serve.test.ts`:** Update test path/comment to verify generic nested `/uploads/<subdir>/<file>` serving without referencing `feedbackStorage.ts`.
  - **`docs/api/openapi.yaml`:** Update `/uploads/[...path]` summary/description to reflect uploaded quiz flyers only.

### 4.4 External PocketBase Setup & Resend Hook (`docs/deployment/pocketbase-feedback.md`)

Document the standalone PocketBase deployment configuration outside **be-quiz** so it can be deployed as its own Dokploy Compose service (with pinned PocketBase version, e.g. `0.25.9`):

- **Persistence & Backups (`ADR 0014`):** Mount Compose named volume `pb_data` at `/pb/pb_data` and attach daily Dokploy volume backups (and/or PocketBase's built-in online SQLite backup `.zip` snapshots) to `backblaze-b2-be-quiz`.
- **Superuser Bootstrap:** Document either a conditional entrypoint script (`pocketbase superuser upsert` when bootstrap env vars are present) or one-time `docker compose exec` CLI creation.
- **Collection `feedback` Schema & API Rules:**
  - Fields: `category` (`select`: `BUG`, `IDEA`, `QUESTION`), `message` (`text`, max `2000`), `pageUrl` (`text`, max `500`), `userAgent` (`text`, max `500`), `memberName` (`text`, max `100`), `appOrigin` (`text`, max `255`), `screenshot` (`file`, max `1`, `5242880` bytes, `image/jpeg` / `image/png` / `image/webp`, `protected: true`), `isResolved` (`bool`, default `false`), `created` / `updated` (`autodate`).
  - API rules: `createRule: ""` (gated in `onRecordCreateRequest` via `X-Feedback-Token` matching `$os.getenv("POCKETBASE_FEEDBACK_TOKEN")`), and `listRule: null`, `viewRule: null`, `updateRule: null`, `deleteRule: null` (superuser-only).
- **`pb_hooks/feedback.pb.js`:**
  1. `onRecordCreateRequest(..., "feedback")`: validates `X-Feedback-Token` against `$os.getenv("POCKETBASE_FEEDBACK_TOKEN")` when `!e.hasSuperuserAuth()`, returning `ForbiddenError` (`403`) on mismatch, then `e.next()`.
  2. `onRecordAfterCreateSuccess(..., "feedback")`: runs after SQLite commit, escapes HTML entities in user-supplied text, optionally reads the `screenshot` file via `$app.newFilesystem()` (closing both reader and filesystem handle in `finally` blocks) to include as a base64 attachment, and calls `$http.send` (`POST https://api.resend.com/emails`) inside `try/catch` (logging errors without failing the committed request), then calls `e.next()`. Note: verify the exact `$http.send` `timeout` unit (seconds vs ms) for the pinned PocketBase release during the one-time provisioning smoke test.

### 4.5 What's Left to the Builder

- Exact HTML styling/layout of the Resend email template in `docs/deployment/pocketbase-feedback.md` (`feedback.pb.js` snippet).
- Whether `RootLayout` capability-gate coverage lives in `tests/components/AppFooter.test.tsx` or a small dedicated `tests/components/LayoutFeedbackGate.test.tsx`.
- Exact Vitest mock `FormData` inspection helpers in `tests/services/feedbackActions.test.ts` and `tests/integration/antiAbuseQuotas.test.ts`.

---

## 5. ADR Compliance

- **ADR 0002 (Decouple Core from Auxiliary Integrations):** `feedback` capability defaults to `false`, requires explicit `ENABLE_FEEDBACK="true"` + `POCKETBASE_FEEDBACK_URL` + `POCKETBASE_FEEDBACK_TOKEN` (no auto-detection), hides `FeedbackWidget` when disabled, and adds zero third-party SDKs.
- **ADR 0004 & ADR 0015 (Quality Tooling, Coverage, SonarCloud):** Zero new npm dependencies (`audit-ci.json` `allowlist: []` stays empty), `npm run check:all` and `knip:prod` pass cleanly.
- **ADR 0008 (Coarse RBAC `USER` / `ADMIN`):** No `MAINTAINER` role or granular permissions added to `be-quiz`; `/admin` strictly serves Team Captains (`members`, `settings`), while maintainer triage lives in PocketBase's superuser UI (`/_/`).
- **ADR 0009 (Versioned Prisma Migrate):** Removing `Feedback` and `FeedbackCategory` uses a checked-in SQL migration under `prisma/migrations/`.
- **ADR 0010 & ADR 0012 (Dokploy Hosting & Multi-Team Isolation):** PocketBase runs as an independent Dokploy service outside `be-quiz` and supports ingesting from multiple isolated team stacks via `appOrigin`.
- **ADR 0011 (Testing Scope Boundaries):** Vitest remains pure Node (`environment: "node"`); component verification uses `renderToStaticMarkup`; `a11y-viewports.spec.ts` drops the deleted `/admin/feedback` route.
- **ADR 0013 (Rate-Limiting & Anti-Abuse):** Retains `feedback_member` (`15/hr`), `feedback_ip` (`3/hr`), `feedback_ip_unidentified` (`10/hr`), `2 MB`/`5 MB` size caps, and `detectImageMimeType` magic-byte checks inside `submitFeedbackAction`.
- **ADR 0014 (Automated Dokploy Backups):** PocketBase `/pb/pb_data` mounts a Docker Compose named volume (`pb_data`) for daily Backblaze B2 backup (`backblaze-b2-be-quiz`) alongside PocketBase's online SQLite `.zip` snapshots.
- **ADR 0016 (External PocketBase Feedback Backend):** Implemented directly by this specification (with the explicit 1-step removal and external-repo/service isolation confirmed by Marc).
- **New-ADR Trigger Check:** Covered by **ADR 0016**. **No additional ADR required.**

---

## 6. Review Focus & Testing Strategy

Every item below maps 1:1 to an automated verification check in the implementation plan:

1. **Capability Gating (`tests/features/capabilities.test.ts` + `LayoutFeedbackGate` / `AppFooter` test):**
   - `getCapabilities({})` defaults `feedback: false`.
   - `getCapabilities({ ENABLE_FEEDBACK: "true" })` without URL/token returns `feedback: false`.
   - `getCapabilities({ POCKETBASE_FEEDBACK_URL: "...", POCKETBASE_FEEDBACK_TOKEN: "..." })` without `ENABLE_FEEDBACK="true"` returns `feedback: false`.
   - `getCapabilities({ ENABLE_FEEDBACK: "true", POCKETBASE_FEEDBACK_URL: "...", POCKETBASE_FEEDBACK_TOKEN: "..." })` returns `feedback: true`.
   - Layout rendering omits `FeedbackWidget` when `feedback: false` and renders it when `feedback: true`.
2. **Forwarding & Error Isolation (`tests/lib/pocketbaseFeedback.test.ts`, `tests/services/feedbackActions.test.ts`):**
   - `submitFeedbackAction` rejects `< 3` and `> 2000` char messages, returns disabled error when `feedback` capability is `false`, resolves `appOrigin` via `getAppOriginFromHeaders()`, forwards validated multipart `FormData` + `X-Feedback-Token` header to `${POCKETBASE_FEEDBACK_URL}/api/collections/feedback/records`, and handles non-2xx/timeout responses gracefully without leaking `POCKETBASE_FEEDBACK_TOKEN`.
3. **Retained `ADR 0013` Anti-Abuse (`tests/integration/antiAbuseQuotas.test.ts`):**
   - Enforces `feedback_ip` (`3/hr`), `feedback_ip_unidentified` (`10/hr`), `feedback_member` (`15/hr`), `2 MB` anon / `5 MB` auth screenshot limits, and `detectImageMimeType` magic-byte checks before forwarding to PocketBase.
4. **Legacy Removal & DB Integrity (`tests/unit/storagePruner.test.ts`, `tests/unit/storageUploadEvents.test.ts`, `tests/components/ResponsiveLayout.test.tsx`, `prisma migrate`):**
   - `storagePruner` queries only `quiz.flyerImageUrl`; `storageUploadEvents` covers flyer uploads only.
   - `/admin` page markup renders `Vrienden & PIN Beheer` and `Teaminstellingen` in a 2-column grid (`md:grid-cols-2`) without `/admin/feedback`.
   - `prisma migrate status` confirms clean migration state with `Feedback` dropped; `src/lib/db.ts` singleton reuses `globalForPrisma.prisma` (`"quiz" in globalForPrisma.prisma`).
5. **External PocketBase Provisioning Verification (One-Time Manual Smoke Check):**
   - When deploying the standalone PocketBase stack on Dokploy using `docs/deployment/pocketbase-feedback.md`, verify `POST /api/collections/feedback/records` without `X-Feedback-Token` returns `403`, `POST` with valid token returns `200`, `GET /api/collections/feedback/records` without superuser auth returns `403`, and a Resend alert email arrives via `notify.marcbogaerts.be`.
6. **Full Project Gates:**
   - `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`), plus `./scripts/docker-smoke.sh` and `npm run test:e2e`.
