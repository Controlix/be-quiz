# Venue Maps Navigation, Address Separation & Web-Grounded Address Lookup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Update each `- [ ]` to `- [x]` immediately after completing it, and do NOT run `git commit` without explicit user consent.

**Goal:** Separate `Quiz.location` into nullable `Quiz.venueName` and `Quiz.address` across PostgreSQL, services, AI flyer extraction, calendar sync, WhatsApp sharing, and forms; add optional Gemini Google Search Grounding address lookup (`ENABLE_ADDRESS_LOOKUP=true`); and add device-aware 1-tap route navigation on `/quizzes/[id]`.

**Architecture:** Core quiz persistence stores `venueName` (`String?`) and `address` (`String?`) with domain validation ensuring at least one is non-empty, keeping `src/services/` free of external lookup code (`ADR 0002`). Optional live Google Search Grounding lives in `src/features/addressLookup/` gated by `ENABLE_ADDRESS_LOOKUP=true` + `GEMINI_API_KEY` (`ADR 0019`) behind `/api/locations/lookup` and `/api/quizzes/extract`, while `src/lib/quizLocation.ts` provides pure display, calendar-location, and device-aware navigation target builders shared by server and client components.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript (`~6.0.3`, strict), Prisma ORM (`^6.19.3`) + PostgreSQL 17, Tailwind CSS v4, Vitest (`^5.1.2`, `environment: "node"`), ESLint 10 + `sonarjs`, Prettier, Knip v6, Secretlint.

**Spec:** [`docs/superpowers/specs/2026-12-21-venue-maps-address-separation-design.md`](../specs/2026-12-21-venue-maps-address-separation-design.md) & [`ADR 0019`](../../adr/0019-gemini-search-grounding-for-address-lookup.md)

## Global Constraints

- **Node-Only Deterministic Testing (`ADR 0011`):** Vitest runs in `environment: "node"` without `jsdom`; test UI markup via `renderToStaticMarkup` and keep all pure helpers free of browser-only globals at module scope.
- **No New Runtime npm Packages:** Use Node built-in `fetch`; keep `audit-ci.json` `allowlist: []` strictly empty.
- **Core Domain Isolation (`ADR 0002`):** `src/services/quizService.ts` must never import from `src/features/addressLookup/` or `src/features/vision/`.
- **Single Source of Truth (`ADR 0003`):** Drop `Quiz.location` completely in `prisma/schema.prisma` (backfilling existing rows into `Quiz.address`); `QuizDetailClient` holds `venueName` and `address` solely inside `quizDetails`.
- **Static & Knip Cleanliness (`ADR 0015`):** Any export in `src/` must be consumed by production `src/` code (or kept module-internal if only needed locally) so `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) passes.
- **Async Dialog & Submission Invariants:** Parent components (`QuizEntryForm`, `EditQuizDialog`) own `isLookingUp`, reset it in `finally`, disable save/close/cancel controls while `isLookingUp` or `isSubmitting` is active, and clear lookup status on edit/close.
- **No Git Commits Without Explicit Consent:** Leave working-tree changes uncommitted until the user explicitly requests a commit.

## Review Focus

1. **Partial Update Clearing the Last Location Field:** Calling `updateQuizDetails` with `{ address: "" }` or `{ venueName: null }` when the other field in PostgreSQL is already `null` must throw `"Vul minstens een adres of zaalnaam in"`, while omitting both fields must preserve existing values (pinned in Task 3).
2. **Gemini Grounding Returning Markdown Fences or Dropping User Venue Name:** `gemini-3.5-flash-lite` wraps JSON in ` ```json ... ``` ` and may omit `venueName` when returning a verified street address; `parseAddressLookupResponse` must strip fences cleanly and preserve non-empty `rawInput.venueName` when appropriate, while rejecting unparseable/5xx responses without crashing `/api/quizzes/extract` (pinned in Task 5 & Task 6).
3. **Calendar `LOCATION` vs. `Zaal:` Context & Empty-Location WhatsApp:** Calendar `LOCATION:` must receive clean `address` (never prepended with `venueName`), `DESCRIPTION` must include `Zaal: <venueName>` when both exist, and `generateWhatsAppShareUrl` must omit `"te ..."` when both are empty (pinned in Task 4).
4. **iPadOS Desktop-UA Reporting & Private-Browsing `localStorage` Errors:** Modern iPads report `Macintosh` in `navigator.userAgent` (`maxTouchPoints > 1`) and private browsing can throw on `localStorage.getItem`/`setItem`; `detectDevicePlatform` must identify touch `Macintosh` as `"ios"`, and `QuizDetailClient` must guard `localStorage` in `try/catch` and validate stored values (pinned in Task 1 & Task 7).
5. **No Nested `<a>` on `QuizCard` & Deterministic SSR Route Href on `QuizDetailClient`:** `QuizCard` must render formatted location text inside its single card `<Link>` with zero nested `<a>` tags, and `QuizDetailClient` must render `https://www.google.com/maps/search/?api=1&query=...` during SSR when `address` is set (and omit the Route link entirely when only `venueName` is set), keeping `address` in its own `<span>` for E2E selectors (pinned in Task 7).

---

## File Structure

- **Create:**
  - `src/lib/quizLocation.ts` — Pure normalization, display formatting, calendar-location extraction, device detection, and map navigation target builders.
  - `src/lib/jsonExtract.ts` — Shared linear-time `stripMarkdownJsonFence` helper.
  - `src/features/addressLookup/addressLookupService.ts` — Gemini `gemini-3.5-flash-lite` + `google_search` grounding lookup client & parser.
  - `src/app/api/locations/lookup/route.ts` — Authenticated, rate-limited `POST /api/locations/lookup` handler.
  - `prisma/migrations/<timestamp>_split_quiz_venue_and_address/migration.sql` — Schema + data backfill migration.
  - `tests/unit/quizLocation.test.ts`, `tests/services/quizService.test.ts`, `tests/features/addressLookup/addressLookupService.test.ts`, `tests/api/locationsLookup.test.ts`.
- **Modify:**
  - `prisma/schema.prisma`, `docs/database/schema.md`
  - `src/lib/quizValidation.ts`, `src/services/quizService.ts`, `src/actions/quizActions.ts`
  - `src/lib/ical.ts`, `src/lib/whatsapp.ts`, `src/app/api/quizzes/[id]/calendar.ics/route.ts`, `src/features/calendar/shared/formatter.ts`, `src/features/calendar/shared/subscriber.ts`
  - `src/features/capabilities/types.ts`, `src/features/capabilities/capabilities.ts`, `src/features/capabilities/CapabilitiesContext.tsx`, `src/lib/rateLimit.ts`
  - `src/services/visionService.ts`, `src/app/api/quizzes/extract/route.ts`
  - `src/components/FlyerUploader.tsx`, `src/components/QuizMetadataFields.tsx`, `src/components/QuizEntryForm.tsx`, `src/components/EditQuizDialog.tsx`, `src/components/QuizCard.tsx`, `src/components/QuizzesDashboard.tsx`, `src/components/QuizDetailClient.tsx`, `src/components/ActionToolbar.tsx`
  - `docs/api/openapi.yaml`, `docs/architecture/overview.md`, `docs/infrastructure/backing-services.md`, `docs/deployment/overview.md`, `DEPLOYMENT.md`, `docker-compose.prod.yml`, `.env.example`, `docs/roadmap.md`
  - Affected test files (`tests/ui/formValidation.test.ts`, `tests/features/*`, `tests/api/*`, `tests/services/*`, `tests/actions/*` including `tests/actions/guestReadOnlyActions.test.ts`, `tests/components/*`, `tests/e2e/*`, `tests/integration/*`, `tests/e2e-browser/helpers/e2eDb.ts`).

---

### Task 1: Pure Location, Navigation, Validation & JSON Fence Helpers

**Files:**

- Create: `src/lib/quizLocation.ts`
- Create: `src/lib/jsonExtract.ts`
- Modify: `src/lib/quizValidation.ts:1-64`
- Test: `tests/unit/quizLocation.test.ts` (create)
- Test: `tests/ui/formValidation.test.ts` (modify)

**Interfaces:**

- Consumes: none (pure TypeScript modules).
- Produces:
  - `src/lib/quizLocation.ts`: `QuizLocationParts`, `MapAppPreference`, `DevicePlatform`, `normalizeLocationParts(input: QuizLocationParts): { venueName: string | null; address: string | null }`, `hasValidQuizLocation(input: QuizLocationParts): boolean`, `formatQuizLocationDisplay(input: QuizLocationParts): string`, `getCalendarLocation(input: QuizLocationParts): string`, `detectDevicePlatform(userAgent: string, maxTouchPoints?: number): DevicePlatform`, `buildMapNavigationUrl(address: string, target: MapAppPreference | "geo"): string`, `resolveNavigationTarget(params: { address?: string | null; platform: DevicePlatform; preference?: MapAppPreference | null }): { href: string; target: MapAppPreference | "geo"; opensNewTab: boolean } | null`, `isMapAppPreference(value: unknown): value is MapAppPreference`.
  - `src/lib/jsonExtract.ts`: `stripMarkdownJsonFence(rawInput: string): string`.
  - `src/lib/quizValidation.ts`: `validateQuizFields(data: { title?: string; venueName?: string | null; address?: string | null; requireLocation?: boolean; organizerEmail?: string | null; registrationUrl?: string | null; registrationNote?: string | null; entryFee?: string | null }): QuizValidationResult`.

- [x] **Step 1: Write failing tests in `tests/unit/quizLocation.test.ts` and update `tests/ui/formValidation.test.ts`**

Create `tests/unit/quizLocation.test.ts` covering:

- `normalizeLocationParts` trimming strings and converting empty/whitespace to `null`
- `hasValidQuizLocation` returning `true` for address-only, venue-only, both, and `false` for neither
- `formatQuizLocationDisplay` returning `"Turnzaal · Opwijksestraat 22, 9280 Lebbeke"`, `"Opwijksestraat 22, 9280 Lebbeke"`, `"Bij Peter thuis"`, and `""`
- `getCalendarLocation` preferring `address` over `venueName` and falling back to `venueName` when `address` is null
- `detectDevicePlatform` identifying Android UAs as `"android"`, iPhone/iPad UAs and iPadOS `"Macintosh"` with `maxTouchPoints: 5` as `"ios"`, and Mac/Windows/Linux desktop UAs (`maxTouchPoints: 0`) as `"desktop"`
- `resolveNavigationTarget` returning `null` when `address` is blank/null, `{ href: "geo:0,0?q=...", target: "geo", opensNewTab: false }` for Android without override, `{ href: "https://www.google.com/maps/search/?api=1&query=...", target: "google", opensNewTab: true }` for iOS/Desktop without override, and honoring `"apple"` (`https://maps.apple.com/?q=...`) and `"waze"` (`https://waze.com/ul?q=...&navigate=yes`) overrides on all platforms with `opensNewTab: true`
- `isMapAppPreference` validating `"google" | "apple" | "waze"` and rejecting arbitrary strings.

Update `tests/ui/formValidation.test.ts` to pass `address` / `venueName` instead of `location`, asserting:

- `venueName` > 120 chars yields `errors.venueName`
- `address` > 200 chars yields `errors.address`
- both empty (when `requireLocation` is omitted/true) yields `errors.location === "Vul minstens een adres of zaalnaam in"`
- address-only, venue-only, and `requireLocation: false` pass.

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/quizLocation.test.ts tests/ui/formValidation.test.ts`
Expected: FAIL because `@/lib/quizLocation` does not exist and `validateQuizFields` expects `location`.

- [x] **Step 3: Implement `src/lib/quizLocation.ts`, `src/lib/jsonExtract.ts`, and update `src/lib/quizValidation.ts`**

- Implement `src/lib/quizLocation.ts` with all exported pure types and functions (`NAV_APP_STORAGE_KEY = "be-quiz:nav-app"` can also be exported if consumed by `QuizDetailClient.tsx`).
- Move `stripMarkdownJsonFence` logic (linear-time `slice` handling ` ```json ` and ` ``` `, preserving adversarial whitespace safety) into `src/lib/jsonExtract.ts`.
- Update `validateQuizFields` in `src/lib/quizValidation.ts` to enforce `venueName <= 120`, `address <= 200`, and `hasValidQuizLocation` when `requireLocation !== false` (replacing `location`).

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/quizLocation.test.ts tests/ui/formValidation.test.ts`
Expected: PASS

---

### Task 2: Prisma Schema Split & Versioned SQL Migration

**Files:**

- Modify: `prisma/schema.prisma:65-90`
- Create: `prisma/migrations/<timestamp>_split_quiz_venue_and_address/migration.sql`
- Modify: `docs/database/schema.md:51-68,176-201`

**Interfaces:**

- Produces: Prisma `Quiz` model fields `venueName: string | null` and `address: string | null` (removing `location`).

- [x] **Step 1: Update `prisma/schema.prisma`**

In `model Quiz`, replace `location String` with:

```prisma
  venueName        String?
  address          String?
```

- [x] **Step 2: Generate and customize the versioned Prisma migration**

Run: `npx prisma migrate dev --name split_quiz_venue_and_address --create-only`
Edit the generated `migration.sql` to preserve existing rows before dropping `"location"`:

```sql
ALTER TABLE "Quiz" ADD COLUMN "venueName" TEXT;
ALTER TABLE "Quiz" ADD COLUMN "address" TEXT;
UPDATE "Quiz" SET "address" = "location";
ALTER TABLE "Quiz" DROP COLUMN "location";
```

- [x] **Step 3: Apply migration to local dev & test schemas and verify `migrate diff`**

Run:
`npx prisma migrate deploy`
`DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npx prisma migrate deploy`
`npx prisma generate`
`npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code`
Expected: Exit code `0` and regenerated `@prisma/client` types with `venueName: string | null` and `address: string | null`.

- [x] **Step 4: Verify SQL data backfill preserves pre-existing rows**

Write a temporary SQL verification or test-schema check (or verify inside `prisma migrate deploy` against a pre-migration row if present in local DB) confirming existing `location` values land in `address` with zero NULL data loss, and update `docs/database/schema.md` (`Quiz` ERD block + Section 3.2 attribute specs).

---

### Task 3: Core Domain Service, Server Actions & Test Caller Updates

**Files:**

- Modify: `src/services/quizService.ts:48-255`
- Modify: `src/actions/quizActions.ts:1-218`
- Create: `tests/services/quizService.test.ts`
- Modify: all existing `location` DB/service/action test callers:
  - `tests/actions/createQuizAction.test.ts`
  - `tests/actions/editQuizDetailsAction.test.ts`
  - `tests/actions/guestActions.test.ts`
  - `tests/actions/guestReadOnlyActions.test.ts`
  - `tests/actions/quizLockEnforcement.test.ts`
  - `tests/actions/rsvpRatingSync.test.ts`
  - `tests/services/domain-events-emission.test.ts`
  - `tests/services/guestRsvpService.test.ts`
  - `tests/services/guestServiceGuards.test.ts`
  - `tests/services/ratingService.test.ts`
  - `tests/services/rosterReorder.test.ts`
  - `tests/services/rsvpAdminOverride.test.ts`
  - `tests/services/rsvpConcurrency.test.ts`
  - `tests/database/guestSchema.test.ts`
  - `tests/db/ratingSchema.test.ts`
  - `tests/admin/adminActions.test.ts`
  - `tests/e2e/acceptance.test.ts`
  - `tests/integration/antiAbuseQuotas.test.ts`
  - `tests/integration/authHardening.test.ts`
  - `tests/e2e-browser/helpers/e2eDb.ts`

**Interfaces:**

- Consumes: `normalizeLocationParts`, `hasValidQuizLocation` (`src/lib/quizLocation.ts`), `validateQuizFields` (`src/lib/quizValidation.ts`).
- Produces:
  - `CreateQuizInput` (`venueName?: string | null; address?: string | null;`)
  - `UpdateQuizDetailsInput` (`venueName?: string | null; address?: string | null;`)
  - `UpdateQuizMetadataInput` (`venueName?: string | null; address?: string | null;`)
  - `UpdateQuizDetailsActionResult` returning `quiz: { id, title, startsAt, venueName, address, organizerEmail, registrationUrl, registrationNote, entryFee }`.

- [x] **Step 1: Write failing tests in `tests/services/quizService.test.ts` and update action tests**

In `tests/services/quizService.test.ts`:

- `createQuiz` accepts address-only, venue-only, and both (trimming whitespace and storing `null` for blank optional field)
- `createQuiz` rejects when both `venueName` and `address` are empty/whitespace
- `updateQuizDetails` partial update `{ title: "New" }` preserves existing `venueName` and `address`
- `updateQuizDetails` clearing `{ address: "  " }` when `venueName` is already `null` throws `"Vul minstens een adres of zaalnaam in"` (Review Focus #1)
- `updateQuizDetails` clearing `{ venueName: null }` succeeds when `address` remains non-empty.

Update `tests/actions/createQuizAction.test.ts` and `tests/actions/editQuizDetailsAction.test.ts` to use `venueName` / `address` and assert both fields are persisted and returned.

- [x] **Step 2: Run new/updated service and action tests to verify they fail**

Run: `npx vitest run tests/services/quizService.test.ts tests/actions/createQuizAction.test.ts tests/actions/editQuizDetailsAction.test.ts`
Expected: FAIL against old `location` field in `quizService.ts` and `quizActions.ts`.

- [x] **Step 3: Implement `quizService.ts`, `quizActions.ts`, and update all DB/service/action/E2E-helper callers**

- In `src/services/quizService.ts`:
  - `createQuiz`: normalize `{ venueName, address }` via `normalizeLocationParts`; throw `new Error("Vul minstens een adres of zaalnaam in")` if `!hasValidQuizLocation(...)`; persist `venueName` and `address`.
  - `updateQuizDetails`: fetch existing `venueName` and `address` inside the transaction (or merge normalized provided values with existing row: `const provided = normalizeLocationParts(...)`; `const nextVenueName = data.venueName !== undefined ? provided.venueName : existing.venueName`; same for `address`), validate `hasValidQuizLocation({ venueName: nextVenueName, address: nextAddress })`, persist, and emit `quiz.details_updated`.
- In `src/actions/quizActions.ts`:
  - Update `createQuizAction` to validate `venueName` and `address` via `validateQuizFields` (`requireLocation: true`) and forward normalized parts to `createQuiz`.
  - In `normalizeUpdateQuizInput`: replace `if (!title || !location)` with `if (!title) return { ok: false, error: "Titel is verplicht." };`, pass `venueName` and `address` into `validateQuizFields` with `requireLocation: rawInput.venueName !== undefined && rawInput.address !== undefined` (so full updates reject empty pairs upfront while partial callers that omit one or both fields rely on `updateQuizDetails`'s transactional DB merge + `hasValidQuizLocation` check). Return normalized `venueName` and `address` in `UpdateQuizDetailsActionResult`.
- Update all remaining test callers listed in **Files** (including `tests/actions/guestReadOnlyActions.test.ts` lines 58, 89, 146, 155, 190, 200) from `location` to `address` / `venueName`. In `tests/e2e-browser/helpers/e2eDb.ts`, map `location` strictly into `address` (leaving `venueName` `null`) so `QuizDetailClient` renders `<span>Gent</span>` for `tests/e2e-browser/a11y-viewports.spec.ts`.

- [x] **Step 4: Run all service, action, db, admin, integration, and e2e tests**

Run: `npx vitest run tests/services/quizService.test.ts tests/services/domain-events-emission.test.ts tests/services/guestRsvpService.test.ts tests/services/guestServiceGuards.test.ts tests/services/ratingService.test.ts tests/services/rosterReorder.test.ts tests/services/rsvpAdminOverride.test.ts tests/services/rsvpConcurrency.test.ts tests/actions/ tests/database/ tests/db/ tests/admin/ tests/e2e/ tests/integration/`
Expected: PASS

---

### Task 4: Calendar Export, Shared Google Calendar Sync & WhatsApp Share

**Files:**

- Modify: `src/lib/ical.ts:20-77`
- Modify: `src/lib/whatsapp.ts:1-14`
- Modify: `src/app/api/quizzes/[id]/calendar.ics/route.ts:20-35`
- Modify: `src/features/calendar/shared/formatter.ts:47-94`
- Modify: `src/features/calendar/shared/subscriber.ts:56-69`
- Test: `tests/lib/integrations.test.ts`, `tests/features/calendar/formatter.test.ts`, `tests/features/calendar/subscriber.test.ts` (modify)

**Interfaces:**

- Consumes: `getCalendarLocation`, `formatQuizLocationDisplay`, `normalizeLocationParts` (`src/lib/quizLocation.ts`).
- Produces:
  - `generateIcsCalendar(quiz: { id: string; title: string; startsAt: Date; durationMinutes: number; venueName?: string | null; address?: string | null }, team)`
  - `generateGoogleCalendarUrl(quiz: { title: string; startsAt: Date; durationMinutes: number; venueName?: string | null; address?: string | null }, team)`
  - `formatGoogleCalendarPayload({ quiz: { ..., venueName?: string | null; address?: string | null }, ... })`
  - `generateWhatsAppShareUrl(quiz: { id?: string; title: string; startsAt: Date; venueName?: string | null; address?: string | null }, team, appUrl)`

- [x] **Step 1: Write failing tests in `tests/lib/integrations.test.ts` and `tests/features/calendar/formatter.test.ts`**

Add assertions covering (Review Focus #3):

- `generateIcsCalendar` emits `LOCATION:Opwijksestraat 22, 9280 Lebbeke` (clean `address` only) and `Zaal: Turnzaal` inside `DESCRIPTION:` when both exist, and falls back to `LOCATION:Bij Peter thuis` when `address` is `null`
- `generateGoogleCalendarUrl` puts clean `address` in `location=` and `Zaal: Turnzaal` in `details=` when both exist
- `generateWhatsAppShareUrl` emits `te Turnzaal · Opwijksestraat 22, 9280 Lebbeke!` when both exist, and omits `te ...` (`op *...*!`) when both are `null` / empty
- `formatGoogleCalendarPayload` sets `payload.location` to clean `address` (falling back to `venueName` when `address` is `null`) and appends `Zaal: <venueName>` to `payload.description` when both exist.

Also update `tests/features/calendar/subscriber.test.ts` fixture fields from `location` to `address` / `venueName`.

- [x] **Step 2: Run calendar and integration tests to verify they fail**

Run: `npx vitest run tests/lib/integrations.test.ts tests/features/calendar/formatter.test.ts tests/features/calendar/subscriber.test.ts`
Expected: FAIL

- [x] **Step 3: Implement updates in `ical.ts`, `whatsapp.ts`, `calendar.ics/route.ts`, `formatter.ts`, and `subscriber.ts`**

- Update `ical.ts` (`generateIcsCalendar`, `generateGoogleCalendarUrl`), `calendar.ics/route.ts`, `formatter.ts`, `subscriber.ts`, and `whatsapp.ts` using `getCalendarLocation`, `normalizeLocationParts`, and `formatQuizLocationDisplay`.

- [x] **Step 4: Run calendar and integration tests to verify they pass**

Run: `npx vitest run tests/lib/integrations.test.ts tests/features/calendar/formatter.test.ts tests/features/calendar/subscriber.test.ts`
Expected: PASS

---

### Task 5: Capability Registry, Rate Limit & Gemini Search-Grounded Address Lookup

**Files:**

- Modify: `src/features/capabilities/types.ts:1-8`
- Modify: `src/features/capabilities/capabilities.ts:1-26`
- Modify: `src/features/capabilities/CapabilitiesContext.tsx:6-13`
- Modify: `src/lib/rateLimit.ts:4-90`
- Create: `src/features/addressLookup/addressLookupService.ts`
- Create: `src/app/api/locations/lookup/route.ts`
- Create: `tests/features/addressLookup/addressLookupService.test.ts`
- Create: `tests/api/locationsLookup.test.ts`
- Modify: `tests/features/core-isolation.test.ts`, `tests/features/capabilities.test.ts`, `tests/features/CapabilitiesContext.test.tsx`, `tests/instrumentation.test.ts`
- Update `AppCapabilities` literals in remaining `tests/`: `tests/api/extract.test.ts`, `tests/components/ActionToolbarAdaptive.test.tsx`, `tests/components/AppFooter.test.tsx`, `tests/components/AuthPinAccessibility.test.tsx`, `tests/components/GuestReadOnlyControls.test.tsx`, `tests/components/GuestReadOnlyPages.test.tsx`, `tests/components/QuizDetailDeclined.test.tsx`, `tests/components/QuizDetailEditTrigger.test.tsx`, `tests/components/QuizDetailEnroll.test.tsx`, `tests/components/QuizDetailFlyer.test.tsx`, `tests/components/QuizEntryFormAdaptive.test.tsx`, `tests/components/QuizStartLockdownUI.test.tsx`, `tests/components/ResponsiveLayout.test.tsx`, `tests/ui/actionToolbarRegistration.test.tsx`, `tests/ui/dashboardHeader.test.tsx`, `tests/ui/formDateInputs.test.tsx`

**Interfaces:**

- Consumes: `stripMarkdownJsonFence` (`src/lib/jsonExtract.ts`), `getSessionMember`/`isGuestRole` (`src/lib/auth.ts`), `consumeRateLimit` (`src/lib/rateLimit.ts`), `getCapabilities` (`src/features/capabilities/capabilities.ts`).
- Produces:
  - `AppCapabilities.addressLookup: boolean`
  - `RateLimitPolicyName` includes `"address_lookup_member"` (`30` pts / `3600s`)
  - `src/features/addressLookup/addressLookupService.ts`: `AddressLookupResult`, `lookupAddressWithGemini(input: { venueName?: string | null; address?: string | null }, geminiKey?: string): Promise<AddressLookupResult>`
  - `POST /api/locations/lookup` returning `401 | 403 | 501 | 400 | 429 | 200 | 502`.

- [x] **Step 1: Write failing tests for capabilities, core isolation, `addressLookupService`, and `/api/locations/lookup`**

- In `tests/features/capabilities.test.ts` & `tests/features/CapabilitiesContext.test.tsx`: assert `addressLookup` defaults to `false`, does NOT auto-enable from `GEMINI_API_KEY` alone, does NOT enable when `ENABLE_ADDRESS_LOOKUP="true"` without Gemini key (even if `OPENAI_API_KEY` is set), and enables when `ENABLE_ADDRESS_LOOKUP="true"` + `GEMINI_API_KEY` (or `GOOGLE_GENERATIVE_AI_API_KEY`).
- In `tests/features/core-isolation.test.ts`: assert `src/services/quizService.ts` does not import `features/addressLookup` or `addressLookupService`.
- In `tests/features/addressLookup/addressLookupService.test.ts`: mock `fetch` with **recorded real Gemini Search Grounding payloads** for:
  - `"De Sjalet va Lebbeek"` → `{ found: true, venueName: "De Sjalet va Lebbeek", address: "Grote Plaats, 9280 Lebbeke", note: "..." }`
  - `{ venueName: "Turnzaal", address: "Opwijksestraat 22 9280 Lebbeke" }` → `{ found: true, venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)", address: "Opwijksestraat 22, 9280 Lebbeke", note: "..." }`
  - `De Wattenfabriek, Solleveld 34, Herzele` → `Solleveld 35, 9550 Herzele`
  - `Zaal De Bron, Lede` → `Kerkevijverstraat 19A, 9340 Lede`
  - `De Spot Denderhoutem` → `Molenstraat 17, 9450 Denderhoutem`
  - `Zaal 't Kapelleken (Meuleschettestraat 34, Aalst)` → `Meuleschettestraat 34, 9300 Aalst`
  - Street-only residential query returning `venueName: null` + verified `address`
  - `venueName` preserved when `rawInput.venueName` is set and model returns `venueName: null` with verified `address` (Review Focus #2)
  - `found: false` returning `{ ok: true, found: false, venueName: null, address: null, note: null }`
  - Markdown-fenced JSON response (` ```json\n{ ... }\n``` `, matching real Gemini `gemini-3.5-flash-lite` responses) parsed cleanly via `stripMarkdownJsonFence` (Review Focus #2)
  - Timeout (`AbortError`), HTTP `400`/`403`/`500`, and malformed non-JSON text returning `{ ok: false, error: ... }`
  - Assert request URL (`gemini-3.5-flash-lite:generateContent`), `x-goog-api-key` header, and `tools: [{ google_search: {} }]` in JSON body.
- In `tests/api/locationsLookup.test.ts`: verify `401` → `403` (GUEST, without calling capabilities/rateLimit/lookup) → `501` (`addressLookup: false`) → `400` (empty, `venueName > 120`, `address > 200`, legacy `query > 200`) → `429` (`Retry-After` after 30 calls using real test DB rate limiter) → `200` (preserves `{ venueName, address }` context) → `502` on upstream failure, and verify response never contains `GEMINI_API_KEY`.

- [x] **Step 2: Run new/updated capability, isolation, lookup, and API tests to verify they fail**

Run: `npx vitest run tests/features/capabilities.test.ts tests/features/CapabilitiesContext.test.tsx tests/features/core-isolation.test.ts tests/features/addressLookup/addressLookupService.test.ts tests/api/locationsLookup.test.ts`
Expected: FAIL

- [x] **Step 3: Implement capabilities, `address_lookup_member` rate limit, `addressLookupService.ts`, and `/api/locations/lookup/route.ts`**

- Update `src/features/capabilities/types.ts`, `capabilities.ts`, `CapabilitiesContext.tsx`.
- Update `src/lib/rateLimit.ts` adding `"address_lookup_member"`.
- Implement `src/features/addressLookup/addressLookupService.ts` (keep `cleanBelgianAddress` and `parseAddressLookupResponse` module-internal or consumed inside `addressLookupService.ts` for `knip:prod` cleanliness; use `stripMarkdownJsonFence` from `@/lib/jsonExtract`; `8000ms` `AbortController` timeout).
- Implement `src/app/api/locations/lookup/route.ts` enforcing `401 → 403 → 501 → 400 → 429 → 200/502`.
- Update `AppCapabilities` mock literals across all test files listed in **Files**.

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/features/capabilities.test.ts tests/features/CapabilitiesContext.test.tsx tests/features/core-isolation.test.ts tests/features/addressLookup/addressLookupService.test.ts tests/api/locationsLookup.test.ts tests/instrumentation.test.ts`
Expected: PASS

---

### Task 6: AI Vision Flyer Extraction & Extract Route Enrichment

**Files:**

- Modify: `src/services/visionService.ts:1-287`
- Modify: `src/app/api/quizzes/extract/route.ts:1-43`
- Test: `tests/services/visionService.test.ts`, `tests/services/visionMarkdown.test.ts`, `tests/api/extract.test.ts` (modify)

**Interfaces:**

- Consumes: `stripMarkdownJsonFence` (`src/lib/jsonExtract.ts`), `lookupAddressWithGemini` (`src/features/addressLookup/addressLookupService.ts`), `getCapabilities` (`src/features/capabilities/capabilities.ts`).
- Produces:
  - `VisionExtractionResult.data`: `{ title?, date?, time?, venueName?, address?, maxTeamSize?, organizerEmail?, registrationUrl?, registrationNote?, entryFee? }`
  - `POST /api/quizzes/extract` `200` JSON: `{ flyerImageUrl, ...extraction, addressLookupNote?: string | null }`.

- [x] **Step 1: Write failing tests in `tests/services/visionService.test.ts`, `tests/services/visionMarkdown.test.ts`, and `tests/api/extract.test.ts`**

- `visionService.test.ts` & `visionMarkdown.test.ts`:
  - Extracts separate `venueName` and `address` when both present, `address`-only (`venueName` undefined), `venueName`-only (`address` undefined)
  - Legacy fallback: if model returns `location` without `venueName`/`address`, populates `address` (or `venueName` if `location` has no digits)
  - Flags `"location"` in `missingFields` only when **both** `venueName` and `address` are missing
  - Keeps existing linear-time markdown-fence test passing via `@/lib/jsonExtract`.
- `extract.test.ts`:
  - When `addressLookup: true` and vision returns `venueName` or `address`, calls `lookupAddressWithGemini`, merges returned `venueName`/`address`, includes `addressLookupNote` in JSON response, and does **not** call `consumeRateLimit("address_lookup_member", ...)`
  - When `addressLookup: false` or lookup returns `{ ok: false }` / `{ found: false }`, returns `200` preserving raw OCR `venueName` / `address` and `addressLookupNote: null`.

- [x] **Step 2: Run vision and extract tests to verify they fail**

Run: `npx vitest run tests/services/visionService.test.ts tests/services/visionMarkdown.test.ts tests/api/extract.test.ts`
Expected: FAIL

- [x] **Step 3: Implement `visionService.ts` and `extract/route.ts` updates**

- Update `src/services/visionService.ts` to import `stripMarkdownJsonFence` from `@/lib/jsonExtract`, update Gemini & OpenAI prompts to request `venueName` (`string | null`) and `address` (`string | null`), and implement `parseVisionExtractionResponse` with legacy `location` fallback.
- Update `src/app/api/quizzes/extract/route.ts` to enrich via `lookupAddressWithGemini` when `getCapabilities().addressLookup` is `true` and `(extraction.data.venueName || extraction.data.address)` is present, preserving raw values on miss/error and returning `addressLookupNote`.

- [x] **Step 4: Run vision and extract tests to verify they pass**

Run: `npx vitest run tests/services/visionService.test.ts tests/services/visionMarkdown.test.ts tests/api/extract.test.ts`
Expected: PASS

---

### Task 7: UI Components & Device-Aware 1-Tap Route Navigation

**Files:**

- Modify: `src/components/FlyerUploader.tsx:1-30`
- Modify: `src/components/QuizMetadataFields.tsx:1-257`
- Modify: `src/components/QuizEntryForm.tsx:1-280`
- Modify: `src/components/EditQuizDialog.tsx:1-203`
- Modify: `src/components/QuizCard.tsx:1-133`
- Modify: `src/components/QuizzesDashboard.tsx:9-125`
- Modify: `src/components/QuizDetailClient.tsx:65-160,442-503`
- Modify: `src/components/ActionToolbar.tsx:15-50,491-550`
- Test: update `tests/components/EditQuizDialog.test.tsx`, `tests/components/QuizCardRating.test.tsx`, `tests/components/QuizEntryFormAdaptive.test.tsx`, `tests/components/ActionToolbarAdaptive.test.tsx`, `tests/components/GuestReadOnlyControls.test.tsx`, `tests/components/GuestReadOnlyPages.test.tsx`, `tests/components/QuizDetailDeclined.test.tsx`, `tests/components/QuizDetailEditTrigger.test.tsx`, `tests/components/QuizDetailEnroll.test.tsx`, `tests/components/QuizDetailFlyer.test.tsx`, `tests/components/QuizStartLockdownUI.test.tsx`, `tests/components/ResponsiveLayout.test.tsx`, `tests/ui/actionToolbarRegistration.test.tsx`, `tests/ui/emptyDashboard.test.tsx`, `tests/ui/formDateInputs.test.tsx`, `tests/ui/quizRatingIntegration.test.tsx`; add markup assertions for `"Zoek adres"`, `QuizCard` nested-`<a>` check, and `QuizDetailClient` Route link & `address`-less omission.

**Interfaces:**

- Consumes: `formatQuizLocationDisplay`, `hasValidQuizLocation`, `detectDevicePlatform`, `resolveNavigationTarget`, `buildMapNavigationUrl`, `isMapAppPreference`, `MapAppPreference` (`src/lib/quizLocation.ts`), `validateQuizFields` (`src/lib/quizValidation.ts`), `useCapabilities` (`src/features/capabilities`), `POST /api/quizzes/extract` `addressLookupNote` (`Task 6`).
- Produces:
  - `FlyerUploader`: `FlyerUploadApiResponse` and `FlyerUploaderProps.onExtractionComplete` typed with `VisionExtractionResult & { flyerImageUrl?: string; addressLookupNote?: string | null }`.
  - `QuizMetadataFieldsProps`: replaces `location`/`onLocationChange` with `address`, `onAddressChange`, `venueName`, `onVenueNameChange`, optional `onLookupAddress?: () => void`, `isLookingUp?: boolean`, `lookupStatus?: { tone: "success" | "info" | "error"; message: string } | null`.
  - `EditableQuizMetadata`: `venueName: string | null; address: string | null`.
  - `QuizCardQuiz` / `DashboardQuizItem`: `venueName?: string | null; address?: string | null`.
  - `ActionToolbarProps`: `venueName?: string | null; address?: string | null`.

- [x] **Step 1: Write/update failing UI markup tests**

Update existing UI component tests listed in **Files** from `location` to `address` / `venueName`, and add explicit `renderToStaticMarkup` assertions:

- `QuizMetadataFields` (via `EditQuizDialog.test.tsx` & `QuizEntryFormAdaptive.test.tsx`): renders `#quiz-address-input` (`maxLength=200`) and `#quiz-venue-name-input` (`maxLength=120`); renders `"Zoek adres"` button when `addressLookup: true` and `onLookupAddress` is passed, and omits it when `addressLookup: false`.
- `QuizCard` (`QuizCardRating.test.tsx` / `ResponsiveLayout.test.tsx`): renders `formatQuizLocationDisplay(quiz)` and has **zero nested `<a>` tags** (only the outer card `<Link>` `href="/quizzes/..."` — Review Focus #5).
- `QuizDetailClient` (`QuizDetailFlyer.test.tsx` or `QuizDetailEditTrigger.test.tsx`):
  - When `address` is `"Opwijksestraat 22, 9280 Lebbeke"` and `venueName` is `"Turnzaal"`, renders separate `<span>` elements for `venueName` and `address` plus the SSR 1-tap Route link (`https://www.google.com/maps/search/?api=1&query=Opwijksestraat%2022%2C%209280%20Lebbeke`) and preference switcher (Review Focus #5)
  - When `address` is `null` and `venueName` is `"Bij Peter thuis"`, renders `Bij Peter thuis` and omits the Route link entirely.

- [x] **Step 2: Run UI component tests to verify they fail**

Run: `npx vitest run tests/components/ tests/ui/`
Expected: FAIL

- [x] **Step 3: Implement all 8 UI component updates**

- `FlyerUploader.tsx`: extend `FlyerUploadApiResponse` and `FlyerUploaderProps.onExtractionComplete` with `addressLookupNote?: string | null` so `QuizEntryForm.handleExtraction` receives the grounded lookup hint cleanly.
- `QuizMetadataFields.tsx`: replace single location input with `Adres` (`#quiz-address-input`) and `Zaal / Locatienaam (optioneel)` (`#quiz-venue-name-input`) + helper text `"Vul minstens een adres of zaalnaam in."`; when `useCapabilities().addressLookup && onLookupAddress`, render secondary `"Zoek adres"` button (`disabled={disabled || isLookingUp || (!address.trim() && !venueName.trim())}`) and inline status/error message.
- `QuizEntryForm.tsx` & `EditQuizDialog.tsx`: manage `address`, `venueName`, `isLookingUp`, `lookupStatus`; wire `handleLookupAddress` (`POST /api/locations/lookup` sending `{ venueName, address }`, resetting `isLookingUp` in `finally`, disabling submit & close/cancel while `isLookingUp` is true); clear `lookupStatus` on field edit and dialog close/reopen.
- `QuizzesDashboard.tsx` & `QuizCard.tsx`: pass `venueName`/`address`, display `formatQuizLocationDisplay(quiz)` with no Route trigger.
- `QuizDetailClient.tsx`: hold `venueName` and `address` inside `quizDetails`; render separate `<span>`s for `venueName` and `address` in Meta Details Card; when `quizDetails.address` is non-empty, compute `navTarget = resolveNavigationTarget({ address: quizDetails.address, platform, preference })` (SSR defaults `platform = "desktop"`, `preference = null`; `useEffect` detects `detectDevicePlatform(navigator.userAgent, navigator.maxTouchPoints)` and reads `localStorage.getItem("be-quiz:nav-app")` inside `try/catch` validated with `isMapAppPreference` — Review Focus #4), render 1-tap `<a href={navTarget.href} target={navTarget.opensNewTab ? "_blank" : undefined} rel={navTarget.opensNewTab ? "noopener noreferrer" : undefined}>Route</a>`, plus a compact app switcher (`Google Maps` / `Apple Maps` / `Waze` + `"Standaard (Android)"` reset when overridden on Android) persisted via `try { localStorage.setItem(...) } catch {}`.
- `ActionToolbar.tsx`: replace `location` prop (and remove the legacy `location = "Vlaanderen"` default) with `venueName?: string | null; address?: string | null` and pass `{ title, startsAt, durationMinutes, venueName, address }` to `generateGoogleCalendarUrl` and `{ id, title, startsAt, venueName, address }` to `generateWhatsAppShareUrl`.

- [x] **Step 4: Run all UI tests to verify they pass**

Run: `npx vitest run tests/components/ tests/ui/`
Expected: PASS

---

### Task 8: Documentation, OpenAPI Contract & Full Verification Gate

**Files:**

- Modify: `docs/api/openapi.yaml`
- Modify: `docs/architecture/overview.md`
- Modify: `docs/infrastructure/backing-services.md`
- Modify: `docs/deployment/overview.md`, `DEPLOYMENT.md`, `docker-compose.prod.yml`, `.env.example`
- Modify: `docs/roadmap.md`
- Test: `tests/api/openapi-sync.test.ts` (modify)

- [x] **Step 1: Update `docs/api/openapi.yaml` and `tests/api/openapi-sync.test.ts`**

- In `docs/api/openapi.yaml`:
  - Update `VisionExtractionResponse.data` replacing `location` with nullable `venueName` and `address`, and add nullable `addressLookupNote` on `VisionExtractionResponse`.
  - Add `/api/locations/lookup:` **after** `/uploads/{path}:` (preserving `tests/api/openapi-sync.test.ts` line 40 `getPathBlock("/api/quizzes/extract:", "/uploads/{path}:")`) documenting `200`, `400`, `401`, `403`, `429`, `501`, and `502`.
- Extend `tests/api/openapi-sync.test.ts` to assert `/api/locations/lookup:` documents `200`, `400`, `401`, `403`, `429`, `501`, and `502`.

- [x] **Step 2: Sync architecture, infrastructure, deployment, env, and roadmap docs**

- Update `docs/architecture/overview.md` (Capability Registry table adding `addressLookup` / `ENABLE_ADDRESS_LOOKUP=true`, and diagram/text noting `src/features/addressLookup/`).
- Update `docs/infrastructure/backing-services.md` (`generativelanguage.googleapis.com` row covers AI Vision & optional `ENABLE_ADDRESS_LOOKUP=true` Gemini Search Grounding).
- Update `docker-compose.prod.yml` (`ENABLE_ADDRESS_LOOKUP: ${ENABLE_ADDRESS_LOOKUP:-false}`), `.env.example` (`ENABLE_ADDRESS_LOOKUP=false`), `DEPLOYMENT.md`, and `docs/deployment/overview.md`.
- Update `docs/roadmap.md` `#A.3` status with links to spec and plan.

- [x] **Step 3: Run full quality & build verification**

Run:
`npm run format:write`
`npm run check:all`
`npm run build`
Expected: `typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`, and `next build` all pass with zero errors.

---

## Gate 3 Review & Release Closeout

- **Fresh-Context Reviewer (`ses_d65401876ffen6q3bIVabvB5i8`):** Approved (`Ready to merge? Yes`, zero Critical, zero Important, 4 Minor findings, 6 Declined-to-judge items).
- **Re-Graded Fix Pass (`RED → GREEN`):** Re-graded Minor #1/#2 (duplicated `handleLookupAddress` across `QuizEntryForm.tsx` and `EditQuizDialog.tsx` + unguarded `response.json()` parse) to **Important** to protect the SonarCloud new-code duplication gate (`ADR 0015`). Extracted shared `requestAddressLookup` (`src/lib/addressLookupClient.ts`) pinned by `tests/unit/addressLookupClient.test.ts` (3/3 passing).
- **Post-Review UX Simplification (User Confirmed):** Removed the 3-pill app switcher (`Google Maps`, `Apple Maps`, `Waze`), redundant `Standaard (Android)` button, and `localStorage` preference state from `QuizDetailClient.tsx` and `quizLocation.ts`, keeping only the clean 1-tap `Route` link (`geo:` on Android, Google Maps on iOS/Desktop).
- **Release Closeout (`v2.21.0`):** Synced `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/roadmap.md`, `docs/superpowers/feedback/archive-v2.21.0-completed.md`, and `docs/superpowers/audit/implementation-costs.md`. Working tree left uncommitted awaiting explicit user commit/tag consent.
