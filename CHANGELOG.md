# Changelog

All notable changes to the **Pub Quiz App (BE-Quiz)** project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [v2.21.1] - 2026-12-24

### Changed

- **Docker Image Size & Build-Time Optimization (`Dockerfile`, `.dockerignore`, `next.config.ts`, `scripts/docker-measure.sh`, `docs/deployment/overview.md`, `scripts/README.md`):**
  - Isolated the `migrator` stage to a dedicated `migrator-deps` stage installing only the `prisma` CLI version locked in `package-lock.json` (`957.1 MB` → `279.9 MB`, `-70.8%`; cold build `52s` → `14s`).
  - Added BuildKit cache mounts (`--mount=type=cache` for `/root/.npm` and `/app/.next/cache`), removed `COPY prisma/schema.prisma` from `deps`, and expanded `.dockerignore` (`.github/`, `.husky/`, `scripts/`, `*.md`, Prettier/Secretlint configs).
  - Configured `images: { unoptimized: true }` and `outputFileTracingExcludes` in `next.config.ts` (dropping `sharp` / `@img/*`), pruned unused multi-database Prisma WASM/compiler files from `.next/standalone` in `builder` (`runner`: `289.5 MB` → `211.9 MB`, `-26.8%`; combined stack `1,246.6 MB` → `491.8 MB`, `-60.5%`), and documented Container Hygiene & Upgrade Notes in `docs/deployment/overview.md`.

---

## [v2.21.0] - 2026-12-21

### Added

- **Device-Aware 1-Tap Route Navigation on Quiz Detail (`#A.3`, `src/lib/quizLocation.ts`, `src/components/QuizDetailClient.tsx`):**
  - Renders a clean 1-tap **Route** link beside the location whenever a quiz has a physical `address` (omitted when only `venueName` is set).
  - Uses `geo:0,0?q=...` on Android to trigger the native OS app chooser and Google Maps (`https://www.google.com/maps/search/?api=1&query=...`) on iOS/Desktop (including iPadOS `Macintosh` touch detection) with deterministic SSR hydration.
- **Optional Web-Grounded Address Lookup (`ENABLE_ADDRESS_LOOKUP`, `ADR 0019`, `src/features/addressLookup/`, `src/app/api/locations/lookup/route.ts`):**
  - Added capability-gated `addressLookup` (`ENABLE_ADDRESS_LOOKUP=true` + Paid Tier 1 `GEMINI_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY`) backed by Gemini `gemini-3.5-flash-lite` with live Google Search Grounding (`tools: [{ google_search: {} }]`).
  - Added `POST /api/locations/lookup` enforcing `401` → `403` (`GUEST`) → `501` (disabled) → `400` (`venueName <= 120`, `address <= 200`) → `429` (`address_lookup_member`, 30 calls/hour) → `200`/`502`, plus a shared client helper (`src/lib/addressLookupClient.ts`) and optional **"Zoek adres"** button in `QuizMetadataFields` (`QuizEntryForm` & `EditQuizDialog`).
  - Added optional post-OCR enrichment in `POST /api/quizzes/extract` (without double-charging `address_lookup_member`), returning `addressLookupNote` and preserving raw OCR output on misses or upstream errors.

### Changed

- **Separated `venueName` & `address` Data Model (`prisma/schema.prisma`, `src/services/quizService.ts`, `src/actions/quizActions.ts`, `src/lib/quizValidation.ts`):**
  - Replaced `Quiz.location` with nullable `venueName` (`String?`) and `address` (`String?`) via versioned Prisma migration (`20261221232000_split_quiz_venue_and_address`), backfilling existing `location` rows into `address` without data loss and enforcing transactionally that at least one field remains non-empty on creates and partial updates.
- **Clean Calendar Sync, WhatsApp Share, Flyer OCR & Split Form Inputs (`src/lib/ical.ts`, `src/lib/whatsapp.ts`, `src/features/calendar/shared/`, `src/services/visionService.ts`, `src/components/`):**
  - Updated `.ics` export, "Add to Google Calendar" links, and Shared Google Calendar sync to place clean `address` in `LOCATION` (falling back to `venueName` only when `address` is empty) and `Zaal: <venueName>` in event descriptions when both exist; updated WhatsApp share text to display `venueName · address` and omit `"te ..."` when both are empty.
  - Updated AI flyer OCR prompts/parsers (`visionService.ts` with legacy `location` fallback), `QuizMetadataFields`, `QuizEntryForm`, `EditQuizDialog`, `QuizCard` (preserving a single outer `<Link>` with zero nested `<a>` tags), `QuizzesDashboard`, and `ActionToolbar`.

### Architectural Changes

- **Core Domain Isolation & Contract Synchronization (`src/lib/jsonExtract.ts`, `docs/`):**
  - Extracted shared linear-time `stripMarkdownJsonFence` into `src/lib/jsonExtract.ts` (`ADR 0015`) for both `visionService.ts` and `addressLookupService.ts`, while keeping `src/services/quizService.ts` 100% isolated from external lookup features (`ADR 0002`, `tests/features/core-isolation.test.ts`).
  - Documented `ADR 0019`, updated `docs/api/openapi.yaml` (`/api/locations/lookup`, `VisionExtractionResponse`), `docs/database/schema.md`, `docs/architecture/overview.md`, `docs/infrastructure/backing-services.md`, `docs/deployment/overview.md`, `DEPLOYMENT.md`, `docker-compose.prod.yml`, and `.env.example`.

---

## [v2.20.0] - 2026-12-21

### Security

- **Salted `scrypt` PIN Storage & Mandatory Production `PIN_PEPPER` (`#C.1`, `ADR 0018`, `src/lib/crypto.ts`, `src/lib/auth.ts`):**
  - Replaced unsalted SHA-256 PIN hashing (`hashToken`) with async Node.js built-in `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte key, `scrypt$v1$...` format) mixed with `HMAC-SHA256(PIN_PEPPER, pin)`, while keeping `hashToken()` untouched for high-entropy `Session` and `Invite` tokens.
  - Enforced fail-closed runtime validation requiring `PIN_PEPPER` (`>= 16` characters) in `NODE_ENV === "production"` without breaking secretless `next build` or `/auth/login` healthchecks, alongside optional `PIN_PEPPER_PREVIOUS` zero-downtime secret rotation.
  - Added race-safe transparent login migration (`verifyMemberPin` guarded by conditional `updateMany({ where: { id, pinHash } })`) and one-time invalidation of stale sessions holding legacy 64-hex SHA-256 hashes (`validateSession`), prompting active devices once on next app open to upgrade their database hash without resetting any PIN.

### Changed

- **Production Container, E2E & Documentation Alignment (`docker-compose.prod.yml`, `scripts/docker-smoke.sh`, `playwright.config.ts`, `.env.example`, `DEPLOYMENT.md`, `docs/`):**
  - Wired `PIN_PEPPER` and `PIN_PEPPER_PREVIOUS` into `docker-compose.prod.yml`, injected runtime-generated ephemeral peppers in `scripts/docker-smoke.sh`, aligned `playwright.config.ts` and `tests/e2e-browser/helpers/e2eDb.ts` on `hashPin`, documented `PIN_PEPPER` setup/rotation in `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/backing-services.md`, `docs/architecture/overview.md`, and `docs/architecture/roles-and-permissions.md`, and scheduled `#C.8` in `docs/roadmap.md` to retire the legacy SHA-256 fallback after rollout.

---

## [v2.19.1] - 2026-12-19

### Architectural Changes

- **Vercel Decommission & Exclusive Dokploy Consolidation (`ADR 0017`, `src/lib/storage.ts`, `src/lib/storagePruner.ts`, `package.json`, `docs/`):**
  - Removed `@vercel/blob`, `BLOB_READ_WRITE_TOKEN` dual-mode storage branching, `vercel.json`, and Vercel preview build guards (simplifying `package.json` `"build"` to `next build`), consolidating flyer storage exclusively on local persistent Docker volumes (`public/uploads/`).
  - Streamlined `package.json` scripts (`"private": true`), archived `migration-vercel-to-dokploy.md` under `docs/deployment/archive/`, and synced `DEPLOYMENT.md`, `README.md`, `docs/deployment/overview.md`, `docs/infrastructure/backing-services.md`, `docs/architecture/overview.md`, `docs/integrations.md`, and `docs/api/openapi.yaml`.

---

## [v2.19.0] - 2026-12-19

### Added

- **Read-Only Guest / Explorer Access (`#C.7`, `prisma/schema.prisma`, `src/lib/auth.ts`, `src/lib/writeSession.ts`, `src/services/memberService.ts`, `src/components/`, `ADR 0008`):**
  - Added `Role.GUEST` via versioned Prisma migration (`20261219000000_add_guest_role`) and amended `ADR 0008` + `docs/architecture/roles-and-permissions.md` for the 3-role hierarchy (`GUEST < USER < ADMIN`).
  - Added guest invite creation (`Teamlid` vs `Gast (alleen-lezen)`), dedicated **Gasten** roster section, non-destructive `GUEST` → `USER` promotion, and clean `deleteGuestMember` hard deletion (`Invite`/`Session` cascade) in `/admin/members` (`MemberRosterClient.tsx`, `adminActions.ts`), while excluding `GUEST` from `/admin` `"leden"` counts (`src/app/admin/page.tsx`) and `getAllMembers()`.
  - Wired read-only guest mode (`isReadOnly`) across `/quizzes`, `/quizzes/[id]`, and `/quizzes/new` (`QuizzesDashboard`, `QuizDetailClient`, `RsvpControl`, `ActionToolbar`, `QuizRatingWidget`): keeps write controls visibly `disabled` (converting interactive registration/mailto/WhatsApp `<a>` links to `<button type="button" disabled>`) alongside `"Gastmodus (alleen-lezen)"` banners while keeping `FlyerLightbox`, `.ics`, and Google Calendar exports active.
  - Added `tests/e2e-browser/guest-readonly.spec.ts` covering guest PIN login, disabled UI states, `/quizzes/new` guard, `/quizzes/[id]/edit` redirect, `/admin` unauthorized dialog, and `@axe-core/playwright` WCAG AA audits.

### Security

- **Server-Side Guest Write Isolation (`src/lib/writeSession.ts`, `src/actions/`, `src/services/`, `src/app/api/quizzes/`):**
  - Enforced `requireWriteMemberSession()` across all 9 mutating non-admin Server Actions (`quizActions`, `rsvpActions`, `guestActions`, `registrationActions`, `ratingActions`), guarded `rsvpService` (`adminOverrideAttend` / `adminOverrideDecline`), `registrationService`, and `paymentService` against `GUEST` targets/actors (preventing `Restrict` FK poisoning), and enforced `401` → `403` (`READ_ONLY_GUEST_ERROR`) on `POST /api/quizzes/upload-flyer` and `POST /api/quizzes/extract` (synced with `docs/api/openapi.yaml` and `tests/api/openapi-sync.test.ts`).

---

## [v2.18.0] - 2026-12-19

### Added

- **External PocketBase Feedback Intake & Maintainer Resend Alerts (`#F.4`, `ADR 0016`, `src/lib/pocketbaseFeedback.ts`, `src/features/capabilities/`, `docs/deployment/pocketbase-feedback.md`):**
  - Added opt-in `feedback` capability (`ENABLE_FEEDBACK="true"` with `POCKETBASE_FEEDBACK_URL` and `POCKETBASE_FEEDBACK_TOKEN`), hiding `<FeedbackWidget />` in `RootLayout` when disabled (`ADR 0002`) while keeping standalone component rendering intact.
  - Added stateless, zero-dependency `forwardFeedbackToPocketBase` client forwarding validated multipart payloads (`category`, `message`, `pageUrl`, `userAgent`, `memberName`, `appOrigin`, optional `screenshot`) with `X-Feedback-Token` and `10s` `AbortSignal.timeout` to an independently hosted PocketBase `v0.43.1` service with `onRecordAfterCreateSuccess` Resend alerting (`alerts@notify.marcbogaerts.be`).
  - Documented the standalone Dokploy PocketBase Compose setup, collection schema, append-only API rules, `pb_hooks/feedback.pb.js` script, and Backblaze B2 backups in `docs/deployment/pocketbase-feedback.md` and `DEPLOYMENT.md`.

### Changed

- **Isolated SonarQube Cloud CI Job & Dependabot Auto-Merge (`.github/workflows/ci.yml`, `.github/workflows/dependabot-auto-merge.yml`, `ADR 0015`, `docs/deployment/overview.md`, `DEPLOYMENT.md`):**
  - Moved `SonarQube Cloud Scan` out of `validate` into a dedicated parallel `sonar` job (`needs: validate`) consuming the `coverage-lcov` artifact (`coverage/lcov.info`), installing dependencies with `npm ci --ignore-scripts` and `./node_modules/.bin/prisma generate` for full SonarJS TypeScript resolution, gating execution via `check-token`, and scoping `SONAR_TOKEN` solely to `SonarSource/sonarqube-scan-action` so `npm run check:all` never runs with `SONAR_TOKEN` in its environment and external fork PRs skip cleanly.
  - Added `.github/workflows/dependabot-auto-merge.yml` (`pull_request_target` on `main`, zero PR checkout, SHA-pinned `dependabot/fetch-metadata@v3.1.0`) to automatically arm `gh pr merge --auto --squash` strictly for `dependabot[bot]` `npm_and_yarn` `semver-patch` and `semver-minor` pull requests (leaving `semver-major` and `github-actions` updates for manual review).

### Architectural Changes

- **Removed Feedback Persistence, Storage & `/admin/feedback` From `be-quiz` (`ADR 0016`, `prisma/migrations/20261219113648_remove_feedback_model/`):**
  - Refactored `submitFeedbackAction` (`src/actions/feedbackActions.ts`) into a stateless append-only intake proxy retaining `ADR 0013` rate limits (`feedback_member`, `feedback_ip`, `feedback_ip_unidentified`), `2 MB`/`5 MB` caps, `detectImageMimeType` magic-byte checks, and `getAppOriginFromHeaders()`—with zero `RESEND_API_KEY`, maintenance DB credentials, or `domainEvents` coupling inside `be-quiz`.
  - Removed `/admin/feedback`, `AdminFeedbackClient.tsx`, `toggleFeedbackResolvedAction`, `deleteFeedbackAction`, `src/lib/feedbackStorage.ts`, the `Feedback & Problemen` card from `/admin`, and the `Feedback` / `FeedbackCategory` Prisma models via checked-in SQL migration (`20261219113648_remove_feedback_model`), updating `src/lib/db.ts`, `src/lib/storagePruner.ts`, `src/lib/events/types.ts`, and all unit/integration/E2E tests.

## [v2.17.0] - 2026-12-13

### Added

- **App-Wide Responsive Tablet, Landscape & Desktop Layout (`#F.6`, `src/app/layout.tsx`, `src/app/globals.css`, `src/components/`, `src/app/admin/`, `src/app/auth/`):**
  - Expanded `<main>` in `RootLayout` progressively (`w-full sm:max-w-2xl sm:border-x sm:border-slate-200 md:max-w-4xl lg:max-w-6xl`) while keeping phone portrait (`<640px`) single-column flow unchanged and adding `@custom-variant landscape-short (@media (orientation: landscape) and (max-height: 500px));` in `src/app/globals.css` (with `"tailwindStylesheet": "./src/app/globals.css"` in `.prettierrc.json`) to compact headers, flyer banners, and auth hero spacing on rotated phones.
  - Upgraded `/quizzes` (`QuizzesDashboard.tsx`, `QuizCard.tsx`, `TimelineTabs.tsx`) to render `1` → `2` (`sm:`) → `3` (`lg:`) column Z-pattern row-major grids with equal-height cards (`min-w-0`, grouped upper card content, `flex-wrap` footer) while keeping `In Beraad` / `Gepland` / `Archief` tabs full width (`w-full`) on every viewport.
  - Upgraded `/quizzes/[id]` (`QuizDetailClient.tsx`, `RsvpControl.tsx`, `TeamLineup.tsx`, `QuizRatingWidget.tsx`) to split into two independent columns at `md:`+ (`Left`: Flyer, Meta, Rating, `ActionToolbar`; `Right`: `RsvpControl`, Guest/Enroll actions, `TeamLineup`) using `contents md:block` + `order-1..7 md:order-none` so `<768px` portrait order remains exact without phantom gaps.
  - Upgraded `/quizzes/new` (`QuizEntryForm.tsx` 2-col flyer/form split), `/quizzes/[id]/edit` (`EditQuizClient.tsx` `max-w-2xl` cap), `/admin` (`md:grid-cols-2 lg:grid-cols-3` hub), `/admin/members` (`MemberRosterClient.tsx` 2-col add/roster split), `/admin/feedback` (`AdminFeedbackClient.tsx` full-width `w-full` filters + `md:grid-cols-2` equal-height cards), `/admin/settings` (`max-w-xl` cap), and `/auth/login` + `/auth/set-pin` (`landscape-short` spacing).
- **4-Viewport Playwright Geometry & Component Layout Tests (`tests/components/ResponsiveLayout.test.tsx`, `tests/e2e-browser/a11y-viewports.spec.ts`, `tests/e2e-browser/helpers/e2eDb.ts`):**
  - Added `ResponsiveLayout.test.tsx` (`renderToStaticMarkup` under Vitest `environment: "node"`) and `seedMultiQuizE2eState()` (keeping `seedE2eState()` backward-compatible).
  - Expanded Playwright + `@axe-core/playwright` overflow and WCAG 2.0/2.1 A/AA coverage across 4 viewports (`390×844`, `844×390`, `768×1024`, `1280×800`) and 9 routes (`/auth/login`, `/quizzes`, `/quizzes/[id]`, `/quizzes/new`, `/quizzes/[id]/edit`, `/admin`, `/admin/members`, `/admin/feedback`, `/admin/settings`), including strict non-overlapping bounding-box assertions for 1/2/3-column Z-pattern and split-view geometry.
- **Implementation Effort & AI Cost Ledger (`docs/superpowers/audit/implementation-costs.md`):**
  - Created a permanent ledger tracking initial vs. updated scope estimates and actual delivery costs across milestones independently of `docs/roadmap.md`.

### Fixed

- **WCAG 2.0/2.1 AA Color-Contrast Hardening (`src/app/quizzes/new/page.tsx`, `src/components/QuizMetadataFields.tsx`, `src/components/EditQuizClient.tsx`, `src/components/MemberRosterClient.tsx`, `src/app/admin/feedback/page.tsx`, `src/components/AdminFeedbackClient.tsx`):**
  - Strengthened low-contrast `text-slate-400`/`500` labels, `text-red-600` on `bg-red-50` badges/buttons (including `"Admin Beheer"` and `"Naar Leden"`), `text-rose-600` on `bg-rose-50`, and `bg-emerald-600` action buttons to WCAG 2 AA `4.5:1`-compliant Tailwind shades surfaced by the expanded `@axe-core/playwright` audit.

---

## [v2.16.0] - 2026-12-13

### Changed

- **Dashboard Quiz Ordering by Proximity to Now (`src/components/QuizzesDashboard.tsx`, `tests/components/QuizzesDashboardOrdering.test.tsx`):**
  - Updated `/quizzes` dashboard timeline sorting so quizzes closest to "now" are always presented at the top:
    - **"In Beraad" & "Gepland" (Upcoming):** Ordered ascending by `startsAt` (`startsAt ASC`) so the nearest upcoming quizzes appear at the top.
    - **"Archief" (Past / Concluded / Cancelled):** Ordered descending by `startsAt` (`startsAt DESC`) so the most recently concluded quizzes appear at the top, avoiding the need to scroll through past history.
  - Implemented as a pure state derivation in `QuizzesDashboard` (`[...tabQuizzes].sort(...)`) preserving the underlying `initialQuizzes` array and database query contracts without mutation (`ADR 0003`).

---

## [v2.15.0] - 2026-12-12

### Added

- **Playwright E2E Harness & Lean 3-Journey Smoke Suite (`playwright.config.ts`, `tests/e2e-browser/`, `#E.4` Starter):** Added `@playwright/test` (`1.66.0`) and `npm run test:e2e` running against production `next start -p 3100` and an isolated `schema=e2e` PostgreSQL schema (`tests/e2e-browser/helpers/e2eDb.ts`, `helpers/authFlow.ts`), delivering initial browser journeys for `src/proxy.ts` HTTP redirects + PIN login + `/admin` role guard (`auth-routing.spec.ts`) and `/quizzes/[id]` RSVP toggling + `EditQuizDialog` persistence (`quiz-rsvp-edit.spec.ts`), while excluding `tests/e2e-browser/**` from Vitest (`vitest.config.ts`) so Vitest remains strictly `environment: "node"` (`ADR 0003`, `ADR 0011`).
- **Automated WCAG Accessibility & Multi-Viewport Overflow Checks (`tests/e2e-browser/a11y-viewports.spec.ts`, `#E.5`):** Added `@axe-core/playwright` (`4.14.1`) WCAG 2.0/2.1 A/AA audits and horizontal-overflow assertions (`scrollWidth <= innerWidth`) across mobile portrait (`390×844`), mobile landscape (`844×390`), and tablet (`768×1024`) viewports on `/auth/login`, `/quizzes`, `/quizzes/[id]`, and `/admin`.
- **Blocking CI `e2e` Job (`.github/workflows/ci.yml`):** Added `Playwright E2E & Axe Smoke` (`needs: validate`, `postgres:17-alpine`, Node `24`, `schema=e2e`) using `./node_modules/.bin/*` executables (zero `npx`), cached Chromium binaries, unconditional `./node_modules/.bin/playwright install-deps chromium`, `./node_modules/.bin/next build`, `npm run test:e2e`, and `playwright-report/` artifact upload on failure (`ADR 0005`, `ADR 0011`).

### Fixed

- **Production Loopback HTTP Protocol Resolution (`src/lib/requestUrl.ts`, `tests/lib/requestUrl.test.ts`):** Updated `getRequestOrigin()` and `getAppOriginFromHeaders()` so requests lacking `x-forwarded-proto` on loopback hosts (`localhost`, `127.0.0.1`, `[::1]`) or with an `http://` `APP_URL` resolve `http` rather than defaulting to `https` under `NODE_ENV=production` (`next start`), preserving `x-forwarded-proto` and HTTPS production behavior behind Traefik/Vercel.
- **WCAG 2.0/2.1 AA Viewport Scaling & Color Contrast (`src/app/layout.tsx`, `src/components/`, `src/app/admin/page.tsx`):** Removed `maximumScale: 1` and `userScalable: false` from `RootLayout`'s `viewport` export (`tests/components/AppFooter.test.tsx`) to restore mobile pinch-to-zoom (`WCAG 1.4.4`), and strengthened low-contrast `text-slate-400` labels and white-on-`600`/`500` badges/CTAs to `text-slate-500`/`600` and `-700` shades (`AppFooter`, `QuizCard`, `QuizDetailClient`, `TeamLineup`, `QuizzesDashboard`, `ActionToolbar`, `AlertDialog`, and `/admin`) so all audited screens meet WCAG 2 AA `4.5:1` contrast (`WCAG 1.4.3`).

---

## [v2.14.0] - 2026-12-12

### Added

- **Vitest V8 Coverage Gate (`vitest.config.ts`, `package.json`, `#E.8`):** Added `@vitest/coverage-v8` (`npm run test:coverage` inside `npm run check:all`) emitting `coverage/lcov.info` with calibrated thresholds (`lines: 60`, `statements: 59`, `functions: 49`, `branches: 58`) while keeping Vitest in `environment: "node"` and excluding App Router SSR shells (`page`/`layout`/`loading`/`error`/`not-found`) and `src/instrumentation.ts`.
- **Type-Aware ESLint & SonarJS Rules (`eslint.config.mjs`, `src/lib/errors.ts`):** Upgraded ESLint 10 flat configuration to `tseslint.configs.recommendedTypeChecked` (strict `no-unsafe-*` across `src/**` and `scripts/**`; relaxed only for `no-unsafe-*` and `unbound-method` in `tests/**`) and `eslint-plugin-sonarjs` (`sonarjs.configs.recommended`), plus shared `getErrorMessage()` narrowing in `src/lib/errors.ts`.
- **SonarQube Cloud CI Integration (`sonar-project.properties`, `.github/workflows/ci.yml`):** Configured `Controlix_be-quiz` (`controlix` org, `sonar.qualitygate.wait=true`, `coverage/lcov.info` upload, `sonar.cpd.exclusions=tests/**`) and wired SHA-pinned `SonarSource/sonarqube-scan-action` (`v8.5.1`) with `fetch-depth: 0` and `if: ${{ env.SONAR_TOKEN != '' }}` so untrusted fork/Dependabot PRs without secrets skip cleanly.
- **Architecture Decision Record & Infrastructure Topology (`docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`, `docs/infrastructure/`):** Accepted `ADR 0015` (with amendments to `ADR 0004` and `ADR 0011`), added SonarQube Cloud to `docs/infrastructure/overview.md` and `docs/infrastructure/backing-services.md`, and documented `DEV_ALLOWED_ORIGINS` and CI-only `SONAR_TOKEN` across `.env.example`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, and `docs/architecture/overview.md`.

### Changed

- **Production Duplication & Core Decoupling (`src/actions/rsvpActions.ts`, `src/lib/flyerUploadRequest.ts`, `src/app/api/quizzes/`):** Extracted shared `updateRsvpAction` in `rsvpActions.ts` and shared `parseAndValidateFlyerUpload` in `src/lib/flyerUploadRequest.ts`, keeping `extract/route.ts` capability gating (`501`) ahead of rate limiting (`429`) and switching `upload-flyer/route.ts` to import `saveUploadedFlyer` directly from `@/lib/storage` with zero `@/features/vision` imports (`ADR 0002`).
- **Environment-Driven Dev Origins (`src/lib/devOrigins.ts`, `next.config.ts`, `.env.example`):** Replaced the hardcoded LAN IP in `next.config.ts` with `parseAllowedDevOrigins(process.env.DEV_ALLOWED_ORIGINS)` merged with `["tinyx.local", "*.local", "localhost"]`.

### Fixed

- **ReDoS Regexes, Floating Promises & Script Hygiene (`src/lib/quizValidation.ts`, `src/services/visionService.ts`, `src/lib/rateLimit.ts`, `src/lib/events/bus.ts`, `scripts/`):** Replaced backtracking regexes with linear-time structural email checks and deterministic markdown fence slicing, attached `.catch(() => {})` to dynamic `after()` scheduling, converted `scripts/release-stats.ts` to `execFileSync("git", ...)` with a fixed safe `PATH`, and updated `scripts/stop-dev.sh` to `bash` `[[ ... ]]` conditionals.
- **UI Accessibility & Type Safety (`src/components/`):** Associated `<label htmlFor>`/`id` inputs via `useId()`, replaced misused `<label>` group headings with semantic `<p>`/`role="group"`, removed `autoFocus` across `SetPinClient`, `LoginPinClient`, `AddGuestDialog`, and `FeedbackWidget`, converted clickable upload/thumbnail containers in `FlyerUploader` and `AdminFeedbackClient` to native `<button type="button">` controls, handled `onReorder` / `processFile` promises cleanly, and replaced `isNaN` with `Number.isNaN` in `TeamLineup`.

### Security

- **Hardened Dependency Installs & SHA-Pinned Actions (`Dockerfile`, `.github/workflows/ci.yml`, `.github/workflows/security.yml`):** Switched CI and `Dockerfile` `deps` to `npm ci --ignore-scripts` (with explicit `node node_modules/@prisma/engines/scripts/postinstall.js` for the offline `migrator` target and `npx prisma generate` in CI) and pinned `gitleaks/gitleaks-action` (`v3`) and `SonarSource/sonarqube-scan-action` (`v8.5.1`) to full commit SHAs while keeping `audit-ci.json` `allowlist: []` empty.

---

## [v2.13.1] - 2026-12-12

### Added

- **App Version Footer (`src/components/AppFooter.tsx`, `src/app/layout.tsx`):** Added a subtle centered version label (`vX.Y.Z`) in the bottom footer across all screens inside `RootLayout`, sourced directly from `package.json#version` at build time so deployed releases are verifiable at a glance without colliding with the floating feedback pill.

---

## [v2.13.0] - 2026-12-12

### Added

- **Full Flyer Viewer / Lightbox on Quiz Detail (`#F.8`, `src/components/FlyerLightbox.tsx`, `src/components/QuizDetailClient.tsx`):** Made the uploaded quiz flyer header interactive with a `"Bekijk volledige flyer"` pill trigger opening a clean, accessible full-screen lightbox (`role="dialog"`, `aria-modal="true"`, uncropped `object-contain` display, close button, `Escape` key, and backdrop dismissal) while keeping the `<h2>` title overlay outside `<button>` for valid HTML5 and accessibility.

### Fixed

- **Valid PWA App Icons & Tab Metadata (`#F.7`, `public/icon-192.png`, `public/icon-512.png`, `src/app/layout.tsx`):** Replaced the `1×1` placeholder PNGs with transparent-corner `192×192` and `512×512` RGBA PNG app icons matching `public/manifest.json`, and linked `icons: { icon: "/icon-192.png", apple: "/icon-192.png" }` in `generateMetadata()` so the icon displays in browser tabs, bookmarks, and PWA install prompts.

---

## [v2.12.0] - 2026-12-11

### Added

- **Flexible Multi-Channel Quiz Registration (`#A.5`, `src/lib/registrationChannels.ts`, `src/lib/quizValidation.ts`, `prisma/migrations/20261211214853_add_quiz_registration_note/`):** Added `Quiz.registrationNote` (`String?`) alongside `organizerEmail` and `registrationUrl`, shared URL/note inputs across `QuizMetadataFields`, `QuizEntryForm`, and `EditQuizDialog`, AI Vision extraction of `registrationNote` (`src/services/visionService.ts` + `docs/api/openapi.yaml`), and multi-channel display in `ActionToolbar` (external registration link button with platform hint such as `Google Formulier`, `Facebook`, or hostname, inline `Inschrijfinstructies` callout, and smart `mailto:` fallback/suppression).

### Changed

- **Pure Client-Safe Quiz Validation (`src/lib/quizValidation.ts`, `src/actions/quizActions.ts`, `src/services/quizService.ts`):** Extracted `validateQuizFields` out of Prisma-bound `quizService.ts` into pure `src/lib/quizValidation.ts`, eliminating duplicated email validation in `QuizEntryForm` and `EditQuizDialog` while enforcing validate-before-normalize semantics and service-layer defense-in-depth.

### Security

- **External Registration URL Allowlist & Hardening (`src/lib/registrationChannels.ts`, `src/components/ActionToolbar.tsx`):** Enforced strict `http:` / `https:` URL validation (auto-prepending `https://` for bare domains and `host:port/path` inputs), rejected whitespace/control characters, embedded `user:pass@` credentials, and malformed hostnames across client validation, Server Actions, domain services, and the render-time `getSafeExternalUrl` guard with `target="_blank" rel="noopener noreferrer"`.

---

## [v2.11.1] - 2026-12-09

### Added

- **Docker Compose Production Smoke Test (`scripts/docker-smoke.sh`, `.github/workflows/ci.yml` `docker-smoke`, `#E.3`):** Added an isolated end-to-end production Compose smoke test (`--env-file /dev/null` against `docker-compose.prod.yml` + ephemeral loopback port override) verifying `migrator` exit `0`, DB-free `next build`, `app` healthcheck, `GET /auth/login` (`200`), `UID 1001` runtime write to `/app/public/uploads/`, and runtime `GET /uploads/smoke-check.png` (`200`, `image/png`, `nosniff`) without container restarts.

### Changed

- **CI Runtime & Database Parity (`.github/workflows/ci.yml`, `docs/adr/0005-ci-postgresql-service-container.md`, `docs/deployment/overview.md`):** Upgraded the GitHub Actions `validate` job from Node `22` / `postgres:16-alpine` to **Node `24`** / **`postgres:17-alpine`** matching `Dockerfile` and `docker-compose.prod.yml` (`ADR 0010`), and amended `ADR 0005`.

---

## [v2.11.0] - 2026-12-09

### Added

- **Automated Off-Site Backups & Restore Verification (`#E.2`, Dokploy + Backblaze B2):** Configured daily off-site backups on Dokploy (`be-quiz-8c0dsm`) targeting Backblaze B2 (`backblaze-b2-be-quiz`, `eu-central`):
  - Daily PostgreSQL custom-format dump (`0 3 * * *`, `dokploy/postgres`, keeping `30` snapshots, `be_quiz` / `quiz`) verified with `2026-12-09T12-57-36-407Z.sql.gz`.
  - Daily zero-downtime uploads volume archive (`15 3 * * *`, `dokploy/uploads`, keeping `14` snapshots, `turnOff: false`, `be-quiz-8c0dsm_uploads_data`) verified with `be-quiz-8c0dsm_uploads_data-2026-12-09T12-35-43-592Z.tar`.
  - Active **Resend** backup-failure notification channel (`Resend Backup Alerts`, verified sender `alerts@notify.marcbogaerts.be`) subscribed to both `databaseBackup` and `volumeBackup` events.
- **Architecture Decision Record (`docs/adr/0014-automated-dokploy-s3-backups.md`):** Documented and accepted the Dokploy-native S3 backup architecture, named-volume & `turnOff: false` invariants, Backblaze B2 lifecycle/Object Lock requirements, non-root `1001:1001` restore ownership, and prefix-isolated future migration path to a deduplicated `restic` Compose sidecar.

### Changed

- **Disaster Recovery, Backup & Notification Runbooks (`DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/overview.md`, `docs/infrastructure/backing-services.md`):** Added Backblaze B2 (and Cloudflare R2 alternative) provisioning instructions, verified Dokploy destination/schedule defaults, Resend DNS/alerting setup (`notify.marcbogaerts.be`, `databaseBackup` + `volumeBackup`), external S3/Resend egress inventory, and tested `gunzip | pg_restore` + `tar` volume restore commands (`up --no-start`, `prisma migrate status`, `chown -R 1001:1001`).

---

## [v2.10.0] - 2026-12-06

### Added

- **Rate-Limiting Engine & Schema (`src/lib/rateLimit.ts`, `src/lib/clientIp.ts`, `prisma/schema.prisma`, `prisma/migrations/20261206103816_add_rate_limiter_and_revoke_seed_invite/`):** Added `RateLimiterFlexible` table and `rate-limiter-flexible` (`RateLimiterPrisma` with `globalThis` registry, `inMemoryBlockOnConsumed` hot-blocking, and `after()`-scheduled opportunistic cleanup) alongside proxy header extraction (`clientIp.ts`).
- **Invite-Bound PIN Setup Page (`/auth/set-pin`, `src/app/auth/set-pin/page.tsx`, `src/components/SetPinClient.tsx`):** Added dedicated onboarding page reached after claiming an invite or reset link when `pinHash === null`, enforced across authenticated RSC entry points (`quizzes`, `admin`).
- **Magic-Byte Image Validator (`src/lib/imageValidation.ts`):** Added strict JPEG, PNG, and WEBP magic-byte signature validation ignoring spoofed client `Content-Type` headers across flyer uploads, AI extraction, and feedback screenshots.
- **Architecture Decision Record (`docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md`):** Documented and accepted the three-layer defense-in-depth rate-limiting and PIN abuse protection architecture.

### Changed

- **Feedback Protection & Visitor Context (`src/actions/feedbackActions.ts`, `src/components/FeedbackWidget.tsx`, `src/app/layout.tsx`):** Applied tiered feedback limits (Anonymous: `3/hr` per IP / `10/hr` unidentified, `2 MB` screenshot cap; Authenticated: `15/hr` per member, `5 MB` cap), enforced `2000`-char message and `500`-char metadata bounds, and displayed `"Bezoeker (niet aangemeld)"` for unauthenticated visitors.
- **Admin PIN Reset UX (`src/components/MemberRosterClient.tsx`):** Replaced plain `AlertDialog` copy with explicit session-revocation confirmation, `isResettingPin` in-flight guard, and a 1-tap copyable emerald reset-link banner.
- **Deployment & API Documentation (`DEPLOYMENT.md`, `docs/api/openapi.yaml`, `docs/database/schema.md`, `docs/architecture/roles-and-permissions.md`):** Documented Dokploy Traefik / Cloudflare edge rate-limiting YAML, random non-dev seed onboarding tokens, `RateLimiterFlexible`, and OpenAPI `401`/`429`/`/auth/set-pin` contracts.

### Security

- **PIN Brute-Force Cooldowns & `/auth/login` Hardening (`src/actions/authActions.ts`, `src/services/memberService.ts`, `src/components/LoginPinClient.tsx`):** Enforced temporary 15-minute cooldowns on `loginWithPinAction` (`5` member fails / `15` IP fails / `30` unidentified-IP fails in 15 min), stripped member `role` from public `/auth/login` props (`getLoginMembers()`), and replaced unauthenticated `"Nieuw (kies PIN)"` claiming with `"Wacht op uitnodigingslink"`.
- **Invite-Bound PIN Onboarding, Session Revocation & Seed Hardening (`src/actions/authActions.ts`, `src/lib/auth.ts`, `src/app/auth/join/route.ts`, `prisma/seed.ts`):** Bound `setupInitialPinAction` strictly to `getSessionMember()`, revoked all active `Session` rows upon `adminResetMemberPinAction`, gated `"admin-marc-login"` strictly to `NODE_ENV === "development"`, purged any legacy `"admin-marc-login"` invite hash in SQL migration, and generated random one-time admin seed tokens outside development.
- **Post-Auth Quotas & `#C.5` Route/Action Authorization (`src/actions/quizActions.ts`, `src/services/quizService.ts`, `src/actions/guestActions.ts`, `src/services/rsvpService.ts`, `src/app/api/quizzes/upload-flyer/route.ts`, `src/app/api/quizzes/extract/route.ts`):** Derived `createdById` strictly from `getSessionMember()` in `createQuizAction` (`10/hr`, max `50` active `OPEN` quizzes), enforced `15/hr` and `10` guests/team in `addGuestAction`, enforced `401` session checks before `501` capability checks on flyer routes, and applied a shared `15/hr` `flyer_member` quota (`429`).

---

## [v2.9.1] - 2026-12-05

### Changed

- **Consolidated Dependency & Workflow Updates (`package.json`, `package-lock.json`, `.github/workflows/security.yml`):** Rolled PRs `#25`–`#33` into a single update bumping `@vercel/blob` (`2.9.0`), `html2canvas-pro` (`2.6.5`), `@tailwindcss/postcss` (`4.3.5`), `@types/react` (`19.3.3`), `eslint-config-prettier` (`10.1.9`), `knip` (`6.49.0`), `lint-staged` (`17.6.3`), `postcss` (`8.5.34`), and `github/codeql-action` (`v3` → `v4`).
- **Dependabot Grouping & Major-Upgrade Guardrails (`.github/dependabot.yml`):** Grouped `prisma` and `@prisma/client` together, grouped remaining `npm` and `github-actions` updates into single consolidated PRs, and configured `version-update:semver-major` ignores for `prisma`, `@prisma/client`, and `typescript` until scheduled migrations (`#E.1`).
- **Backlog & PR Housekeeping (`docs/roadmap.md`, `docs/superpowers/feedback/archive-v2.9.1-completed.md`):** Closed superseded/incompatible PRs (`#7`, `#13`, `#15`, `#25`–`#33`), archived the completed Dependabot configuration item, and updated `#15 Flexible Quiz Registration Channels` scope with client-side QR code decoding.

### Security

- **Transitive Dependency Vulnerability Overrides (`package.json#overrides`):** Added `"cross-spawn": "^7.1.1"` (`GHSA-ghv9-86vm-4v8m`, `GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f`) and bumped `"minimatch": "^11.0.8"` (`GHSA-cf2h-pxjq-68xw`, `GHSA-c859-jr93-m5j4`, `GHSA-hqmv-qgp3-jx75`), resolving all `audit-ci` failures while keeping `audit-ci.json` `allowlist: []` empty.

---

## [v2.9.0] - 2026-12-01

### Added

- **Runtime Local Upload Serving (`src/app/uploads/[...path]/route.ts`, `tests/api/uploads-serve.test.ts`, `docs/api/openapi.yaml`):** Added a Node.js `GET` Route Handler serving `.jpg`, `.jpeg`, `.png`, and `.webp` images directly from `public/uploads/` with path-traversal protection and `nosniff` headers—fixing Next.js standalone production's startup-only `public/` scan so newly uploaded flyers and feedback screenshots load immediately with HTTP `200` without container restarts.
- **Dedicated `migrator` Docker Target (`Dockerfile`):** Added an offline pinned Prisma `6.19.3` `migrator` stage (`./node_modules/.bin/prisma migrate deploy`, `PRISMA_HIDE_UPDATE_MESSAGE=1`, `CHECKPOINT_DISABLE=1`) separated from the minimal non-root `runner` (`UID 1001`, `CMD ["node", "server.js"]`).
- **Backlog Item `#14` (`docs/roadmap.md`):** Tracked replacing the `1x1` placeholder `public/icon-192.png` and `public/icon-512.png` assets matching `public/manifest.json`.

### Changed

- **Container Runtime & Compose Orchestration (`Dockerfile`, `docker-compose.prod.yml`):** Upgraded container base runtime to `node:24-alpine` (matching Vercel Node 24) and PostgreSQL to `postgres:17-alpine` (matching Vercel PG 17), wired a one-shot `migrate` init service gating `app` startup, removed hardcoded container/volume/network names and default `0.0.0.0` host port exposure, aligned all five `ENABLE_*` capability defaults to `false`, passed `OPENAI_API_KEY` alongside `GEMINI_API_KEY`, and added an `app` healthcheck.
- **Build & Ignore Hygiene (`.dockerignore`, `.gitignore`, `AGENTS.md`):** Excluded `.env*`, `*.dump`, `tmp-blobs`, and `public/uploads` from Docker build contexts and `*.dump` from Git; documented the `[vercel skip]` commit-message convention in `AGENTS.md`.
- **Deployment & Migration Runbooks (`DEPLOYMENT.md`, `.env.example`, `docs/deployment/overview.md`, `docs/deployment/migration-vercel-to-dokploy.md`):** Resolved all `B1`, `B2`, `I1`, `I2`, `M1`, `M2`, and `M3` review findings (`"flyerImageUrl"`/`"screenshot"` SQL columns, `1001:1001` upload ownership, `prisma_postgres` extension TOC filter on `pg_restore`, Docker-based `pg_dump`, `createRequire` Blob export, and Vercel vs. Docker variable tables).

### Fixed

- **Build-Time Metadata Prerendering (`src/app/layout.tsx`, `tests/app/layout-metadata.test.ts`):** Wrapped `getConfiguredTeamName()` inside `generateMetadata()` with a `try/catch` fallback to `"Be-Quiz"` so `next build` static prerendering of `/_not-found` inside Docker succeeds without a live database while runtime routes keep querying `TeamSetting`.

### Infrastructure

- **Parallel Production Deployment on Dokploy (`https://be-quiz.marcbogaerts.be`):** Provisioned the `be-quiz` project and Compose stack on Dokploy with Let's Encrypt HTTPS, cloned the Vercel PostgreSQL 17 database and all 13 Blob assets onto `/app/public/uploads` (`1001:1001`), rewrote Blob URLs to `/uploads/...`, and kept Vercel live alongside Dokploy.

---

## [v2.8.0] - 2026-11-29

### Added

- **Versioned Prisma Migrate Baseline (`prisma/migrations/0_init/migration.sql`, `prisma/migrations/migration_lock.toml`):** Initialized Flyway-style SQL migration tracking (`_prisma_migrations`) matching `prisma/schema.prisma` (4 enums, 10 models) with zero schema drift.
- **Migration Helper Scripts (`package.json`):** Added `db:migrate` (`prisma migrate dev`), `db:migrate:deploy`, `db:migrate:status`, and `db:migrate:resolve-init` npm scripts.
- **Architecture Decision Record (`docs/adr/0009-versioned-prisma-migrate-workflow.md`):** Documented the adoption of versioned `prisma migrate` workflows across local development, CI, Vercel Production, and future container deployments (with amendments to ADRs `0005` and `0006`).

### Changed

- **CI Database Provisioning (`.github/workflows/ci.yml`):** Replaced `npx prisma db push` with `npx prisma migrate deploy` so every push and pull request verifies from-scratch PostgreSQL initialization (`?schema=test`) from checked-in SQL migrations.
- **Preview-Safe Production Build Pipeline (`package.json`):** Updated `"build"` to run `npx prisma migrate deploy` automatically before `next build` on local and Vercel Production builds while skipping migrations on `VERCEL_ENV=preview` (protecting the shared Production database during PR previews).
- **Formatting & Documentation Sync (`.prettierignore`, `README.md`, `DEPLOYMENT.md`, `docs/deployment/overview.md`):** Excluded `prisma/migrations/` from Prettier formatting to preserve migration SQL checksums, and updated setup/deployment guides from `prisma db push` to `prisma migrate`.

### Architectural Changes

- Replaced ad-hoc `prisma db push` state-diffing with deterministic, advisory-locked SQL migrations (`prisma migrate dev` / `prisma migrate deploy`) and baselined existing pre-migrate databases (`?schema=public` local dev and live Vercel Production) via `npx prisma migrate resolve --applied 0_init`.

---

## [v2.7.0] - 2026-11-23

### Added

- **Collaborative Edit Quiz Details (`src/components/EditQuizDialog.tsx`, `src/components/QuizMetadataFields.tsx`, `src/actions/quizActions.ts`):**
  - Added `[✏️ Bewerken]` trigger and modal dialog (`EditQuizDialog`) on `/quizzes/[id]` allowing any authenticated member (`USER` or `ADMIN`) to manually fix quiz metadata (`title`, `startsAt`, `location`, `organizerEmail`, `entryFee`) under existing start-time lockdown rules (`isQuizLockedForUser`), while keeping team capacity, registration reset, and quiz cancellation `ADMIN`-only on `/quizzes/[id]/edit`.
  - Added Server Action `updateQuizDetailsAction` enforcing session auth, quiz lock rules, field validation, explicit `null` clearing of optional fields, governance field exclusion, non-fatal `revalidatePath`, and `quiz.details_updated` domain event emission for shared Google Calendar sync.
- **Quiz Start Lockdown & Historical Immutability (`src/lib/quizLock.ts`, `src/components/RsvpControl.tsx`, `src/components/ActionToolbar.tsx`):**
  - Added pure UTC time-and-status evaluator (`isPersonalRsvpLocked`, `isQuizLockedForUser`) with zero schema migrations or cron jobs.
  - Automatically freezes personal self-RSVP controls (_"Ik doe mee"_ / _"Kan niet"_) for all members—including admins—once `startsAt` arrives or when a quiz is `CANCELLED`/`ARCHIVED`, displaying role-specific Dutch status banners (`🔒 Quiz gestart — opstelling definitief`).
  - Locked team registration and entry-fee payment toggles in `ActionToolbar` for regular `USER`s once started while preserving `ADMIN` override controls, post-quiz `QuizRatingWidget` voting, and WhatsApp/Calendar sharing.

### Changed & Removed

- **Shared Quiz Form Fields & Entry-Fee Parsing (`src/components/QuizMetadataFields.tsx`, `src/components/QuizEntryForm.tsx`, `src/services/quizService.ts`):** Extracted shared metadata inputs (`QuizMetadataFields`) and `parseStructuredEntryFee` from `QuizEntryForm` so creation and editing share identical formatting, validation, and European date/time rules, and updated `QuizDetailClient` to manage a single `quizDetails` state object.
- **Authenticated & Lock-Guarded Mutation Actions (`src/actions/rsvpActions.ts`, `src/actions/registrationActions.ts`, `src/actions/guestActions.ts`):** Enforced `getSessionMember()` authentication and server-side lock checks across RSVP, registration, payment, and guest Server Actions (`setRsvp`, `registerTeam`, `toggleFeePayment`), isolated `revalidatePath` calls inside inner `try/catch` blocks, and updated `QuizDetailClient.tsx` handlers to await `{ success: true }` before mutating client state.
- **Test Suite Modernization & Review Policy (`tests/`, `AGENTS.md`):** Replaced 6 brittle `fs.readFileSync` source-scraping UI tests (`tests/ui/adminNav`, `dashboardHeader`, `emptyDashboard`, `formDateInputs`, `actionToolbarRegistration`, `adminFeedbackView`) with real React `renderToStaticMarkup` tests (`.test.tsx`) under Vitest `environment: "node"`; fixed `tests/ui/adminLayout.test.ts` to mock lower-level boundaries (`next/headers` `cookies` and `@/lib/db` `prisma.session`) instead of `@/lib/auth`; deleted obsolete Day-1 seed smoke test `tests/db/schema.test.ts`; and replaced same-session self-review with mandatory fresh-context `general` subagent reviews in `AGENTS.md`.

### Fixed

- **Strict 4-Digit Year Parsing (`src/lib/formatters.ts`):** Updated `parseEuropeanDateTime` to require explicit `DD/MM/YYYY` (or `YYYY-MM-DD`) and `HH:MM` segments so abbreviated 2-digit years (e.g. `20/11/26`) are rejected cleanly instead of being parsed as year `0026` AD.
- **Reserve-List Guest Removal Lockdown (`src/components/TeamLineup.tsx`):** Applied the `!isLocked` guard to reserve-list guest removal buttons alongside active-lineup guest rows so non-admin inviters cannot remove reserve guests after `startsAt`.

---

## [v2.6.2] - 2026-11-22

### Added

- **Knip Whole-Project Dead Code & Unused Export Gate (`knip.json`, `package.json`, `tests/unit/knipConfig.test.ts`):** Integrated Knip v6 (`npm run knip` and `npm run knip:prod`) with Next.js, Vitest, Prisma, ESLint, PostCSS, Prettier, Tailwind, husky, and lint-staged plugins, and promoted both checks into `npm run check:all` as blocking CI/local quality gates.
- **Test-Only Lineup Helper Isolation (`tests/helpers/rsvpLineup.ts`):** Relocated `getRsvpLineup` and `RsvpWithDetails` out of `src/services/rsvpService.ts` into `tests/helpers/rsvpLineup.ts` and updated all 6 consuming test suites.

### Changed & Removed

- **Orphaned Server Action & Legacy Fixture Removal (`src/actions/registrationActions.ts`, `src/components/QuizCard.tsx`):** Deleted the unauthenticated dead Server Action `resetRegisteredAction`, inlined `QuizCardQuiz` into `QuizCard.tsx`, and removed legacy `src/lib/mockData.ts`.
- **Canonical Registration Service Naming (`src/services/registrationService.ts`, `src/actions/registrationActions.ts`, `src/actions/adminActions.ts`):** Standardized on `registerTeam` and `unregisterTeam`, removing `setTeamRegistered`, `adminResetRegistration`, and duplicate export aliases.
- **Internal Type & Planned Helper Annotations:** Un-exported single-file interfaces (`LoginMember`, `DeclinedMember`, `UpdateEventResult`, `CalendarEventMappingRecord`), removed redundant `RsvpWithMember`, and tagged preserved `#1`/`#5` helpers (`updateQuizDetails`, `UpdateQuizDetailsInput`, `formatEuropeanDate`, `formatEuropeanTime`) with `/** @internal */`.
- **Dependency Hygiene (`package.json`):** Removed unused `clsx`, `tailwind-merge`, `eslint-config-next`, `@secretlint/quick-start`, and stale `"main": "index.js"`, and declared `@next/eslint-plugin-next@^16.4.6` explicitly in `devDependencies`.

---

## [v2.6.1] - 2026-11-21

### Added

- **Dynamic Browser Tab & Web App Title (`src/app/layout.tsx`, `src/services/quizService.ts`):** Dynamically formatted the document title and `appleWebApp.title` metadata as `Be-Quiz - <teamname>` when a team name is configured in `TeamSetting`, falling back to `Be-Quiz` when unconfigured or empty (resolving in-app bug report `cmw6kdgcw0001l2086ji24qle`).
- **Configured Team Name Resolver (`src/services/quizService.ts`):** Added `getConfiguredTeamName()` returning the raw configured team name string or `null` if unspecified or whitespace, keeping `getDefaultTeamName()` delegating to it with fallback to `"KwisVrienden"` for the main dashboard header.

---

## [v2.6.0] - 2026-11-21

### Added

- **Admin Direct Member Lineup Enrollment (`src/components/EnrollMemberDialog.tsx`, `src/components/QuizDetailClient.tsx`, `src/app/quizzes/[id]/page.tsx`):** Added an admin-only `+ Teamlid toevoegen` button beside `+ Gast toevoegen` on quiz detail pages, opening a 1-tap selection dialog listing registered teammates who have not yet responded for the quiz.
- **Unresponded Member Query (`src/services/memberService.ts`):** Added `getAllMembers()` returning alphabetically sorted `{ id, name }` member summaries, fetched server-side exclusively for authenticated `ADMIN` sessions.
- **Pure Unresponded Derivation (`src/lib/rsvpReducer.ts`):** Added `deriveUnrespondedMembers()` to compute eligible unresponded teammates directly from the single authoritative `rsvpReducer` state while safely ignoring external guest entries (`memberId: null`).

### Changed & Hardened

- **Session Audit Authority & Cache Revalidation (`src/actions/adminActions.ts`):** Hardened `adminOverrideAttendAction` to source `overriddenById` strictly from the verified session (`currentMember.id`) rather than client parameters, and to revalidate both `/quizzes` and `/quizzes/[id]`.
- **Concurrent Queue Preservation (`src/services/rsvpService.ts`, `src/lib/rsvpReducer.ts`):** Guarded `adminOverrideAttend` (both inside PostgreSQL `SELECT ... FOR UPDATE` transactions and in `rsvpReducer`) so enrolling a member who is already `ATTENDING` preserves their existing `queuedSince` timestamp instead of bumping them to the back of the queue.
- **Error-Safe Admin Override Handler (`src/components/QuizDetailClient.tsx`):** Updated `handleAdminOverrideAttend` to await `{ success: true }` from `adminOverrideAttendAction` before updating client state, surfacing server errors via `AlertDialog`.

---

## [v2.5.0] - 2026-11-12

### Added

- **Guest Players Support (`src/services/rsvpService.ts`, `src/actions/guestActions.ts`, `src/components/AddGuestDialog.tsx`, `src/components/TeamLineup.tsx`):** Allowed authenticated team members and administrators to add external guests by name to a quiz lineup, participating under standard FIFO queueing alongside registered teammates without requiring credentials or PIN accounts.
- **Guest Attribution & Lineup Badging:** Clearly badged external guests with their name and inviter (`Sarah (Gast van Alice)`), rendering distinct status badges in both active slots and reserve queues.
- **Guest Management & Deletion Controls:** Enabled the member who invited a guest (and Admins) to remove the guest directly from the lineup via a "Verwijderen" action, with hard deletion semantics that immediately promote the next waitlisted player.
- **Dedicated `AddGuestDialog` Modal (`src/components/AddGuestDialog.tsx`):** Added a clean, thumb-friendly modal dialog on the quiz details page for fast guest entry with name validation.
- **Quiz Lockdown Integration:** Enforced historical immutability on guest creation and removal once a quiz start time has passed, preserving historical records for regular members while allowing admin override.

### Architectural Changes & Invariants

- **Unified Single Source of Truth (`Rsvp` Model & `rsvpReducer`):** Kept all lineup spots within the single `Rsvp` table and client state array rather than creating parallel tables or detached guest arrays.
- **Downstream Subscriber Null-Safety (`src/features/calendar/shared/subscriber.ts`, `formatter.ts`):** Guarded background Google Calendar sync handlers against null member references when external guests participate in lineups.
- **Post-Quiz Rating Quorum Isolation (`src/services/ratingService.ts`):** Filtered non-voting external guests out of `totalEligible` calculation to guarantee accurate rating participation ratios.

---

## [v2.4.0] - 2026-11-11

### Added

- **Admin Role Management (`src/services/memberService.ts`, `src/actions/adminActions.ts`, `src/components/MemberRosterClient.tsx`):** Implemented role promotion and demotion directly in `/admin/members`, allowing administrators to elevate members to `ADMIN` or demote admins back to `USER`.
- **Partitioned Team Overview:** Redesigned `/admin/members` into two distinct sections (**Beheerders** and **Leden**) with dedicated headers, member counts, and contextual transfer buttons (`↑ Maak Beheerder` and `↓ Naar Leden`).
- **Confirmation Safety Modal:** Guarded role promotions and demotions behind the existing `ConfirmDialog` modal to prevent accidental privilege modifications on touchscreens.
- **Modal-Driven PIN Reset Confirmation:** Replaced legacy browser `window.confirm()` popups with `ConfirmDialog` for resetting teammate PINs.
- **Dedicated `AlertDialog` Component (`src/components/AlertDialog.tsx`):** Added a reusable notification/warning dialog replacing raw browser `window.alert()` calls with styled, accessible modal dialogs supporting `warning`, `error`, `info`, and `success` variants.
- **Complete Elimination of Native Browser Popups:** Replaced all legacy `window.confirm()` and `window.alert()` calls across `AdminFeedbackClient` and `MemberRosterClient` with accessible in-app `ConfirmDialog` and `AlertDialog` components.
- **Graceful Unauthorized Session Recovery:** When a demoted member attempts an admin operation in an already-open browser tab, the application displays a friendly warning dialog (_"Toegang Gewijzigd"_) explaining that their administrative rights were updated, with a 1-tap navigation button back to `/quizzes` where the "Beheer" link is removed.

### Architectural Changes & Safety Guardrails

- **Domain Service Isolation & Transactional Integrity (`src/services/memberService.ts`):** Encapsulated role change logic inside `prisma.$transaction`, strictly enforcing:
  - **Self-Demotion Guard:** Prevents an admin from accidentally revoking their own administrator rights.
  - **Sole Admin Guard:** Prevents demoting the team's last remaining administrator, eliminating accidental lockout.
  - **Idempotency:** Early return when the target member is already in the requested role.
- **Single Source of Truth State Derivation:** Maintained a single unified `members` state array in `MemberRosterClient`, deriving `admins` and `regularMembers` via pure `.filter()` projections without parallel arrays.

---

## [v2.3.0] - 2026-11-10

### Added

- **Lightweight Quiz Rating & Display (`src/services/ratingService.ts`, `src/components/QuizRatingWidget.tsx`, `src/actions/ratingActions.ts`):** Implemented a 1-to-5 star post-event evaluation system for concluded quizzes with strict individual vote privacy, server-side dynamic lineup filtering, optimistic client rating, accessible ARIA radio controls, and compact amber rating badges on dashboard cards.
- **`QuizRating` Database Model (`prisma/schema.prisma`, `docs/database/schema.md`):** Added dedicated `QuizRating` table with foreign key cascade deletion and unique `(quizId, memberId)` constraint.

---

## [v2.2.0] - 2026-11-07

### Added

- **Opportunistic Storage Garbage Collection (`src/lib/storagePruner.ts`, `src/lib/storagePrunerSubscriber.ts`):** Implemented an automated in-process garbage collector that prunes unreferenced quiz flyers and feedback screenshots across both local volume storage (`public/uploads`) and Vercel Blob (`@vercel/blob`).
- **Safe 24-Hour Retention Window (TTL):** Guaranteed that unreferenced files younger than 24 hours are never pruned, preventing disruption to in-flight quiz creation and feedback submission forms.
- **`asset.uploaded` Domain Event (`src/lib/events/types.ts`):** Added a decoupled domain event emitted by `saveUploadedFlyer` and `saveUploadedFeedbackImage` upon file save.
- **Architecture Decision Record (`docs/adr/0007-opportunistic-storage-garbage-collection.md`):** Formally documented the decision to adopt opportunistic background garbage collection over HTTP GET cron routes to preserve strict REST semantics and eliminate external cron complexity.
- **Standalone Maintenance CLI (`scripts/prune-uploads.ts`):** Refactored the CLI script with `--dry-run` and `--force` options for one-off storage audits and developer cleanups.

### Architectural Changes

- **Serverless Event-Driven Background Coordination (`src/instrumentation.ts`):** Hooked `registerStoragePrunerSubscriber` into Next.js `register()` on startup in the Node.js runtime. Pruning runs out-of-band via Next.js `after()` coordination on the domain event bus, ensuring zero perceptible latency for users uploading flyers or screenshots.
- **Process-Wide Cooldown Throttling:** Anchored `__beQuizLastPruneTimestamp` and `__storagePrunerSubscriberRegistered__` to `globalThis` to prevent duplicate concurrent scans across Next.js Webpack chunks and hot-module reloadings.

---

## [v2.1.2] - 2026-11-07

### Added

- **App Header Dynamic Team Name Branding (`src/components/QuizzesDashboard.tsx`, `src/services/quizService.ts`):** Enabled the main dashboard header to dynamically display the team name configured in `TeamSetting` via `getDefaultTeamName()` while falling back to `"KwisVrienden"` if unspecified.
- **External Integrations Specification (`docs/integrations.md`):** Added a comprehensive documentation guide and architectural diagram detailing all active zero-setup protocols (WhatsApp, email, iCal), credential-backed cloud integrations (AI vision, Vercel Blob, Google Calendar sync), and roadmap items.

### Changed

- **Next.js 16 Proxy Convention (`src/proxy.ts`):** Migrated deprecated `src/middleware.ts` to `src/proxy.ts` and renamed exported entrypoint to `export function proxy()`.
- **Gitignore `next-env.d.ts` (`.gitignore`):** Gitignored `next-env.d.ts` and untracked it from Git per Next.js 16 recommendations, preventing dirty working tree conflicts between `next dev` and `next build`.
- **Neutral Seed Team Name (`prisma/seed.ts`, `prisma/schema.prisma`):** Updated default singleton team name and database seed from `"Ben in Black"` to `"Onze Quizploeg"`.

---

## [v2.1.1] - 2026-11-06

### Fixed

- **GitHub Actions CI PostgreSQL Service Container (`.github/workflows/ci.yml`):** Added a `postgres:16-alpine` service container with container healthchecks (`pg_isready -U quiz -d be_quiz`), `DATABASE_URL` environment configuration, and automated `npx prisma db push` schema initialization so full verification and integration test suites run deterministically in CI.

### Added

- **Architecture Decision Record (`docs/adr/0005-ci-postgresql-service-container.md`):** Documented deciders, drivers, and considered options (Testcontainers vs. Prisma Mocking vs. GitHub Actions native service containers).

---

## [v2.1.0] - 2026-11-04

### Added

- **Repository Linter & Flat Configuration (`eslint.config.mjs`):** Configured ESLint 9 Flat Config with official Next.js Core Web Vitals (`@next/eslint-plugin-next`), React Server Components rules, and TypeScript-ESLint integration.
- **Prettier & Tailwind CSS v4 Class Sorting (`.prettierrc.json`):** Configured Prettier with `prettier-plugin-tailwindcss` to enforce consistent code formatting and deterministic Tailwind class ordering across all components.
- **Local Pre-Commit Secret Scanning (`.secretlintrc.json`, `.secretlintignore`):** Integrated `secretlint` to detect accidental leaks of API keys, private keys, JWT tokens, and database credentials before commits are made.
- **Dependency CVE Auditing & Allowlist (`audit-ci.json`):** Integrated `audit-ci` with temporary allowlists for existing upstream transitive vendor advisories (`deepmerge-ts` in `@prisma/config` and `zod` in `@vercel/blob`) ensuring clean exit codes while catching new high/critical vulnerabilities.
- **Git Hook Automation (`.husky/`, `.lintstagedrc.json`):** Configured Husky and `lint-staged` to execute sub-second format, lint, and secret checks strictly on staged files upon `git commit`.
- **Turnkey CI Workflows (`.github/`):** Added `.github/dependabot.yml` for automated dependency security tracking, `.github/workflows/ci.yml` for full verification builds, and `.github/workflows/security.yml` for GitHub CodeQL SAST and Gitleaks scanning.
- **Architecture Decision Record (`docs/adr/0004-code-quality-and-security-tooling.md`):** Documented deciders, drivers, considered options (ESLint vs. Biome, Secretlint vs. Docker/native scanners), and architectural invariants.

### Changed

- **Unified Developer Scripts (`package.json`):** Added `lint`, `lint:fix`, `format:check`, `format:write`, `audit:check`, `scan:secrets`, and `check:all` scripts.
- **Architecture Overview (`docs/architecture/overview.md`):** Updated Section 3 (Technology Stack) and added Section 6 (Developer Tooling & Security Standards).

---

## [v2.0.1] - 2026-11-04

### Fixed

- **Cross-Chunk Event Bus Singleton & Subscriber Idempotency (`src/lib/events/index.ts`, `src/features/calendar/shared/subscriber.ts`):** Anchored `domainEvents` to `globalThis.__domainEvents__` to prevent module closure divergence across Next.js Webpack chunks in serverless Lambda environments. Added container-level idempotency to `registerSharedCalendarSubscriber` on `globalThis.__calendarSubscriberRegistered__` to prevent duplicate listeners during warm container reuse.

### Added

- **Architectural Invariant 9 (`docs/architecture/overview.md`, `AGENTS.md`):** Formally codified "Cross-Chunk In-Process Singleton Persistence" prohibiting file-level module singletons for server runtime infrastructure.
- **Regression Test Suite (`tests/unit/events/bus-singleton.test.ts`):** Added automated Vitest tests verifying cross-chunk singleton sharing and subscriber idempotency.

---

## [v2.0.0] - 2026-11-01

### Added

- **Shared Team Google Calendar Integration (`src/features/calendar/shared/`):** Automated server-side synchronization of officially registered pub quizzes to the team's shared Google Calendar via Google Calendar API v3 and Google Cloud Service Account credentials.
- **In-Process Domain Event Bus (`src/lib/events/`):** Strongly-typed, decoupled event bus emitting fine-grained domain events (`team.registered`, `team.registration_cancelled`, `quiz.details_updated`, `team.roster_changed`, `team.payment_changed`, `quiz.cancelled`) from core domain services without blocking user HTTP requests.
- **Serverless Background Execution Support (`src/lib/events/bus.ts`):** Dynamically coordinates background subscriber promises with Next.js `after()` (`next/server`) inside server request contexts so Vercel/serverless runtimes do not terminate before Google Calendar API network calls complete.
- **Self-Healing Calendar Sync:** Handled HTTP 404/410 responses gracefully; external manual deletions in Google Calendar automatically self-heal upon re-registration or clean up stale mapping entries on subsequent updates.
- **Zero-Dependency Google OAuth2 Client (`googleCalendarClient.ts`):** Lightweight client using native Node.js `crypto` RSA-SHA256 JWT assertions (zero heavy SDK dependencies), in-memory access token caching, and automatic multiline PEM private key newline normalization.
- **Isolated Database Model (`prisma/schema.prisma`):** Added `CalendarEventMapping` database model maintaining complete schema independence for the core domain models (`Quiz`, `Team`).
- **Capability Gating & Startup Hook:** Integrated under `ENABLE_SHARED_GOOGLE_CALENDAR=true` capability flag and Next.js server initialization in `src/instrumentation.ts`.

---

## [v1.1.0] - 2026-10-31

### Architectural Changes & Decoupling

- **Decoupled Integrations from Core Domain:** Refactored core business logic to operate with zero third-party API dependencies (Google Gemini, OpenAI, Vercel Blob, iCal, WhatsApp, Mailto).
- **Capability Registry (`src/features/capabilities/`):** Added centralized runtime detection and opt-in flags (`ENABLE_AI_VISION`, `ENABLE_ICAL_EXPORT`, `ENABLE_WHATSAPP_SHARE`, `ENABLE_EMAIL_REGISTRATION`).
- **Adaptive UI:** UI adapts dynamically to active capabilities with no empty gaps or disabled placeholders.
- **Contract Testing:** Added automated Vitest contract tests validating HTTP endpoints against the OpenAPI 3.1 specification (`docs/api/openapi.yaml`).
- **Architecture Documentation:** Documented architectural invariants and boundaries in `docs/architecture/overview.md` and [ADR 0002](docs/adr/0002-decouple-core-from-auxiliary-integrations.md).

### Features & Polish

- **Unified RSVP State Synchronization:** Refactored `QuizDetailClient.tsx` to use a pure state reducer (`src/lib/rsvpReducer.ts`) as a single source of truth, eliminating desynchronization between lineup cards and RSVP buttons.
- **Declined Players Visibility:** Added an _"Afgemeld"_ section chip display in `TeamLineup.tsx` allowing teammates to see who declined, plus a 1-tap `+ Aanmelden` admin override action.
- **Standalone Flyer Upload:** Allowed flyer image uploads (`POST /api/quizzes/upload-flyer`) independent of AI OCR, displaying full flyer artwork on quiz details.

---

## [v1.0.1] - 2026-10-25

### Added

- **In-App Feedback Tool:** Floating modal tool with automatic HTML5 viewport canvas screenshot capture.
- **Admin Feedback Dashboard:** Desktop back-office dashboard (`/admin/feedback`) to review user suggestions and visual bug reports.
- **Decoupled Registration Confirmation:** Standalone confirmation toggle separating mail composition from registration state.

---

## [v1.0.0] - 2026-10-24

### Foundational MVP Release

- **Mobile-first PWA:** Responsive quiz coordination interface designed for mobile phone screens.
- **Flyer Upload & OCR:** AI Vision-based flyer scanning for auto-extracting date, title, venue, and entry fees.
- **Transactional RSVP Queue:** First-come, first-served lineup management with automatic waitlist promotion.
- **Decoupled Schema:** Independent `Quiz` and `Team` models enabling multiple teams per event.
- **Passwordless PIN Auth:** Session token-based authentication via invite links and 4-digit PINs.
- **Email Registration:** Mailto template generation for team registrations.
