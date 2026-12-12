# Design Spec: Tightened Quality Gates, Vitest Coverage & SonarQube Cloud Integration (#E.8)

**Date:** 2026-12-12  
**Status:** Draft (Pending Review & Approval)  
**Roadmap Item:** `#E.8` — Sonar-Equivalent Code Quality, Coverage & Complexity Gates  
**Target Release:** Next minor/patch release after approval (currently `v2.13.1`)

---

## 1. Intent & Why

Currently, `npm run check:all` validates TypeScript compilation (`tsc --noEmit`), Vitest tests, Prettier formatting, syntax-only ESLint (`tseslint.configs.recommended`), Knip dead code, `secretlint`, and `audit-ci`. However, SonarQube Cloud (`Controlix_be-quiz`, running Automatic Analysis on `main`) surfaced **33 open issues** (`Reliability: C`, `Security: C`) and **5.0% code duplication**, while reporting **zero test coverage**.

This spec closes `#E.8` by:

1. Tightening local and CI gates so unhandled promises, JSX accessibility defects, ReDoS regexes, and high complexity are caught locally in `npm run check:all` and pre-commit hooks.
2. Wiring `@vitest/coverage-v8` (`lcov.info`) into CI-based SonarQube Cloud scanning (`SonarSource/sonarqube-scan-action`) so SonarCloud tracks real test coverage and enforces PR Quality Gates.
3. Resolving all 33 existing SonarQube Cloud issues and the top production code duplication hotspots so both `npm run check:all` and SonarCloud start from a clean **A / A / A** baseline.
4. Updating `docs/infrastructure/overview.md` and `docs/infrastructure/backing-services.md` to document SonarQube Cloud in the repository's CI/quality topology.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals

- Catch floating/unhandled promises, JSX accessibility issues, ReDoS patterns, and Sonar-aligned maintainability/reliability smells locally via `npm run lint` and `npm run check:all`.
- Emit deterministic V8 coverage (`coverage/lcov.info`) from Vitest (`environment: "node"`) with a calibrated minimum coverage threshold and upload it to SonarQube Cloud in GitHub Actions.
- Fix all 33 open SonarQube Cloud issues and reduce production `src/` code duplication (`rsvpActions.ts`, `upload-flyer`/`extract` API routes).
- Pin GitHub Actions (`gitleaks/gitleaks-action`, `SonarSource/sonarqube-scan-action`) to full commit SHAs and harden `npm ci --ignore-scripts` in `Dockerfile` and `.github/workflows/ci.yml` with explicit `npx prisma generate`.
- Document SonarQube Cloud in `docs/infrastructure/overview.md` and `docs/infrastructure/backing-services.md`, and record the architectural decision via ADR.

### Non-Goals

- Adding `jsdom`, `@testing-library/react`, or Playwright browser tests (Playwright E2E and `axe` belong to `#E.4` and `#E.5`).
- Installing non-Node local binaries (`shellcheck`, `hadolint`, `zizmor`) or maintaining a duplicate local copy-paste detector (`jscpd`) alongside SonarCloud.
- Self-hosting a SonarQube Community server on the Dokploy VPS.
- Refactoring test setup fixtures under `tests/**` purely for duplication metrics (instead, exclude `tests/**` from Sonar copy-paste duplication via `sonar.cpd.exclusions`).

### Anti-Goals

- **No ESLint 10 peer dependency conflicts or `audit-ci` allowlist exceptions:** Never add `eslint-plugin-jsx-a11y` directly if it breaks `eslint@^10.16.0` peer resolution, and never populate `audit-ci.json` `allowlist`.
- **No blanket rule disables:** Fix underlying defects rather than silencing ESLint or Sonar rules across files; only configure narrow, documented exceptions where a rule directly conflicts with project invariants (e.g., `next/image` or intentional dev script CLI usage).
- **No CI failures on Dependabot/fork PRs lacking secrets:** SonarCloud scanning must gracefully skip when `SONAR_TOKEN` is unavailable in untrusted PR contexts while `npm run check:all` and `docker-smoke` still run in full.

---

## 3. Constraints & Current Environment

- **Runtime & Toolchain (`package.json`, `vitest.config.ts`, `tsconfig.json`):**
  - `node`: `24` (CI & `Dockerfile`)
  - `eslint`: `^10.16.0`, `typescript`: `~6.0.3`, `typescript-eslint`: `^8.74.0`, `vitest`: `^5.1.2`
  - Verified npm compatibility: `@vitest/coverage-v8@5.1.2` matches `vitest@^5.1.2`; `eslint-plugin-sonarjs@latest` declares `"eslint": "^8.0.0 || ^9.0.0 || ^10.0.0"` and `"typescript": ">=5 <6.1.0"`, and bundles Sonar's JSX accessibility (`aria-query`, `jsx-ast-utils-x`), ReDoS (`scslre`), complexity, and reliability rules without conflicting with `eslint@10`.
- **External Prerequisites (User / Repo Settings):**
  - Add `SONAR_TOKEN` to GitHub repository secrets (`Controlix/be-quiz`).
  - Disable SonarCloud **Automatic Analysis** in SonarCloud (`Administration -> Analysis Method`) once the CI workflow merges, because CI-based analysis and Automatic Analysis are mutually exclusive.

---

## 4. Approaches Considered & Selected

1. **Approach 1 (Selected): Hybrid Type-Aware ESLint + `eslint-plugin-sonarjs` + Vitest V8 Coverage + SonarCloud CI**
   - Combines fast, 100% Node-native local checks (`tseslint.configs.recommendedTypeChecked`, `eslint-plugin-sonarjs`, `@vitest/coverage-v8`) with CI-based `SonarSource/sonarqube-scan-action` ingesting `coverage/lcov.info`.
   - Avoids maintaining duplicate `jscpd` thresholds or non-Node CI binaries (`shellcheck`, `hadolint`), letting SonarCloud own duplication, multi-language scanning (`Dockerfile`, shell, YAML), and PR Quality Gate decoration.
2. **Approach 2 (Rejected): Full Multi-Language Gate Parity (+ `jscpd` + `shellcheck` / `hadolint` / `zizmor`)**
   - Adds redundant local duplication configs and non-Node binaries to CI beyond `ADR 0004`'s Node-native tooling boundary for marginal benefit over SonarCloud's PR scan.
3. **Approach 3 (Rejected): Coverage-Only SonarCloud Upload (Unchanged ESLint)**
   - Leaves `npm run check:all` blind to unhandled promises, JSX accessibility bugs, and ReDoS until post-push CI runs, violating `ADR 0004`'s local-first verification principle.

---

## 5. Detailed Design

### 5.1 Vitest Coverage Configuration (`vitest.config.ts`, `package.json`, ignores)

- Install `@vitest/coverage-v8` (`^5.1.2`) as a `devDependency`.
- Configure `test.coverage` in `vitest.config.ts`:
  - `provider: "v8"`
  - `reporter: ["text-summary", "lcov"]` (keeps terminal output compact while emitting `coverage/lcov.info`)
  - `reportsDirectory: "./coverage"`
  - `include: ["src/**/*.{ts,tsx}"]`
  - `exclude`: `["src/**/*.d.ts", "src/app/**/{page,layout,loading,error,not-found}.tsx", "src/instrumentation.ts"]` — App Router SSR shells and server instrumentation are verified by Layer 2 (`docker-smoke`) and future Layer 3 (`#E.4` Playwright) per `ADR 0011`, so local thresholds and SonarCloud coverage (`sonar.coverage.exclusions`) measure testable domain, action, API route, feature, and component code without artificial dilution.
  - `thresholds`: Gate all four dimensions (`lines`, `statements`, `functions`, `branches`) with baseline percentages calibrated ~2 percentage points below the empirically measured `main` baseline on first run (preventing coverage regressions without false flakiness).
- Update `package.json` scripts:
  - Add `"test:coverage": "vitest run --coverage"`
  - Keep `"test": "vitest run"` fast for inner-loop runs, and update `"check:all"` to run `npm run test:coverage` (replacing `npm run test`) so every full verification and CI run generates `coverage/lcov.info` and enforces coverage thresholds locally and in CI.
- Add `coverage/` to `.gitignore`, `.prettierignore`, and `.dockerignore` (already ignored in `eslint.config.mjs` and `.secretlintignore`).

### 5.2 Tightened ESLint Configuration (`eslint.config.mjs`)

- Install `eslint-plugin-sonarjs` (`^4.2.3`) as a `devDependency`.
- Upgrade `eslint.config.mjs`:
  - Replace `...tseslint.configs.recommended` with `...tseslint.configs.recommendedTypeChecked` for TypeScript files, configuring `languageOptions.parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }` (and apply `tseslint.configs.disableTypeChecked` on `**/*.{js,mjs}` so `eslint.config.mjs` and `postcss.config.mjs` lint cleanly without `projectService` errors).
  - Add `sonarjs.configs.recommended` (from `eslint-plugin-sonarjs`).
  - **Strict `src/` vs. relaxed `tests/**` unsafe-type policy:**
    - Enforce full `recommendedTypeChecked` (including `no-floating-promises`, `no-misused-promises`, `await-thenable`, and all `no-unsafe-*` rules) across `src/**` and `scripts/**`, fixing the ~61 existing `any` / `unsafe` usages in `src/` cleanly (`catch (err: unknown)` with type narrowing, validated `JSON.parse` / `res.json()` responses, and properly typed component props).
    - Disable only `@typescript-eslint/no-unsafe-*` (`no-unsafe-assignment`, `no-unsafe-member-access`, `no-unsafe-call`, `no-unsafe-argument`, `no-unsafe-return`) and `@typescript-eslint/unbound-method` in a `files: ["tests/**/*.{ts,tsx}"]` override block so existing Prisma/mock casts in test files remain ergonomic while `no-floating-promises` and `no-misused-promises` stay active everywhere.
  - Keep `@typescript-eslint/no-unused-vars` (`^_` ignore pattern) and existing `@next/eslint-plugin-next` `core-web-vitals` rules.
  - Verify `npm run knip` and `npm run knip:prod` pass without false-positive unused dependency errors (if `knip.json#ignoreDependencies` requires adjustment, update `tests/unit/knipConfig.test.ts` to match).
- Verify `.lintstagedrc.json` continues executing `eslint --fix` cleanly in pre-commit hooks with `projectService`.

### 5.3 SonarCloud Project Config & CI Workflow (`sonar-project.properties`, `.github/workflows/ci.yml`)

- Create `sonar-project.properties` at the repo root:
  - `sonar.organization=controlix`
  - `sonar.projectKey=Controlix_be-quiz`
  - `sonar.projectName=be-quiz`
  - `sonar.sources=src,scripts,Dockerfile,.github,next.config.ts`
  - `sonar.tests=tests`
  - `sonar.javascript.lcov.reportPaths=coverage/lcov.info`
  - `sonar.exclusions=coverage/**,.next/**,node_modules/**,public/uploads/**,prisma/migrations/**`
  - `sonar.coverage.exclusions=src/**/*.d.ts,src/app/**/page.tsx,src/app/**/layout.tsx,src/app/**/loading.tsx,src/app/**/error.tsx,src/app/**/not-found.tsx,src/instrumentation.ts,src/components/**,src/proxy.ts,scripts/**,next.config.ts` (excludes SSR shells plus browser-DOM/Playwright-boundary UI components and proxy middleware from SonarCloud's fixed 80% `Sonar way` Free-plan coverage gate while keeping them fully scanned in `sonar.sources` and locally gated in `vitest.config.ts`)
  - `sonar.cpd.exclusions=tests/**` (separates repetitive Vitest test fixtures from production `src/` duplication)
  - `sonar.qualitygate.wait=true` (fails CI job if the SonarCloud Quality Gate fails)
- Update `.github/workflows/ci.yml`:
  - Set `fetch-depth: 0` on `actions/checkout` in the `validate` job so SonarCloud can compute accurate SCM blame and New Code diffs.
  - Bind `SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}` at the **`validate` job `env:` level** (because GitHub Actions step-level `if:` cannot reference step-scoped `env` defined on the same step).
  - Harden `npm ci` to `npm ci --ignore-scripts` followed immediately by `npx prisma generate` (resolving `githubactions:S6505` while preserving Prisma Client generation since `package.json` uses `"postinstall": "prisma generate"`).
  - Add a **SonarQube Cloud Scan** step after `npm run check:all` using `SonarSource/sonarqube-scan-action` pinned to its full commit SHA for `v8.5.1` (`70bad232163b09d998ea0707ee80c0ec80798c16`, resolving `githubactions:S7637` proactively), guarded with `if: ${{ env.SONAR_TOKEN != '' }}` so Dependabot and fork PRs lacking repository secrets skip the scan cleanly without failing CI.

### 5.4 Resolution of All 33 Existing SonarQube Cloud Issues & Top `src/` Duplication

Every existing issue from the `2026-12-12` SonarQube Cloud baseline will be resolved cleanly at the root cause:

1. **ReDoS Regexes (`typescript:S8786`, 3 Major):**
   - `src/lib/quizValidation.ts:31`: Replace overlapping whitespace/dot backtracking email regex with a linear-time / non-backtracking validation (e.g., structural `@` + domain dot check or bounded non-overlapping pattern) preserving identical validation behavior.
   - `src/services/visionService.ts:35,37`: Replace `.replace(/^```json\s*/i, "").replace(/\s*```$/, "")` with deterministic `startsWith`/`endsWith` + `slice` + `trim()` string operations (zero regex backtracking).
2. **Unhandled Promises (`typescript:S9383`, 5 Major):**
   - `src/lib/rateLimit.ts:213-221` and `src/lib/events/bus.ts:59-67`: Attach `.catch(() => {})` (or explicit diagnostic logging on failure) to `getNextServerAfter().then(...)` so rejections are handled explicitly.
   - `src/components/TeamLineup.tsx:110,139` and `src/components/FlyerUploader.tsx:156`: Properly `await`, `.catch()`, or `void` intentional fire-and-forget promises per component invariants (preserving `finally` in-flight state reset invariants).
3. **Accessibility & Interactive Semantics (`S6853`, `S9379`, `S6848`, 13 Major):**
   - **Form Labels & Group Headings (`S6853`, 6 Major + consistent siblings):**
     - Associate `<label>` elements with actual form inputs using matching `htmlFor`/`id` attributes (with `useId()` where components can mount multiple instances) in `SetPinClient.tsx:65,83`, `LoginPinClient.tsx:169`, and `FeedbackWidget.tsx:272`.
     - For `<label>` elements wrapping or heading non-labelable controls (`<Stepper />` button groups in `EditQuizClient.tsx:71` and `QuizEntryForm.tsx:248`, category button group in `FeedbackWidget.tsx:227`, conditional upload dropzone heading in `FeedbackWidget.tsx:289`, and member-select group in `LoginPinClient.tsx:83`), replace misused `<label>` tags with semantic `<p>`/`<span>` or `<fieldset>`/`<legend>` (plus `aria-labelledby` on `role="group"` where appropriate) so every label matches a real control.
   - **`autoFocus` Removal (`S9379`, 4 Major):** Remove `autoFocus` props from `SetPinClient.tsx:75`, `AddGuestDialog.tsx:76`, `FeedbackWidget.tsx:282`, and `LoginPinClient.tsx:179`.
   - **Native Interactive Controls (`S6848`, 3 Major):** Refactor clickable non-native containers in `AdminFeedbackClient.tsx:290-293,394-397` and `FlyerUploader.tsx:177-189` to native `<button type="button">` / `<label>` or proper semantic interactive controls with keyboard support (`Enter`/`Space`) while preserving existing `renderToStaticMarkup` tests and Tailwind layout.
4. **Supply Chain, Config & Script Hygiene (12 Issues):**
   - `Dockerfile:11` (`docker:S6505`): Change `RUN HUSKY=0 npm ci` to `RUN HUSKY=0 npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js` in `deps` so the `migrator` stage (which copies `node_modules` from `deps`) retains `schema-engine` offline without enabling arbitrary third-party install scripts; `builder` continues running `npx prisma generate && npx next build`. Verify via `./scripts/docker-smoke.sh`.
   - `.github/workflows/security.yml:43` (`githubactions:S7637`): Pin `gitleaks/gitleaks-action` to its full commit SHA (`e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e # v3`).
   - `next.config.ts:5` (`typescript:S1313`): Extract a pure `parseAllowedDevOrigins(envValue?: string)` helper (e.g. in `src/lib/devOrigins.ts`) reading `process.env.DEV_ALLOWED_ORIGINS` (comma-separated, trimmed, deduplicated) merged with `["tinyx.local", "*.local", "localhost"]`, removing the hardcoded LAN IP `"192.168.0.248"`. Document `DEV_ALLOWED_ORIGINS` in `.env.example`, `DEPLOYMENT.md`, and `docs/deployment/overview.md`.
   - `scripts/release-stats.ts` (`typescript:S4036`): Convert all `execSync` calls (`lines 28, 35, 37, 38, 44, 61, 74`) to `execFileSync("git", [...], { env: ... })` with a fixed safe `PATH` (eliminating both `S4036` and shell string interpolation), and verify `npm run stats:releases` + unit coverage.
   - `scripts/stop-dev.sh` (`shell:S7688`, 6 Major): Switch `#!/bin/sh` to `#!/usr/bin/env bash` and update `[` conditionals on lines `10, 15, 23, 30, 47, 54` to `[[ ... ]]`.
   - `src/components/TeamLineup.tsx:127` (`typescript:S7773`): Replace `isNaN(...)` with `Number.isNaN(Number(...))` (preserving exact parsing behavior).
5. **Production Duplication Hotspots:**
   - `src/actions/rsvpActions.ts` (`82.4%`): Extract a shared internal helper for `joinQuizRsvpAction` and `declineQuizRsvpAction` (both share identical session check, `setRsvp`, `quizId` lookup, inner `revalidatePath` `try/catch`, and `getQuizRatingSummary`).
   - `src/app/api/quizzes/upload-flyer/route.ts` (`58.3%`) & `src/app/api/quizzes/extract/route.ts` (`51.2%`): Extract a shared multipart/rate-limit/MIME-validation helper (`src/lib/flyerUploadRequest.ts`), keep `extract/route.ts`'s `!getCapabilities().vision` (`501`) check **before** `consumeRateLimit` (`429`), and update `upload-flyer/route.ts` to import `saveUploadedFlyer` directly from `@/lib/storage` so `upload-flyer` has zero imports from `@/features/vision` (`ADR 0002`).

### 5.5 Documentation, Infrastructure & ADR Updates

- **Infrastructure Docs (explicitly requested):**
  - `docs/infrastructure/overview.md`: Add SonarQube Cloud (`Controlix_be-quiz`, `controlix` org, `sonarcloud.io`) to the ASCII topology diagram (linked from GitHub `Controlix/be-quiz` CI) and add a `Code Quality & SAST` row to the **Provider & Binding Summary** table.
  - `docs/infrastructure/backing-services.md`: Add SonarQube Cloud (`sonarcloud.io`, `api.sonarcloud.io`) to Section 4 (clarifying it as a CI-only build/analysis integration using `SONAR_TOKEN` in GitHub Actions, not runtime app egress).
- **Roadmap, Changelog, Env & Deployment Docs:**
  - `docs/roadmap.md`: Link spec/plan during work; archive `#E.8` upon completion.
  - `CHANGELOG.md`: Summarize changes upon release.
  - `.env.example` / `DEPLOYMENT.md` / `docs/deployment/overview.md`: Document `DEV_ALLOWED_ORIGINS` (optional local dev origin list) if added in `next.config.ts`, and note CI-only `SONAR_TOKEN` secret in `docs/deployment/overview.md` if CI requirements are documented there.

---

## 6. ADR Compliance Check

### Relevant Accepted ADRs Verified

- **`ADR 0002` (Decouple Core from Auxiliary Integrations):** Preserved — shared flyer upload validation helper lives in `src/lib/`, keeping `upload-flyer` independent of `src/features/vision/`.
- **`ADR 0003` (Single Source of Truth for Client State):** Preserved — no parallel React state introduced; Vitest remains strictly `environment: "node"` with `renderToStaticMarkup` component checks.
- **`ADR 0004` (Code Quality, Formatting & Security Tooling):** Extended — retains ESLint + Prettier + Secretlint + `audit-ci` (with `allowlist: []` empty) and adds `recommendedTypeChecked` + `eslint-plugin-sonarjs` while staying 100% Node-native locally.
- **`ADR 0005` (CI PostgreSQL Service Container):** Preserved — CI `validate` job continues running against `postgres:17-alpine` + Node `24` with `npm run check:all` before SonarQube scanning.
- **`ADR 0010` (Dokploy Docker Primary Hosting):** Preserved — `Dockerfile` `--ignore-scripts` preserves the exact standalone `.next` + `migrator` runtime layout; verified via `./scripts/docker-smoke.sh`.
- **`ADR 0011` (Multi-Layer Testing Strategy & Scope Boundaries):** Extended — adds V8 coverage generation (`@vitest/coverage-v8`) to Layer 1 without adding `jsdom` or paid/flaky CI layers.

### New-ADR Trigger Evaluation

Per `AGENTS.md`, a new or amended ADR is triggered because this proposal:

1. Introduces cross-cutting dev/CI tooling (`@vitest/coverage-v8`, `eslint-plugin-sonarjs`, `SonarSource/sonarqube-scan-action`).
2. Establishes new system-wide quality/security/testing invariants (type-aware ESLint in `check:all`, mandatory `lcov.info` coverage thresholds, `npm ci --ignore-scripts` in Docker and CI, and CI-based SonarQube Cloud analysis replacing Automatic Analysis).
3. Settles `#E.8`'s architectural trade-off between local-only Node tools (Option A), Sonar-only (Option B), and the chosen Hybrid approach.

**ADR Action Required:** Create **`docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`** (following `docs/adr/template.md`) and cross-reference/amend `ADR 0004` and `ADR 0011`.

---

## 7. Review Focus & Testing Strategy (1:1 Traceability Targets)

1. **Type-Aware ESLint & `sonarjs` Gate:**
   - `npm run lint` and `npm run check:all` pass with zero errors under `recommendedTypeChecked` (`src/**` + `scripts/**` strict `no-unsafe-*`; `tests/**` relaxed only for `no-unsafe-*` and `unbound-method`) + `eslint-plugin-sonarjs` + `knip` + `knip:prod`.
   - If `knip.json#ignoreDependencies` is adjusted, `tests/unit/knipConfig.test.ts` is updated and verified alongside `npm run knip`.
2. **Vitest Coverage & Thresholds:**
   - `npm run test:coverage` emits `coverage/lcov.info`, enforces calibrated thresholds across `lines`, `statements`, `functions`, and `branches` (excluding `src/app/**/{page,layout,loading,error,not-found}.tsx`, `src/instrumentation.ts`, and `src/**/*.d.ts`), and mirrors those exclusions in `sonar-project.properties` (`sonar.coverage.exclusions`).
3. **Behavioral & Regression Tests for Fixed Issues:**
   - **Regex & Validation:** ReDoS-safe email validation (`quizValidation.ts`) and deterministic fence stripping (`visionService.ts`) pass existing + adversarial long-input unit tests in linear time.
   - **Unhandled Promises:** `rateLimit.ts` (`tests/unit/rateLimit.test.ts`) and `events/bus.ts` (`tests/lib/events*.test.ts` / bus tests) verify rejection-safe `getNextServerAfter()` handling outside Next.js request context.
   - **Accessibility & Interactive UI:** `TeamLineup.tsx`, `FlyerUploader.tsx`, `SetPinClient.tsx`, `EditQuizClient.tsx`, `FeedbackWidget.tsx`, `QuizEntryForm.tsx`, `AddGuestDialog.tsx`, `LoginPinClient.tsx`, and `AdminFeedbackClient.tsx` preserve all markup/a11y/submission invariants (`renderToStaticMarkup` tests verify label associations, semantic group headings, interactive controls, and `Number.isNaN` handling).
   - **Deduplication:** `rsvpActions.ts` (`tests/actions/`), `upload-flyer/route.ts` (`tests/api/upload-flyer.test.ts`), and `extract/route.ts` (new `tests/api/extract.test.ts` verifying `!getCapabilities().vision` -> `501` before `consumeRateLimit` -> `429` plus shared `flyerUploadRequest` validation) pass all tests; `upload-flyer/route.ts` imports `saveUploadedFlyer` from `@/lib/storage` with zero `@/features/vision` imports.
   - **Config & Scripts:** `parseAllowedDevOrigins` unit tests verify unset, single, and comma-separated `DEV_ALLOWED_ORIGINS` parsing; `scripts/release-stats.ts` passes unit tests and `npm run stats:releases -- --json`; `scripts/stop-dev.sh` passes `bash -n scripts/stop-dev.sh`.
4. **Container & Workflow Parity:**
   - `Dockerfile` builds and passes `./scripts/docker-smoke.sh` (verifying `npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js` equips `migrator` offline and `builder` runs `npx prisma generate && npx next build`).
   - `.github/workflows/ci.yml` and `.github/workflows/security.yml` validate cleanly (`fetch-depth: 0`, `npm ci --ignore-scripts` + `npx prisma generate`, pinned action SHAs for `gitleaks-action` and `sonarqube-scan-action`, job-level `SONAR_TOKEN` env with `if: ${{ env.SONAR_TOKEN != '' }}`).
5. **Documentation & ADR Closeout Verification:**
   - Verify `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md` (and cross-reference amendments to `ADR 0004` / `ADR 0011`), `docs/infrastructure/overview.md`, `docs/infrastructure/backing-services.md`, `.env.example`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/roadmap.md`, and `CHANGELOG.md` are synced and formatted (`npm run format:check`).
6. **Post-Merge SonarCloud Verification:**
   - Once merged to `main` (with `SONAR_TOKEN` set in GitHub Actions Secrets and Automatic Analysis turned off in SonarCloud), verify via SonarCloud MCP that `Controlix_be-quiz` reports Vitest `coverage`, **A / A / A** ratings, `0` open issues, and a passing Quality Gate.
