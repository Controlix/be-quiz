# Tightened Quality Gates, Vitest Coverage & SonarQube Cloud Integration (#E.8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: Never run `git commit` without explicit user consent.

**Goal:** Tighten local/CI quality and security gates (`recommendedTypeChecked`, `eslint-plugin-sonarjs`, `@vitest/coverage-v8`), wire Vitest `lcov.info` into SonarQube Cloud CI scanning, fix all 33 open Sonar issues and top `src/` duplications, and document SonarQube Cloud in `docs/infrastructure/`, `docs/adr/`, and release docs.

**Architecture:** Combines fast Node-native local checks (`tseslint.configs.recommendedTypeChecked` on `src/` + `scripts/` with `no-unsafe-*` relaxed in `tests/`, `eslint-plugin-sonarjs`, and `@vitest/coverage-v8` excluding App Router SSR entrypoints) with CI-based `SonarSource/sonarqube-scan-action` ingesting `coverage/lcov.info` via `sonar-project.properties`. All 33 existing Sonar baseline issues and production duplication hotspots (`rsvpActions.ts`, `upload-flyer`/`extract` API routes) are fixed at root cause so both `npm run check:all` and SonarCloud start at **A / A / A**.

**Tech Stack:** TypeScript (`~6.0.3`), ESLint (`^10.16.0`), `typescript-eslint` (`^8.74.0`), `eslint-plugin-sonarjs` (`^4.2.3`), Vitest (`^5.1.2`), `@vitest/coverage-v8` (`^5.1.2`), Next.js (`^16.5.0`), Prisma (`^6.19.3`), GitHub Actions, SonarQube Cloud (`SonarSource/sonarqube-scan-action@v8.5.1`).

**Spec:** [docs/superpowers/specs/2026-12-12-sonar-gates-and-coverage-design.md](../specs/2026-12-12-sonar-gates-and-coverage-design.md)

## Global Constraints

- Vitest MUST remain `environment: "node"` without `jsdom` or `@testing-library/react`; UI markup tests use `renderToStaticMarkup` (`ADR 0003`, `ADR 0011`).
- Keep `audit-ci.json` `allowlist: []` strictly empty and avoid ESLint 10 peer dependency conflicts (`eslint-plugin-sonarjs` is used instead of standalone `eslint-plugin-jsx-a11y`).
- Core domain independence (`ADR 0002`): `src/app/api/quizzes/upload-flyer/route.ts` must NOT import from `@/features/vision`.
- Error-safe optimistic/async UI invariants: every `finally` block resets in-flight submission state; `revalidatePath` stays inside an inner `try/catch`.
- Never run `git commit` without explicit user consent.

## Review Focus

1. **Dependabot / fork PRs without `SONAR_TOKEN`:** `.github/workflows/ci.yml` must bind `SONAR_TOKEN` at the `validate` job `env:` level and skip the Sonar scan cleanly (`if: ${{ env.SONAR_TOKEN != '' }}`) instead of failing untrusted PRs — verified in Task 5.
2. **Offline `Dockerfile` `migrator` stage under `--ignore-scripts`:** Because `migrator` copies `node_modules` from `deps` (not `builder`), `deps` must explicitly run `node node_modules/@prisma/engines/scripts/postinstall.js` after `npm ci --ignore-scripts` — verified via `./scripts/docker-smoke.sh` in Task 5.
3. **Vision capability check ordering in `POST /api/quizzes/extract`:** `!getCapabilities().vision` (`501`) must execute before `consumeRateLimit("flyer_member", ...)` (`429`) so disabled-vision deployments never burn rate-limit tokens — verified in `tests/api/extract.test.ts` (Task 2).
4. **Adversarial long-input ReDoS resistance:** Email validation (`src/lib/quizValidation.ts`) and markdown fence stripping (`src/services/visionService.ts`) must run in linear time on pathological strings without throwing or stalling — verified in `tests/ui/formValidation.test.ts` and `tests/services/visionService.test.ts` (Task 2).
5. **Untouched `scripts/release-stats.ts` `execFileSync` test mocks & `knipConfig.test.ts`:** Converting `scripts/release-stats.ts` from `execSync` to `execFileSync("git", ...)` requires matching `execFileSync` mocks in `tests/unit/releaseStats.test.ts`, and any `knip.json` adjustment must keep `tests/unit/knipConfig.test.ts` passing — verified in Task 1 & Task 2.

---

### Task 1: Vitest V8 Coverage Wiring & Baseline Threshold Calibration

**Files:**

- Modify: `package.json`, `vitest.config.ts`, `.gitignore`, `.prettierignore`, `.dockerignore`
- Possibly modify (only if Knip flags unused devDependencies): `knip.json`, `tests/unit/knipConfig.test.ts`

**Interfaces:**

- Produces: `npm run test:coverage` script (`vitest run --coverage`), `coverage/lcov.info` artifact, and `vitest.config.ts` `test.coverage` thresholds for `lines`, `statements`, `functions`, `branches`.

- [x] **Step 1: Install `@vitest/coverage-v8@^5.1.2` as a devDependency**

  Run: `npm install -D @vitest/coverage-v8@^5.1.2`
  Expected: `package.json` and `package-lock.json` updated with zero peer-dependency errors; `npm run audit:check` still passes with `allowlist: []`.

- [x] **Step 2: Configure `test.coverage` in `vitest.config.ts` (without thresholds yet)**

  Add `coverage` under `test` in `vitest.config.ts`:
  - `provider: "v8"`
  - `reporter: ["text-summary", "lcov"]`
  - `reportsDirectory: "./coverage"`
  - `include: ["src/**/*.{ts,tsx}"]`
  - `exclude: ["src/**/*.d.ts", "src/app/**/{page,layout,loading,error,not-found}.tsx", "src/instrumentation.ts"]`

- [x] **Step 3: Measure the empirical `main` coverage baseline**

  Run: `npx vitest run --coverage`
  Expected: All existing tests pass; terminal summary prints empirical percentages for `Statements`, `Branches`, `Functions`, `Lines`, and `coverage/lcov.info` is created.

- [x] **Step 4: Set `thresholds` in `vitest.config.ts` and update `package.json` + ignore files**

  - Add `thresholds` to `vitest.config.ts` (`lines`, `statements`, `functions`, `branches`) set to `Math.floor(measured - 2)` for each metric.
  - Update `package.json`: add `"test:coverage": "vitest run --coverage"` and replace `npm run test` with `npm run test:coverage` inside `"check:all"`.
  - Add `coverage/` to `.gitignore`, `.prettierignore`, and `.dockerignore`.

- [x] **Step 5: Verify coverage thresholds, `audit:check`, and `knip`**

  Run: `npm run test:coverage && npm run audit:check && npm run knip && npm run knip:prod`
  Expected: All commands exit `0`; `test -f coverage/lcov.info` succeeds. (If `knip` flags `@vitest/coverage-v8`, add it to `knip.json#ignoreDependencies` and update `tests/unit/knipConfig.test.ts` line 17 to match, then re-run `npm test tests/unit/knipConfig.test.ts`.)

---

### Task 2: Fix ReDoS, Unhandled Promises, Config/Script Hygiene & Production Duplications

**Files:**

- Create: `src/lib/devOrigins.ts`, `src/lib/flyerUploadRequest.ts`, `tests/unit/devOrigins.test.ts`, `tests/api/extract.test.ts`
- Modify: `src/lib/quizValidation.ts:30-35`, `src/services/visionService.ts:32-40`, `src/lib/rateLimit.ts:212-222`, `src/lib/events/bus.ts:58-68`, `next.config.ts:1-8`, `.env.example`, `scripts/release-stats.ts:1-85`, `scripts/stop-dev.sh`, `src/actions/rsvpActions.ts`, `src/app/api/quizzes/upload-flyer/route.ts`, `src/app/api/quizzes/extract/route.ts`
- Test: `tests/ui/formValidation.test.ts`, `tests/services/visionService.test.ts`, `tests/unit/rateLimit.test.ts`, `tests/lib/events-serverless.test.ts`, `tests/unit/releaseStats.test.ts`, `tests/unit/devOrigins.test.ts`, `tests/actions/rsvpRatingSync.test.ts`, `tests/api/upload-flyer.test.ts`, `tests/api/extract.test.ts`, `tests/features/core-isolation.test.ts`

**Interfaces:**

- Produces:
  - `parseAllowedDevOrigins(envValue?: string): string[]` in `src/lib/devOrigins.ts`
  - `parseAndValidateFlyerUpload(req: NextRequest, memberId: string): Promise<{ ok: true; buffer: Buffer; mimeType: "image/jpeg" | "image/png" | "image/webp" } | { ok: false; response: NextResponse }>` in `src/lib/flyerUploadRequest.ts`
  - Internal `updateRsvpAction(teamId: string, status: "ATTENDING" | "DECLINED", quizId?: string)` in `src/actions/rsvpActions.ts`

- [x] **Step 1: Write failing tests for ReDoS inputs, `parseAllowedDevOrigins`, `extract/route.ts`, `upload-flyer` isolation, and `rateLimit`/`bus` promise rejections**

  - In `tests/ui/formValidation.test.ts`: add `it("rejects adversarial long invalid emails in linear time without backtracking")` testing `"a@" + "b.".repeat(10000) + " "` (which triggers $O(N^2)$ backtracking on the old regex) completes in `< 50ms` and returns `isValid: false`.
  - In `tests/services/visionService.test.ts`: add `it("rejects unclosed fenced JSON blocks with long trailing whitespace in linear time")` testing `"```json\n{\"title\":\"Q\"}" + " ".repeat(25000)` (unclosed block triggering $O(N^2)$ backtracking on `\s*```$`) completes in `< 50ms` and returns `isValid: false`.
  - Create `tests/unit/devOrigins.test.ts`: test `parseAllowedDevOrigins(undefined)`, `parseAllowedDevOrigins("192.168.0.248")`, and `parseAllowedDevOrigins(" 10.0.0.5 , localhost , 10.0.0.5 ")` always include `["tinyx.local", "*.local", "localhost"]` plus trimmed unique custom origins.
  - Create `tests/api/extract.test.ts`: test `401` when unauthenticated, `501` when `!getCapabilities().vision` **asserting `consumeRateLimit` is NOT called**, `429` with `Retry-After` when rate-limited, `400` on missing/invalid file, and `200` returning `{ flyerImageUrl, ...extraction }`.
  - In `tests/api/upload-flyer.test.ts`: add `vi.mock("@/features/vision", () => { throw new Error("upload-flyer must not load @/features/vision"); });` (or isolated dynamic import check) so `ADR 0002` decoupling is verified at runtime.
  - In `tests/unit/rateLimit.test.ts` & `tests/lib/events-serverless.test.ts`: add tests asserting a rejecting `next/server` `after()` import does not cause an unhandled rejection in `scheduleOpportunisticPrune` / `DomainEventBus.emit`.

- [x] **Step 2: Run targeted tests to verify new tests fail before implementation**

  Run: `npx vitest run tests/unit/devOrigins.test.ts tests/api/extract.test.ts tests/api/upload-flyer.test.ts`
  Expected: FAIL (`Cannot find module '@/lib/devOrigins'`, missing `extract` behavior, and `upload-flyer` currently loading `@/features/vision`).

- [x] **Step 3: Implement `quizValidation.ts`, `visionService.ts`, `rateLimit.ts`, `bus.ts`, `devOrigins.ts`, `next.config.ts`, and `.env.example` fixes**

  - `src/lib/quizValidation.ts`: Replace `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` with a linear-time structural check (reject whitespace, require single `@` with non-empty local part, non-empty domain containing `.` not at start/end).
  - `src/services/visionService.ts`: Replace the two regex `.replace(...)` calls with `startsWith("```json")` / `startsWith("```")` + `endsWith("```")` slicing and `.trim()` (case-insensitive check for `json` prefix).
  - `src/lib/rateLimit.ts:213` and `src/lib/events/bus.ts:59`: Chain `.catch(() => {})` on `getNextServerAfter().then(...)`.
  - `src/lib/devOrigins.ts`: Implement `parseAllowedDevOrigins(envValue?: string): string[]`. Update `next.config.ts` to call `parseAllowedDevOrigins(process.env.DEV_ALLOWED_ORIGINS)` (removing hardcoded `"192.168.0.248"`), and document `# DEV_ALLOWED_ORIGINS=""` in `.env.example`.

- [x] **Step 4: Refactor `scripts/release-stats.ts` (+ `releaseStats.test.ts`), `scripts/stop-dev.sh`, `src/actions/rsvpActions.ts`, and `upload-flyer`/`extract` routes**

  - `scripts/release-stats.ts`: Replace every `execSync` call (lines 28, 35, 37, 38, 44, 61, 74) with `execFileSync("git", [...], { encoding: "utf-8", env: { ...process.env, PATH: "/usr/local/bin:/usr/bin:/bin" } })` (preserving `maxBuffer` on `git show`). Update `tests/unit/releaseStats.test.ts` lines 4-46 to mock `execFileSync(file, args, options)` instead of `execSync(cmd)`, and assert `file === "git"` and `options.env.PATH === "/usr/local/bin:/usr/bin:/bin"`.
  - `scripts/stop-dev.sh`: Replace `[ ... ]` with `[[ ... ]]` on lines `10, 15, 23, 30, 47, 54`.
  - `src/actions/rsvpActions.ts`: Extract `updateRsvpAction(teamId: string, status: "ATTENDING" | "DECLINED", quizId?: string)` shared by `joinQuizRsvpAction` and `declineQuizRsvpAction` (keeping the inner `revalidatePath` `try/catch`).
  - `src/lib/flyerUploadRequest.ts`: Extract shared `flyer_member` rate-limit cooldown formatting, `consumeRateLimit`, multipart `file` extraction, 4 MB limit, and `detectImageMimeType` checks. Update `src/app/api/quizzes/upload-flyer/route.ts` to import `saveUploadedFlyer` from `@/lib/storage` (zero `@/features/vision` imports) and use `parseAndValidateFlyerUpload`; update `src/app/api/quizzes/extract/route.ts` to check `auth` -> `!getCapabilities().vision` (`501`) -> `parseAndValidateFlyerUpload` -> `saveUploadedFlyer` + `extractQuizDetailsFromImage`.

- [x] **Step 5: Run all Task 2 tests and script checks**

  Run: `npx vitest run tests/ui/formValidation.test.ts tests/services/visionService.test.ts tests/unit/rateLimit.test.ts tests/lib/events-serverless.test.ts tests/unit/releaseStats.test.ts tests/unit/devOrigins.test.ts tests/actions/rsvpRatingSync.test.ts tests/api/upload-flyer.test.ts tests/api/extract.test.ts tests/features/core-isolation.test.ts && npm run stats:releases -- --json > /dev/null && bash -n scripts/stop-dev.sh`
  Expected: All tests pass, `stats:releases` exits `0` with valid JSON, `bash -n scripts/stop-dev.sh` exits `0`.

---

### Task 3: Fix UI Accessibility, Promise Handling & `Number.isNaN` Across Components

**Files:**

- Modify: `src/components/SetPinClient.tsx`, `src/components/LoginPinClient.tsx`, `src/components/AddGuestDialog.tsx`, `src/components/EditQuizClient.tsx`, `src/components/QuizEntryForm.tsx`, `src/components/FeedbackWidget.tsx`, `src/components/AdminFeedbackClient.tsx`, `src/components/FlyerUploader.tsx`, `src/components/TeamLineup.tsx`
- Test: `tests/components/AddGuestDialog.test.tsx`, `tests/components/QuizEntryFormAdaptive.test.tsx`, `tests/ui/adminFeedbackView.test.tsx`, `tests/components/TeamLineupGuests.test.tsx`, `tests/components/TeamLineupDeclined.test.tsx`, and create `tests/components/AuthPinAccessibility.test.tsx` (for `SetPinClient`, `LoginPinClient`, `EditQuizClient`, `FeedbackWidget`, `FlyerUploader` `renderToStaticMarkup` checks)

**Interfaces:**

- Preserves all exported component prop interfaces (`SetPinClientProps`, `LoginPinClientProps`, `AddGuestDialogProps`, etc.) and `renderToStaticMarkup` UI contracts.

- [x] **Step 1: Write `renderToStaticMarkup` regression tests for label associations, semantic group headings, native buttons, and no `autoFocus`**

  - Create `tests/components/AuthPinAccessibility.test.tsx` (mocking `next/navigation` `useRouter`/`usePathname` and wrapping capability-aware components in `<CapabilitiesProvider>` matching `tests/components/QuizEntryFormAdaptive.test.tsx`) asserting:
    - `SetPinClient` markup contains matching `for="..."` and `id="..."` on both PIN inputs and does NOT contain `autofocus` (case-insensitive).
    - `LoginPinClient` markup has no `autofocus` and uses semantic group heading (no unassociated `<label>` on the member button list).
    - `FeedbackWidget` / `EditQuizClient` / `QuizEntryForm` contain no unassociated `<label>` tags on `<Stepper />` or button-group wrappers.
    - `FlyerUploader` renders a native `<button type="button"` for the upload dropzone trigger.
  - Update `tests/components/AddGuestDialog.test.tsx` and `tests/ui/adminFeedbackView.test.tsx` to assert no `autofocus` in `AddGuestDialog` and native `<button type="button"` around screenshot thumbnails in `AdminFeedbackClient`.

- [x] **Step 2: Run the new/updated component tests to verify they fail before fixes**

  Run: `npx vitest run tests/components/AuthPinAccessibility.test.tsx tests/components/AddGuestDialog.test.tsx tests/ui/adminFeedbackView.test.tsx`
  Expected: FAIL on `autofocus`, missing `for=`/`id=`, and `<div>` dropzone/thumbnail assertions.

- [x] **Step 3: Apply accessibility, promise, and `Number.isNaN` fixes in all 9 components**

  - `SetPinClient.tsx`: Add `useId()` for `pinId` & `confirmPinId` (`htmlFor`/`id`), remove `autoFocus`.
  - `LoginPinClient.tsx`: Add `useId()` for `pinInputId` (`htmlFor`/`id`), replace `<label>` on line 83 with `<p id={memberSelectLabelId}>` + `role="group" aria-labelledby={memberSelectLabelId}` on the member list container, remove `autoFocus`.
  - `AddGuestDialog.tsx`: Remove `autoFocus` on line 76.
  - `EditQuizClient.tsx:71` & `QuizEntryForm.tsx:248`: Replace `<label>` above `<Stepper />` with `<p className="...">` (preserving exact visual classes).
  - `FeedbackWidget.tsx`: Add `useId()` (`messageId`) with `htmlFor`/`id` on description `<label>` + `<textarea>`, remove `autoFocus`, replace `<label>` on category buttons (line 227) and screenshot heading (line 289) with semantic `<p>`/`<span>` (and `role="group" aria-labelledby`).
  - `AdminFeedbackClient.tsx`: Convert thumbnail clickable `<div onClick=...>` (lines 290-293) into `<button type="button" onClick=... aria-label="Screenshot vergroten">`; refactor lightbox modal (lines 387-397) so backdrop dismissal uses a dedicated `<button type="button" aria-label="Sluiten">` or `role="dialog" aria-modal="true"` with `onKeyDown` (`Escape`) and native close button without a clickable non-native `<div>` stopping propagation.
  - `FlyerUploader.tsx`: Prefix `processFile(file)` on line 156 with `void`, and convert the clickable dropzone `<div onClick=...>` (lines 177-189) to a native `<button type="button" disabled={loading} ...>` wrapping the dropzone content.
  - `TeamLineup.tsx`: Wrap `onReorder?.(...)` on lines 110 & 139 with `void Promise.resolve(onReorder?.(...)).catch(() => {})` (or `console.error`), and replace `!isNaN(idx)` on line 127 with `!Number.isNaN(idx)`.

- [x] **Step 4: Run component and UI test suites**

  Run: `npx vitest run tests/components/ tests/ui/`
  Expected: All component and UI tests pass.

---

### Task 4: Tighten ESLint (`recommendedTypeChecked` + `eslint-plugin-sonarjs`) & Resolve `src/` `no-unsafe-*` Findings

**Files:**

- Modify: `package.json`, `eslint.config.mjs`, any `src/**` / `scripts/**` files flagged by `recommendedTypeChecked` (`no-unsafe-*`) or `eslint-plugin-sonarjs`
- Possibly modify (only if Knip flags `eslint-plugin-sonarjs`): `knip.json`, `tests/unit/knipConfig.test.ts`

**Interfaces:**

- Produces: Type-aware ESLint gate in `eslint.config.mjs` enforcing `recommendedTypeChecked` + `sonarjs.configs.recommended` across `src/**` and `scripts/**`, with `no-unsafe-*` & `unbound-method` relaxed strictly for `tests/**/*.{ts,tsx}`.

- [x] **Step 1: Install `eslint-plugin-sonarjs@^4.2.3`**

  Run: `npm install -D eslint-plugin-sonarjs@^4.2.3`
  Expected: Installs cleanly with zero ESLint 10 peer conflicts; `npm run audit:check` passes.

- [x] **Step 2: Configure `eslint.config.mjs`**

  Update `eslint.config.mjs`:
  - Replace `...tseslint.configs.recommended` with `...tseslint.configs.recommendedTypeChecked` and `sonarjs.configs.recommended`.
  - Add `languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } }`.
  - Add `{ files: ["**/*.{js,mjs}"], ...tseslint.configs.disableTypeChecked }` so config `.mjs` files lint cleanly.
  - Add a `files: ["tests/**/*.{ts,tsx}"]` override disabling only `@typescript-eslint/no-unsafe-assignment`, `@typescript-eslint/no-unsafe-member-access`, `@typescript-eslint/no-unsafe-call`, `@typescript-eslint/no-unsafe-argument`, `@typescript-eslint/no-unsafe-return`, and `@typescript-eslint/unbound-method`.

- [x] **Step 3: Run `npm run lint` to surface all `src/` & `scripts/` findings**

  Run: `npm run lint`
  Expected: Lists remaining `no-unsafe-*` (e.g., `catch (err: unknown)`), `sonarjs`, or promise issues in `src/` and `scripts/`.

- [x] **Step 4: Fix all surfaced `src/` & `scripts/` findings cleanly**

  Fix each finding at root cause (`catch (err: unknown)` + `err instanceof Error ? err.message : ...`, typed `res.json()` / `JSON.parse()` helpers, typed component props/event handlers, and any `sonarjs` code-smell or cognitive-complexity findings) while preserving all existing behavior and tests. Run `npm run format:write` if needed.

- [x] **Step 5: Verify full `npm run check:all` gate passes**

  Run: `npm run check:all`
  Expected: `typecheck`, `test:coverage` (including coverage thresholds), `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` ALL exit `0`. (If `knip` flags `eslint-plugin-sonarjs`, update `knip.json#ignoreDependencies` and `tests/unit/knipConfig.test.ts` and re-run `npm run check:all`.)

---

### Task 5: SonarCloud Config, CI/Security Workflows & Hardened `Dockerfile`

**Files:**

- Create: `sonar-project.properties`
- Modify: `.github/workflows/ci.yml`, `.github/workflows/security.yml`, `Dockerfile`

**Interfaces:**

- Produces: `sonar-project.properties` for `Controlix_be-quiz`, CI SonarQube scan step (`SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16`), SHA-pinned Gitleaks action, and hardened `Dockerfile` passing `./scripts/docker-smoke.sh`.

- [x] **Step 1: Create `sonar-project.properties`**

  Write `sonar-project.properties` with:
  - `sonar.organization=controlix`
  - `sonar.projectKey=Controlix_be-quiz`
  - `sonar.projectName=be-quiz`
  - `sonar.sources=src,scripts,Dockerfile,.github,next.config.ts`
  - `sonar.tests=tests`
  - `sonar.javascript.lcov.reportPaths=coverage/lcov.info`
  - `sonar.exclusions=coverage/**,.next/**,node_modules/**,public/uploads/**,prisma/migrations/**`
  - `sonar.coverage.exclusions=src/**/*.d.ts,src/app/**/page.tsx,src/app/**/layout.tsx,src/app/**/loading.tsx,src/app/**/error.tsx,src/app/**/not-found.tsx,src/instrumentation.ts,scripts/**,next.config.ts`
  - `sonar.cpd.exclusions=tests/**`
  - `sonar.qualitygate.wait=true`

- [x] **Step 2: Update `.github/workflows/ci.yml` and `.github/workflows/security.yml` and validate syntax/parity**

  - In `.github/workflows/ci.yml` (`validate` job):
    - Set `with: fetch-depth: 0` on `actions/checkout@v7`.
    - Add job-level `env: SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}` alongside `DATABASE_URL`.
    - Change `run: npm ci` to `run: npm ci --ignore-scripts` followed by `run: npx prisma generate` before `npx prisma migrate deploy`.
    - After `npm run check:all`, add step `SonarQube Cloud Scan` with `if: ${{ env.SONAR_TOKEN != '' }}` and `uses: SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16 # v8.5.1`.
  - In `.github/workflows/security.yml`:
    - Change `uses: gitleaks/gitleaks-action@v3` to `uses: gitleaks/gitleaks-action@e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e # v3`.
  - Verify workflow formatting and exclusion parity:
    Run: `npx prettier --check .github/workflows/ci.yml .github/workflows/security.yml && node -e "const fs = require('fs'); const p = fs.readFileSync('sonar-project.properties','utf8'); console.assert(p.includes('sonar.javascript.lcov.reportPaths=coverage/lcov.info')); console.assert(p.includes('sonar.coverage.exclusions='));"`
    Expected: Exits `0`.

- [x] **Step 3: Harden `Dockerfile` `deps` stage and verify with Docker Compose smoke test**

  - Update `Dockerfile:11` from `RUN HUSKY=0 npm ci` to `RUN HUSKY=0 npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js`.
  - Run: `./scripts/docker-smoke.sh`
  - Expected: Multi-stage build, `migrator`, `app` healthcheck, `GET /auth/login` (`200`), and `/uploads/smoke-check.png` (`200`) all pass with exit code `0`.

---

### Task 6: Documentation, Infrastructure Topology, ADR 0015 & Release Closeout

**Files:**

- Create: `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`
- Modify: `docs/adr/0004-code-quality-and-security-tooling.md`, `docs/adr/0011-testing-strategy-and-scope-boundaries.md`, `docs/infrastructure/overview.md`, `docs/infrastructure/backing-services.md`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/roadmap.md`, `CHANGELOG.md`

**Interfaces:**

- Completes all documentation, infrastructure schematic, ADR, and `documenting-feature-release` checklist gates.

- [x] **Step 1: Author `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md` and amend `ADR 0004` & `ADR 0011`**

  - Create `ADR 0015` using `docs/adr/template.md` (`Date: 2026-12-12`, `Status: Accepted`) documenting the hybrid choice (`recommendedTypeChecked` + `eslint-plugin-sonarjs` + `@vitest/coverage-v8` + CI-based `SonarSource/sonarqube-scan-action`), invariants, and validation.
  - Add brief dated amendment notes to `docs/adr/0004-code-quality-and-security-tooling.md` and `docs/adr/0011-testing-strategy-and-scope-boundaries.md` cross-referencing `ADR 0015`.

- [x] **Step 2: Update `docs/infrastructure/overview.md` and `docs/infrastructure/backing-services.md`**

  - `docs/infrastructure/overview.md`: Add **SonarQube Cloud** (`Controlix_be-quiz`, `sonarcloud.io`) connected to GitHub CI (`Controlix/be-quiz`) in the ASCII topology schematic and add a `Code Quality & SAST` row to the **Provider & Binding Summary** table.
  - `docs/infrastructure/backing-services.md`: Add **SonarQube Cloud (GitHub Actions CI)** (`sonarcloud.io`, `api.sonarcloud.io`) to Section 4 (explicitly marked CI-only via `SONAR_TOKEN`, not runtime app egress).

- [x] **Step 3: Sync `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/roadmap.md`, and `CHANGELOG.md`**

  - Document optional `DEV_ALLOWED_ORIGINS` (local dev) and CI-only `SONAR_TOKEN` secret + SonarCloud Automatic Analysis disabled toggle in `DEPLOYMENT.md` / `docs/deployment/overview.md`.
  - Archive `#E.8` in `docs/roadmap.md` (updating Summary table ranks cleanly) and record the release summary in `CHANGELOG.md`.

- [x] **Step 4: Run final full verification & `documenting-feature-release` gates**

  Run: `npm run format:write && npm run check:all`
  Expected: Every check (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) passes with exit `0`, and `documenting-feature-release` 6-gate checklist is satisfied (holding `git commit` / tag creation for explicit user consent).

- [ ] **Step 5: Post-Merge SonarQube Cloud Verification (External Repo Prerequisites)**

  After merging to `main` (with `SONAR_TOKEN` added to GitHub Actions repository secrets and Automatic Analysis disabled in SonarCloud `Administration -> Analysis Method`):
  - Confirm the GitHub Actions `SonarQube Cloud Scan` step completes successfully.
  - Query SonarCloud MCP (`get_component_measures`, `get_project_quality_gate_status`, `search_sonar_issues_in_projects`) on `Controlix_be-quiz` to confirm real `coverage`, **A / A / A** ratings, `0` open issues, and a passing Quality Gate.
