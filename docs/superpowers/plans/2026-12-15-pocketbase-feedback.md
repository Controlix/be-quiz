# Externalize User Feedback to PocketBase with Resend Alerts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove feedback persistence, screenshot storage, and `/admin/feedback` from **be-quiz** in one clean release, keeping only capability-gated `FeedbackWidget.tsx` and a stateless `submitFeedbackAction` proxy that forwards validated, rate-limited submissions to an external PocketBase instance.

**Architecture:** Add `feedback: boolean` to `AppCapabilities` (`ENABLE_FEEDBACK === "true"` plus non-empty `POCKETBASE_FEEDBACK_URL` and `POCKETBASE_FEEDBACK_TOKEN`) to gate `<FeedbackWidget />` in `RootLayout`. Refactor `submitFeedbackAction` to retain `ADR 0013` rate limits, `2 MB`/`5 MB` image caps, `detectImageMimeType` magic-byte checks, and `getAppOriginFromHeaders()` before forwarding multipart `FormData` via Node's native `fetch` in `src/lib/pocketbaseFeedback.ts` (zero new npm dependencies, zero `domainEvents` coupling), drop the `Feedback` Prisma model via a checked-in SQL migration, and document the standalone Dokploy PocketBase + Resend `pb_hooks` setup in `docs/deployment/pocketbase-feedback.md`.

**Tech Stack:** Next.js 16 (App Router, Server Actions), React 19, TypeScript 6, Prisma 6 + PostgreSQL 17, Vitest (`environment: "node"`), Playwright + `@axe-core/playwright`.

**Spec:** [`docs/superpowers/specs/2026-12-15-pocketbase-feedback-design.md`](../specs/2026-12-15-pocketbase-feedback-design.md)  
**ADR:** [`docs/adr/0016-external-pocketbase-feedback-backend.md`](../../adr/0016-external-pocketbase-feedback-backend.md)

## Global Constraints

- **No Git Commits Without Explicit Consent:** Do not run `git commit` in any task unless the user explicitly asks to commit.
- **Zero New npm Dependencies:** Use built-in Node `fetch`, `FormData`, `Blob`, and `AbortSignal.timeout` (no `pocketbase` or `resend` packages; keep `audit-ci.json` `allowlist: []` empty).
- **Zero Maintenance / Resend Secrets in `be-quiz`:** Never add `RESEND_API_KEY`, `MAINTAINER_EMAIL`, or maintenance DB URLs to `be-quiz`; never emit feedback events on `domainEvents` (`src/lib/events/`).
- **Node-Based Deterministic Testing (`ADR 0011`):** Vitest runs under `environment: "node"`; verify UI markup with `renderToStaticMarkup` (never `jsdom` or synthetic source-text regex scraping).
- **Quality & Dead-Code Gates (`ADR 0004`, `ADR 0015`):** `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) must pass; keep types internal in `src/lib/pocketbaseFeedback.ts` unless consumed in `src/` so `knip:prod` stays green, and never use `secretlint`-triggering token shapes in test/doc fixtures.
- **Step-by-Step Checklist Discipline:** Mark each `- [ ]` step `- [x]` in this plan file immediately after completing it.

## Review Focus

1. **Whitespace-only env credentials (`ENABLE_FEEDBACK="true"` with `"   "` URL or token):** `getCapabilities()` must return `feedback: false` so blank secrets never activate the widget or forwarder (tested in Task 1).
2. **URL trailing-slash normalization & secret redaction on upstream errors:** `forwardFeedbackToPocketBase` must normalize `POCKETBASE_FEEDBACK_URL` (no `//api/collections/...`) and never include `POCKETBASE_FEEDBACK_TOKEN` in logged errors or returned messages when PocketBase returns `403`/`500` or times out (tested in Task 2).
3. **Timeout / network failure resilience:** An aborted or rejected `fetch` call in `forwardFeedbackToPocketBase` must return `{ ok: false }` cleanly and cause `submitFeedbackAction` to return `{ success: false, error: "Fout bij versturen van feedback. Probeer het later opnieuw." }` without throwing (tested in Tasks 2 & 3).
4. **Validation & anti-abuse precede upstream forwarding:** Oversized (`> 2 MB` anon / `> 5 MB` auth) or magic-byte-spoofed screenshots must be rejected inside `submitFeedbackAction` _before_ calling `fetch` to PocketBase, and zero files may be written to `public/uploads/feedback/` (tested in Task 3).
5. **Layout capability gating vs. standalone widget rendering:** `RootLayout` must omit `FeedbackWidget` when `feedback: false` and render it when `feedback: true`, while standalone `<FeedbackWidget />` continues rendering for component accessibility tests (tested in Task 1).

---

### Task 1: Add `feedback` Capability Flag & `RootLayout` Gate (`ADR 0002`)

**Files:**

- Modify: `src/features/capabilities/types.ts:1-7`
- Modify: `src/features/capabilities/CapabilitiesContext.tsx:6-12`
- Modify: `src/features/capabilities/capabilities.ts:3-23`
- Modify: `src/app/layout.tsx:57-61`
- Modify (17 test files with `AppCapabilities` literals):
  - `tests/features/capabilities.test.ts`
  - `tests/features/CapabilitiesContext.test.tsx`
  - `tests/components/AppFooter.test.tsx`
  - `tests/instrumentation.test.ts`
  - `tests/api/extract.test.ts`
  - `tests/components/AuthPinAccessibility.test.tsx`
  - `tests/components/ActionToolbarAdaptive.test.tsx`
  - `tests/components/QuizDetailDeclined.test.tsx`
  - `tests/components/QuizDetailEditTrigger.test.tsx`
  - `tests/components/QuizDetailEnroll.test.tsx`
  - `tests/components/QuizDetailFlyer.test.tsx`
  - `tests/components/QuizEntryFormAdaptive.test.tsx`
  - `tests/components/QuizStartLockdownUI.test.tsx`
  - `tests/components/ResponsiveLayout.test.tsx`
  - `tests/ui/actionToolbarRegistration.test.tsx`
  - `tests/ui/dashboardHeader.test.tsx`
  - `tests/ui/formDateInputs.test.tsx`

**Interfaces:**

- Produces:
  - `AppCapabilities.feedback: boolean` in `src/features/capabilities/types.ts`
  - `getCapabilities(env)` returning `feedback: env.ENABLE_FEEDBACK === "true" && Boolean(env.POCKETBASE_FEEDBACK_URL?.trim() && env.POCKETBASE_FEEDBACK_TOKEN?.trim())`
  - `RootLayout` rendering `{capabilities.feedback && <FeedbackWidget currentMemberName={sessionMember?.name} />}`

- [x] **Step 1: Write failing capability and layout-gating tests**

  In `tests/features/capabilities.test.ts`, assert `caps.feedback` is `false` by default and add tests covering:
  - `ENABLE_FEEDBACK: "true"` without `POCKETBASE_FEEDBACK_URL` / `POCKETBASE_FEEDBACK_TOKEN` → `false`
  - `ENABLE_FEEDBACK: "true"` with whitespace-only `"   "` URL or token → `false` (Review Focus #1)
  - `POCKETBASE_FEEDBACK_URL` + `POCKETBASE_FEEDBACK_TOKEN` without `ENABLE_FEEDBACK: "true"` → `false`
  - `ENABLE_FEEDBACK: "true"`, `POCKETBASE_FEEDBACK_URL: "https://feedback.example.com"`, `POCKETBASE_FEEDBACK_TOKEN: "pb-intake-token"` → `true`

  In `tests/features/CapabilitiesContext.test.tsx`, update `AppCapabilities` literals/output string to include `feedback:{String(caps.feedback)}`.

  In `tests/components/AppFooter.test.tsx`, add `feedback: false` to the mocked `getCapabilities` return value and add two tests (Review Focus #5):
  - When `getCapabilities` returns `feedback: false`, `RootLayout` HTML does NOT contain `aria-label="Feedback melden"`.
  - When `getCapabilities` returns `feedback: true`, `RootLayout` HTML contains `aria-label="Feedback melden"`.

- [x] **Step 2: Run capability and footer tests to verify failure**

  Run: `npx vitest run tests/features/capabilities.test.ts tests/features/CapabilitiesContext.test.tsx tests/components/AppFooter.test.tsx`
  Expected: FAIL (`caps.feedback` is `undefined`, `RootLayout` always renders `FeedbackWidget`).

- [x] **Step 3: Implement `feedback` capability and `RootLayout` gate**
  - Update `AppCapabilities` in `src/features/capabilities/types.ts` to add `feedback: boolean`.
  - Update `defaultCapabilities` in `src/features/capabilities/CapabilitiesContext.tsx` with `feedback: false`.
  - Update `getCapabilities()` in `src/features/capabilities/capabilities.ts` using `.trim()` checks on `POCKETBASE_FEEDBACK_URL` and `POCKETBASE_FEEDBACK_TOKEN` alongside `env.ENABLE_FEEDBACK === "true"`.
  - Update `src/app/layout.tsx` line 60 to `{capabilities.feedback && <FeedbackWidget currentMemberName={sessionMember?.name} />}` (do not gate inside `FeedbackWidget.tsx` so standalone `AuthPinAccessibility.test.tsx` renders unaffected).
  - Add `feedback: false` to the `AppCapabilities` object literals in the remaining 14 test files listed above so `tsc --noEmit` stays green.

- [x] **Step 4: Run tests and `typecheck` to verify pass**

  Run: `npx vitest run tests/features/capabilities.test.ts tests/features/CapabilitiesContext.test.tsx tests/components/AppFooter.test.tsx tests/components/AuthPinAccessibility.test.tsx && npm run typecheck`
  Expected: PASS (note: `ResponsiveLayout.test.tsx` still passes at this step because legacy admin files are removed in Task 3).

---

### Task 2: Build Stateless PocketBase Intake Client (`src/lib/pocketbaseFeedback.ts`)

**Files:**

- Create: `src/lib/pocketbaseFeedback.ts`
- Create: `tests/lib/pocketbaseFeedback.test.ts`

**Interfaces:**

- Produces:
  - `forwardFeedbackToPocketBase(payload: { category: "BUG" | "IDEA" | "QUESTION"; message: string; pageUrl: string; userAgent: string | null; memberName: string | null; appOrigin: string; screenshot: { buffer: Buffer; mimeType: "image/jpeg" | "image/png" | "image/webp" } | null }, env?: NodeJS.ProcessEnv | Record<string, string | undefined>): Promise<{ ok: boolean; feedbackId?: string }>`
  - Keep payload/result helper interfaces module-internal (or import them in `src/actions/feedbackActions.ts`) so `npm run knip:prod` reports zero unused exports.

- [x] **Step 1: Write failing unit tests in `tests/lib/pocketbaseFeedback.test.ts`**

  Stub `globalThis.fetch` and `vi.spyOn(console, "error").mockImplementation(() => {})` to test:
  - **Config guard:** returns `{ ok: false }` without calling `fetch` when `POCKETBASE_FEEDBACK_URL` or `POCKETBASE_FEEDBACK_TOKEN` is missing or whitespace-only.
  - **URL normalization & multipart payload (Review Focus #2):** given `POCKETBASE_FEEDBACK_URL: "https://pb.example.com///"` and `POCKETBASE_FEEDBACK_TOKEN: "pb-secret-intake"`, calls `fetch` once at `"https://pb.example.com/api/collections/feedback/records"`, method `"POST"`, header `"X-Feedback-Token": "pb-secret-intake"`, `AbortSignal` present, and `FormData` body containing `category`, `message`, `pageUrl`, `userAgent`, `memberName`, `appOrigin`, `isResolved: "false"`, and `screenshot` `File`/`Blob` named `"screenshot.png"` (`type: "image/png"`). Returns `{ ok: true, feedbackId: "pb-rec-1" }` for `200` JSON `{ id: "pb-rec-1" }`.
  - **200 non-JSON fallback:** returns `{ ok: true, feedbackId: undefined }` if PocketBase returns `200` with non-JSON body.
  - **Non-2xx error & token redaction (Review Focus #2):** on `403 Forbidden`, returns `{ ok: false }` and verifies logged `console.error` output does NOT contain `"pb-secret-intake"`.
  - **Network / timeout error resilience (Review Focus #3):** when `fetch` rejects with `DOMException("The operation was aborted", "TimeoutError")` or `new Error("ECONNREFUSED")`, returns `{ ok: false }` without throwing and without leaking `"pb-secret-intake"` in logs.

- [x] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/lib/pocketbaseFeedback.test.ts`
  Expected: FAIL (`Cannot find module '@/lib/pocketbaseFeedback'`).

- [x] **Step 3: Implement `forwardFeedbackToPocketBase` in `src/lib/pocketbaseFeedback.ts`**
  - Read `POCKETBASE_FEEDBACK_URL?.trim().replace(/\/+$/, "")` and `POCKETBASE_FEEDBACK_TOKEN?.trim()`.
  - Build `FormData`, appending optional `userAgent`, `memberName`, and `screenshot` only when non-null (`if (payload.userAgent) formData.append(...)`, `if (payload.memberName) formData.append(...)`, `if (payload.screenshot) ...` mapping `image/jpeg -> jpg`, `image/png -> png`, `image/webp -> webp` via `new Blob([new Uint8Array(payload.screenshot.buffer)], { type: payload.screenshot.mimeType })` with filename `screenshot.${ext}`).
  - Call `fetch(\`${baseUrl}/api/collections/feedback/records\`, { method: "POST", headers: { "X-Feedback-Token": token }, body: formData, signal: AbortSignal.timeout(10_000) })`.
  - Parse `(await res.json()) as unknown` safely and narrow `typeof body === "object" && body !== null && "id" in body && typeof body.id === "string"` so `@typescript-eslint/no-unsafe-*` passes strictly; wrap network/response parsing in `try/catch` and log safe `origin` + HTTP status via `console.error` (never logging `token`) on failure.

- [x] **Step 4: Run tests to verify pass**

  Run: `npx vitest run tests/lib/pocketbaseFeedback.test.ts`
  Expected: PASS (all cases green).

---

### Task 3: Refactor `submitFeedbackAction` & Remove Legacy Admin Feedback UI/Storage

**Files:**

- Modify: `src/actions/feedbackActions.ts:1-202`
- Modify: `src/app/admin/page.tsx:1-131`
- Modify: `src/lib/storagePruner.ts:17-108`
- Modify: `src/lib/events/types.ts:1-9`
- Delete: `src/lib/feedbackStorage.ts`
- Delete: `src/app/admin/feedback/page.tsx`
- Delete: `src/components/AdminFeedbackClient.tsx`
- Delete: `tests/db/feedbackSchema.test.ts`
- Delete: `tests/ui/adminFeedbackView.test.tsx`
- Modify: `tests/services/feedbackActions.test.ts`
- Modify: `tests/integration/antiAbuseQuotas.test.ts:1-314`
- Modify: `tests/unit/storagePruner.test.ts`
- Modify: `tests/unit/storageUploadEvents.test.ts`
- Modify: `tests/components/ResponsiveLayout.test.tsx:1-317`
- Modify: `tests/api/uploads-serve.test.ts`

**Interfaces:**

- Consumes:
  - `getCapabilities()` from `@/features/capabilities`
  - `getAppOriginFromHeaders()` from `@/lib/requestUrl`
  - `forwardFeedbackToPocketBase()` from `@/lib/pocketbaseFeedback`
- Produces:
  - `submitFeedbackAction(formData: FormData): Promise<{ success: true; feedbackId?: string } | { success: false; error: string }>` (sole export of `src/actions/feedbackActions.ts`)
  - `PrunePrismaClient` in `src/lib/storagePruner.ts` querying only `quiz`
  - `DomainEvent` `asset.uploaded` in `src/lib/events/types.ts` narrowed to `category: "flyer"`

- [x] **Step 1: Update & write failing tests for refactored feedback submission and legacy removal**
  - **`tests/services/feedbackActions.test.ts`:**
    - Remove imports/tests for `toggleFeedbackResolvedAction`, `deleteFeedbackAction`, and `prisma.feedback`.
    - Keep `await resetRateLimitersForTest()` in `beforeEach`, set `ENABLE_FEEDBACK="true"`, `POCKETBASE_FEEDBACK_URL="https://pb.example.com"`, `POCKETBASE_FEEDBACK_TOKEN="pb-test-token"` (saving `originalEnv` and restoring `process.env = { ...originalEnv }` + `vi.restoreAllMocks()` in `afterEach`).
    - Mock `globalThis.fetch` and assert (using discriminated-union narrowing `if (!result.success)` / `if (result.success)` so `tsc --noEmit` passes):
      1. Message `< 3` chars returns `{ success: false, error: "Bericht is te kort (minimaal 3 tekens)." }` without calling `fetch`.
      2. When `ENABLE_FEEDBACK` is unset/`false`, spy on `rateLimit.consumeRateLimit`, verify `{ success: false, error: "Feedback is momenteel uitgeschakeld." }`, `fetch` not called, and `consumeRateLimit` not called.
      3. Valid submission calls `fetch` to `https://pb.example.com/api/collections/feedback/records` with `X-Feedback-Token`, `memberName` (when authenticated), `appOrigin` (via `getAppOriginFromHeaders()`), `category`, `message`, `pageUrl`, `userAgent`, and returns `{ success: true, feedbackId }`.
      4. Upstream `fetch` failure (`500` or rejected promise — Review Focus #3) returns `{ success: false, error: "Fout bij versturen van feedback. Probeer het later opnieuw." }`.
  - **`tests/integration/antiAbuseQuotas.test.ts`:**
    - Remove `prisma.feedback.*` cleanup/queries and `saveUploadedFeedbackImage` / `deleteFeedbackImage` imports.
    - Save `const originalEnv = { ...process.env }`, enable feedback env vars + stub `globalThis.fetch` returning `200 { id: "pb-mock-id" }` in Part 1 `beforeEach`, and restore `process.env = { ...originalEnv }` + `vi.restoreAllMocks()` in `afterEach` so mocks/env do not leak into Part 2.
    - Narrow result assertions (`if (!res.success)` / `if (res.success)`), assert all existing `ADR 0013` rate limits (`feedback_ip` 3/hr, `feedback_ip_unidentified` 10/hr, `feedback_member` 15/hr), `2 MB` anon / `5 MB` auth caps, spoofed magic-byte rejection, non-file string rejection, `2000`-char message cap, and `500`-char truncation of `pageUrl`/`userAgent` in forwarded `FormData`—and explicitly assert `fetch` was NOT called and no files were created in `public/uploads/feedback/` for oversized/spoofed uploads (Review Focus #4).
  - **`tests/unit/storagePruner.test.ts` & `tests/unit/storageUploadEvents.test.ts`:**
    - Remove `feedback` mocks/assertions from `storagePruner.test.ts` while renaming the nested directory fixture from `feedback` to `nested` (preserving nested-directory recursion coverage), and remove `saveUploadedFeedbackImage` / `"feedback"` event test from `storageUploadEvents.test.ts`.
  - **`tests/components/ResponsiveLayout.test.tsx`:**
    - Remove `AdminFeedbackClient` import, `prisma.feedback.count` mock, and `<AdminFeedbackClient>` assertions.
    - Update `AdminHomePage()` assertions to expect `"Vrienden & PIN Beheer"`, `"Teaminstellingen"`, `md:grid-cols-2`, NOT `lg:grid-cols-3`, and NOT `/admin/feedback`.
  - **`tests/api/uploads-serve.test.ts`:**
    - Rename nested subdir fixture from `feedback/shot.png` to `nested/shot.png` so no residual feedback storage assumption remains.

- [x] **Step 2: Run updated tests to verify they fail against legacy code**

  Run: `npx vitest run tests/services/feedbackActions.test.ts tests/integration/antiAbuseQuotas.test.ts tests/unit/storagePruner.test.ts tests/unit/storageUploadEvents.test.ts tests/components/ResponsiveLayout.test.tsx`
  Expected: FAIL (legacy `submitFeedbackAction` writes to `prisma.feedback`, `AdminHomePage` still renders `/admin/feedback` and `lg:grid-cols-3`, `storagePruner` expects `db.feedback`).

- [x] **Step 3: Refactor `feedbackActions.ts`, `admin/page.tsx`, `storagePruner.ts`, `events/types.ts`, and delete legacy files**
  - Update `src/actions/feedbackActions.ts`:
    - Validate `message` (`3..2000`), `category` (`"BUG" | "IDEA" | "QUESTION"`), `pageUrl` (`<= 500`), `userAgent` (`<= 500`).
    - Check `if (!getCapabilities().feedback)` → return `{ success: false, error: "Feedback is momenteel uitgeschakeld." }`.
    - Resolve `sessionMember = await getSessionMember().catch(() => null)` and `appOrigin = await getAppOriginFromHeaders()`.
    - Run `consumeFeedbackRateLimit(sessionMember?.id ?? null)` and validate optional `screenshot` `File` (`2 MB` / `5 MB` cap + `detectImageMimeType` returning `buffer` + `mimeType`).
    - Forward via `forwardFeedbackToPocketBase(...)`; return `{ success: true, feedbackId }` or `{ success: false, error: "Fout bij versturen van feedback. Probeer het later opnieuw." }`.
    - Remove `toggleFeedbackResolvedAction`, `deleteFeedbackAction`, `revalidatePath`, `prisma`, `@prisma/client`, and `feedbackStorage`.
  - Delete `src/lib/feedbackStorage.ts`, `src/app/admin/feedback/page.tsx`, `src/components/AdminFeedbackClient.tsx`, `tests/db/feedbackSchema.test.ts`, and `tests/ui/adminFeedbackView.test.tsx`.
  - Update `src/app/admin/page.tsx` to remove `MessageSquare`, `openFeedbackCount`, and the `/admin/feedback` card, change the grid to `grid-cols-1 gap-3 md:grid-cols-2 md:gap-4`, and update the subtitle to `"Kies een onderdeel om leden of teaminstellingen te beheren."`.
  - Update `src/lib/storagePruner.ts` (`PrunePrismaClient` and `getReferencedStorageKeys` query only `quiz.flyerImageUrl`) and `src/lib/events/types.ts` (`category: "flyer"`).

- [x] **Step 4: Run tests to verify pass**

  Run: `npx vitest run tests/services/feedbackActions.test.ts tests/integration/antiAbuseQuotas.test.ts tests/unit/storagePruner.test.ts tests/unit/storageUploadEvents.test.ts tests/components/ResponsiveLayout.test.tsx tests/api/uploads-serve.test.ts`
  Expected: PASS.

---

### Task 4: Remove `Feedback` Model & `FeedbackCategory` Enum via Prisma Migration (`ADR 0009`)

**Files:**

- Modify: `prisma/schema.prisma:42,167-189`
- Create: `prisma/migrations/<timestamp>_remove_feedback_model/migration.sql`
- Modify: `src/lib/db.ts:8`
- Modify: `tests/e2e-browser/helpers/e2eDb.ts:23,116-123`
- Modify: `tests/e2e-browser/a11y-viewports.spec.ts:22`

**Interfaces:**

- Produces:
  - Updated `@prisma/client` without `Feedback` or `FeedbackCategory`
  - Clean versioned SQL migration dropping `"Feedback"` and `"FeedbackCategory"`

- [x] **Step 1: Update `prisma/schema.prisma`, `src/lib/db.ts`, and E2E files**
  - Remove `feedbacks Feedback[]` from `model Member` (line 42) and remove `enum FeedbackCategory` + `model Feedback` (lines 167–189) in `prisma/schema.prisma`.
  - Update `src/lib/db.ts` line 8 from `"feedback" in globalForPrisma.prisma` to `"quiz" in globalForPrisma.prisma`.
  - Remove `await prisma.feedback.deleteMany({});` and `await prisma.feedback.create(...)` from `tests/e2e-browser/helpers/e2eDb.ts`.
  - Remove `"/admin/feedback"` from `AUTHENTICATED_ROUTE_PATTERNS` in `tests/e2e-browser/a11y-viewports.spec.ts`.

- [x] **Step 2: Author Prisma SQL migration and regenerate Prisma Client**

  Run: `npm run db:migrate -- --name remove_feedback_model` (against local dev DB, then verify `prisma/migrations/*/migration.sql` contains `DROP TABLE "Feedback";` and `DROP TYPE "FeedbackCategory";`).
  Expected: Migration created and applied, `prisma generate` succeeds.

- [x] **Step 3: Apply migration to test/e2e schemas and verify status + tests**

  Run: `DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npx prisma migrate deploy && DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" npx prisma migrate deploy && npx prisma migrate status && npm run typecheck && npm run test`
  Expected: `Database schema is up to date!`, zero TypeScript errors, all Vitest tests PASS.

---

### Task 5: Deployment Guide (`docs/deployment/pocketbase-feedback.md`), Env & Docs Sync

**Files:**

- Create: `docs/deployment/pocketbase-feedback.md`
- Modify: `.env.example`
- Modify: `docker-compose.prod.yml`
- Modify: `DEPLOYMENT.md`
- Modify: `docs/api/openapi.yaml`
- Modify: `docs/architecture/overview.md`
- Modify: `docs/architecture/roles-and-permissions.md`
- Modify: `docs/database/schema.md`
- Modify: `docs/deployment/overview.md`
- Modify: `docs/infrastructure/overview.md`
- Modify: `docs/infrastructure/backing-services.md`
- Modify: `docs/integrations.md`
- Modify: `docs/README.md`
- Modify: `docs/roadmap.md`

- [x] **Step 1: Update `.env.example` and `docker-compose.prod.yml`**
  - Add `ENABLE_FEEDBACK=false`, `POCKETBASE_FEEDBACK_URL=""`, `POCKETBASE_FEEDBACK_TOKEN=""` to `.env.example` and `docker-compose.prod.yml` (`app.environment`), keeping default disabled (`false`) per `ADR 0002` and updating the `uploads_data` comment in `docker-compose.prod.yml` to `"Persistent storage for quiz flyers"`.

- [x] **Step 2: Create `docs/deployment/pocketbase-feedback.md`**
  - Document the standalone Dokploy PocketBase Compose setup outside **be-quiz**:
    - Pinned PocketBase version (e.g., `0.25.9` — never `:latest`) + Compose named volume `pb_data:/pb/pb_data` + `backblaze-b2-be-quiz` daily backup (`ADR 0014`).
    - Superuser bootstrap (`pocketbase superuser upsert` CLI or optional entrypoint).
    - `feedback` collection schema (`category`, `message`, `pageUrl`, `userAgent`, `memberName`, `appOrigin`, `screenshot` with `protected: true`, `isResolved`, `created`/`updated`) and append-only API rules (`createRule: ""`, `listRule: null`, `viewRule: null`, `updateRule: null`, `deleteRule: null`).
    - Complete `pb_hooks/feedback.pb.js` snippet (`onRecordCreateRequest` validating `X-Feedback-Token` against `$os.getenv("POCKETBASE_FEEDBACK_TOKEN")`, `onRecordAfterCreateSuccess` sending Resend email via `https://api.resend.com/emails` with HTML escaping, `notify.marcbogaerts.be` sender, screenshot attachment via `$app.newFilesystem()` with `finally` cleanup, and verifying `$http.send` timeout units against the pinned release).
    - One-time provisioning verification `curl` checks (`POST` without token → `403`, `POST` with valid token → `200`, `GET` without superuser auth → `403`, Resend inbox delivery).

- [x] **Step 3: Sync existing project documentation (`docs/`, `DEPLOYMENT.md`, `openapi.yaml`)**
  - **`DEPLOYMENT.md` & `docs/deployment/overview.md`:** Add `ENABLE_FEEDBACK`, `POCKETBASE_FEEDBACK_URL`, `POCKETBASE_FEEDBACK_TOKEN` to capability tables, remove feedback screenshots from the local `/uploads` note (`DEPLOYMENT.md:17`), remove `FROM "Feedback"` from the restore verification SQL query (`DEPLOYMENT.md:251`), and link `docs/deployment/pocketbase-feedback.md` (using safe synthetic placeholders that pass `secretlint`).
  - **`docs/infrastructure/overview.md` & `docs/infrastructure/backing-services.md`:** Reflect PocketBase as the external feedback target (removing feedback screenshots from `feedbackStorage.ts` / `uploads_data` and noting `be-quiz` → PocketBase egress when `ENABLE_FEEDBACK=true`).
  - **`docs/architecture/overview.md` & `docs/architecture/roles-and-permissions.md`:** Remove `/admin/feedback`, `toggleFeedbackResolvedAction`, `deleteFeedbackAction`, and `SetNull for feedback authors` (`docs/architecture/overview.md:197`); add `feedback` capability row (`ENABLE_FEEDBACK=true`), note `FeedbackWidget` submits via `submitFeedbackAction` only when enabled, and reference `ADR 0016`.
  - **`docs/database/schema.md`:** Remove `Feedback` entity, `FeedbackCategory` enum, and `Member.feedbacks` relation.
  - **`docs/api/openapi.yaml`:** Update `/uploads/[...path]` summary/description to uploaded quiz flyers only.
  - **`docs/integrations.md` & `docs/README.md`:** Update integration overview to include External Feedback (PocketBase) and link `docs/deployment/pocketbase-feedback.md`.
  - **`docs/roadmap.md`:** Update `#F.4` (and remove obsolete feedback references from the mobile/desktop summary lines and `#E.4` browser smoke list) cleanly—marking the Resend alert & external feedback extraction as implemented (`ADR 0016`) ready for final closeout via `documenting-feature-release`.

- [x] **Step 4: Run formatting and secret scans on all updated docs/configs**

  Run: `npm run format:write && npm run format:check && npm run scan:secrets`
  Expected: PASS (`All matched files use Prettier code style!` and zero secretlint findings).

---

### Task 6: Full Verification Gates (`check:all`, `docker-smoke`, `test:e2e`)

- [x] **Step 1: Run full local verification pipeline**

  Run: `npm run check:all`
  Expected: `typecheck`, `test:coverage` (meeting all coverage thresholds), `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` ALL exit `0`.

- [x] **Step 2: Run Docker Compose smoke verification**

  Run: `./scripts/docker-smoke.sh`
  Expected: `migrator` applies `remove_feedback_model`, `app` passes healthcheck, `/auth/login` and `/uploads/` serving pass cleanly.

- [x] **Step 3: Build production app and run Playwright E2E browser suite**

  Run: `./node_modules/.bin/next build && npm run test:e2e` (ensure E2E DB schema is migrated/seeded cleanly via `E2E_DATABASE_URL` per `.github/workflows/ci.yml`, and build `.next` first since `playwright.config.ts` launches `next start -p 3100`)
  Expected: `next build` succeeds and all Playwright accessibility, viewport layout, and user-journey specs PASS without `/admin/feedback` or `prisma.feedback` errors.
