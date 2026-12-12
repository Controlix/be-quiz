# Lean Playwright E2E, Axe & Multi-Viewport Overflow (#E.4 Lite + #E.5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: Never run `git commit` or `git tag` without explicit user consent.

**Goal:** Stand up the Playwright (`next start` + PostgreSQL `schema=e2e`) browser E2E harness with 3 lean high-ROI journeys (`src/proxy.ts` + PIN auth + `/admin` guard; `/quizzes/[id]` RSVP + `EditQuizDialog` hydration; and `@axe-core/playwright` + horizontal overflow checks across mobile portrait, landscape, and tablet viewports) wired into `.github/workflows/ci.yml`.

**Architecture:** Adds `@playwright/test` and `@axe-core/playwright` (`devDependencies`), configures `playwright.config.ts` on dedicated port `3100` against an isolated `schema=e2e` PostgreSQL schema, excludes `tests/e2e-browser/**` from `vitest.config.ts` so Vitest remains purely `environment: "node"` (`ADR 0003`, `ADR 0011`), and adds an `e2e` job in `.github/workflows/ci.yml` using `./node_modules/.bin/*` binaries (zero `npx`, keeping SonarCloud at 0 issues).

**Tech Stack:** Playwright (`@playwright/test@^1.66.0`), `@axe-core/playwright@^4.14.1`, Chromium, Next.js `next start`, PostgreSQL 17 (`schema=e2e`), Prisma 6, TypeScript 6, GitHub Actions.

**Spec:** User opted out of formal spec questions ("dive in"); authorized by [ADR 0011](../../adr/0011-testing-strategy-and-scope-boundaries.md) Layers 3–4 (`#E.4`, `#E.5`) and [docs/roadmap.md](../../roadmap.md).

**ADR Evaluation (`AGENTS.md` New-ADR Triggers):**

- _New runtime/CI dependency or backing mechanism?_ Playwright (`@playwright/test`) and `@axe-core/playwright` are explicitly pre-approved in `ADR 0011` (Layers 3–4) using the existing `postgres:17-alpine` CI service container (`ADR 0005`).
- _System-wide security/auth/deployment/testing invariant changed?_ No new invariant introduced; fixing `src/lib/requestUrl.ts` aligns `x-forwarded-proto`-absent loopback/HTTP requests with `APP_URL` without altering reverse-proxy `x-forwarded-proto: https` behavior.
- _Lasting multi-option architectural trade-off?_ Already decided in `ADR 0011` (`Option 3`).
- **Outcome:** No new ADR required; amend `ADR 0011` (Layer 3 starter + Layer 4 activation) and `ADR 0005` (`schema=e2e` CI job).

## Global Constraints

- Vitest MUST remain `environment: "node"` without `jsdom` or `@testing-library/react`; UI markup tests stay `renderToStaticMarkup` (`ADR 0003`, `ADR 0011`), and `vitest.config.ts` must exclude `tests/e2e-browser/**`.
- Keep `audit-ci.json` `allowlist: []` strictly empty and keep ESLint `recommendedTypeChecked` + `sonarjs.configs.recommended` passing (`eslint.config.mjs` `tests/**/*.{ts,tsx}` rules apply to `tests/e2e-browser/**`, while `playwright.config.ts` uses strict root rules cleanly without `sonarjs/no-clear-text-protocols` or unsafe casts).
- Keep `knip` and `knip:prod` green (`0` unused dependencies/files).
- Zero `npx` calls in `.github/workflows/ci.yml` (invoke `./node_modules/.bin/*` directly so SonarCloud `S6505`/`S8543` stays at 0 issues).
- Never run `git commit` or `git tag` without explicit user consent.

## Review Focus

1. **Isolation from Vitest `schema=test` and dev `schema=public`:** `playwright.config.ts` and `tests/e2e-browser/helpers/e2eDb.ts` must strictly default to `schema=e2e` and `E2E_BASE_URL` (`http://127.0.0.1:3100`) so Playwright never wipes `schema=test` or collides with a local `next dev` on `:3000` — verified in Task 1 & Task 2.
2. **Real `src/proxy.ts` HTTP redirect under `NODE_ENV=production` & `/admin` role guard:** `getRequestOrigin` / `getAppOriginFromHeaders` (`src/lib/requestUrl.ts`) must resolve `http` (not `https`) when `x-forwarded-proto` is absent on loopback hosts (`127.0.0.1`, `localhost`) or HTTP `APP_URL` even in `next start` (`NODE_ENV=production`), so unauthenticated `/quizzes` redirects to `http://127.0.0.1:3100/auth/login` and logged-in `USER` `/admin` renders `"Toegang Gewijzigd"` — verified in `tests/lib/requestUrl.test.ts` (Task 1) and `tests/e2e-browser/auth-routing.spec.ts` (Task 2).
3. **Database persistence across page reload after client mutations:** Toggling RSVP (`"Ik doe mee"` -> `"Kan niet"`) and editing quiz title in `EditQuizDialog` (`"Bewerken"` -> `"Opslaan"`) must persist across `page.reload()` (verifying Server Actions + `revalidatePath` + PostgreSQL) — verified in `tests/e2e-browser/quiz-rsvp-edit.spec.ts` (Task 2).
4. **Zero `axe` WCAG 2.0/2.1 A/AA violations & zero horizontal overflow (`scrollWidth <= innerWidth`) across 3 viewports:** Tested at `390×844` (mobile portrait), `844×390` (mobile landscape), and `768×1024` (tablet) across `/auth/login`, `/quizzes`, `/quizzes/[id]`, and `/admin` — verified in `tests/e2e-browser/a11y-viewports.spec.ts` (Task 2).
5. **CI job parity with local `check:all` & `SonarCloud`:** `.github/workflows/ci.yml` `e2e` job runs `./node_modules/.bin/*` with cached Chromium binaries + unconditional `install-deps chromium` and `postgres:17-alpine`, and `sonar-project.properties` excludes `playwright-report/**` and `test-results/**` — verified in Task 3.

---

### Task 1: Playwright + Axe Harness Setup, Loopback HTTP Fix (`requestUrl.ts`), Isolated `schema=e2e` DB Helper & Gate Parity

**Files:**

- Create: `playwright.config.ts`, `tests/e2e-browser/helpers/e2eDb.ts`
- Modify: `src/lib/requestUrl.ts`, `tests/lib/requestUrl.test.ts`, `package.json`, `vitest.config.ts`, `.gitignore`, `.prettierignore`, `.dockerignore`, `eslint.config.mjs`, `sonar-project.properties`
- Possibly modify (only if Knip flags Playwright/Axe or helper exports): `knip.json`, `tests/unit/knipConfig.test.ts`

**Interfaces:**

- Produces:
  - `E2E_BASE_URL` (`process.env.E2E_BASE_URL || "http://127.0.0.1:3100"`), `E2E_DATABASE_URL` (`process.env.E2E_DATABASE_URL || "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e"`)
  - `npm run test:e2e` (`playwright test`)
  - `seedE2eState(): Promise<{ adminId: string; userId: string; quizId: string; quizTitle: string }>` and `disconnectE2eDb(): Promise<void>` in `tests/e2e-browser/helpers/e2eDb.ts` (`Admin` `"Marc"` PIN `"1234"`, `USER` `"Sarah"` PIN `"5678"`, `TeamSetting` `"Onze Quizploeg"`, 1 open future quiz `"E2E Café Quiz"`, `maxTeamSize: 4`, creator `"Marc"`).
  - Updated `getRequestOrigin` / `getAppOriginFromHeaders` in `src/lib/requestUrl.ts` resolving `http` when `x-forwarded-proto` is absent and host is loopback (`localhost` / `127.0.0.1` / `[::1]`) or `APP_URL` is `http://`.

- [x] **Step 1: Install `@playwright/test` and `@axe-core/playwright` and install Chromium browser**

  Run: `npm install -D @playwright/test@^1.66.0 @axe-core/playwright@^4.14.1 && ./node_modules/.bin/playwright install chromium && npm run audit:check`
  Expected: Zero peer conflicts, Chromium installed, and `npm run audit:check` passes with `allowlist: []`.

- [x] **Step 2: Fix `src/lib/requestUrl.ts` HTTP loopback protocol under `NODE_ENV=production` (TDD)**

  - In `tests/lib/requestUrl.test.ts`: add unit test verifying `getRequestOrigin` returns `"http://127.0.0.1:3100"` (NOT `"https://..."`) when `NODE_ENV === "production"`, `x-forwarded-proto` is absent, and `host` is `"127.0.0.1:3100"` (and still returns `"https://kwisvrienden.be"` when `x-forwarded-proto` is `"https"` or when `host` is a non-loopback production domain without `APP_URL="http://..."`).
  - Run `npx vitest run tests/lib/requestUrl.test.ts` (expect FAIL), then update `src/lib/requestUrl.ts` (`resolveFallbackProtocol(host, requestProtocol)`) so both `getRequestOrigin` and `getAppOriginFromHeaders` return `"http"` when `x-forwarded-proto` is absent and `host` is loopback (`localhost`, `127.0.0.1`, `[::1]`) or `process.env.APP_URL?.startsWith("http://")`, and re-run `npx vitest run tests/lib/requestUrl.test.ts` (expect PASS).

- [x] **Step 3: Exclude `tests/e2e-browser/**` from Vitest & ignore Playwright artifacts across tooling**

  - In `vitest.config.ts`: add `exclude: ["**/node_modules/**", "**/dist/**", "**/tests/e2e-browser/**"]` under `test`.
  - Add `playwright-report/` and `test-results/` to `.gitignore`, `.prettierignore`, and `.dockerignore`.
  - Add `"playwright-report/**"` and `"test-results/**"` to `eslint.config.mjs` (`ignores`) and `sonar.exclusions` in `sonar-project.properties`.

- [x] **Step 4: Create `tests/e2e-browser/helpers/e2eDb.ts` and `playwright.config.ts`**

  - `tests/e2e-browser/helpers/e2eDb.ts`:
    - Uses `PrismaClient` connected to `const e2eDbUrl = process.env.E2E_DATABASE_URL || "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e"`.
    - `seedE2eState()` clears `rateLimiterFlexible`, `feedback`, `quizRating`, `rsvp`, `team`, `quiz`, `session`, `invite`, `member`, `teamSetting`, then creates:
      - `TeamSetting` (`id: "singleton"`, `defaultTeamName: "Onze Quizploeg"`)
      - `Admin` member (`name: "Marc"`, `role: "ADMIN"`, `pinHash: hashToken("1234")` via `@/lib/crypto`)
      - `USER` member (`name: "Sarah"`, `role: "USER"`, `pinHash: hashToken("5678")`)
      - Future open quiz (`title: "E2E Café Quiz"`, `location: "Gent"`, `startsAt`: +7 days UTC, `maxTeamSize: 4`, `createdById: admin.id`) with its 1-to-1 `Team` (`name: "Onze Quizploeg"`).
    - Note: Clearing `prisma.rateLimiterFlexible` resets DB rate-limit buckets cleanly for isolated runs; when running locally with `reuseExistingServer: true`, avoid sending 5+ bad PINs against the same running `next start` process since `rateLimit.ts` also caches lockouts in RAM.
  - `playwright.config.ts`:
    - `const e2eBaseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3100";`
    - `const e2eDbUrl = process.env.E2E_DATABASE_URL || "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e";`
    - `testDir: "./tests/e2e-browser"`, `fullyParallel: false`, `workers: 1`, `retries: process.env.CI ? 1 : 0`, `reporter: [["list"], ["html", { open: "never" }]]`.
    - `use: { baseURL: e2eBaseUrl, trace: "on-first-retry" }`.
    - `projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]`.
    - `webServer`: `command: "./node_modules/.bin/next start -p 3100"`, `url: `${e2eBaseUrl}/auth/login``, `reuseExistingServer: !process.env.CI`, `timeout: 60_000`, `env: { DATABASE_URL: e2eDbUrl, APP_URL: e2eBaseUrl }`.
    - Keep `playwright.config.ts` strict-ESLint clean (e.g., avoid raw `"http://..."` if `sonarjs/no-clear-text-protocols` flags it by matching the project's clean URL construction pattern).
  - In `package.json`: add `"test:e2e": "playwright test"`.

- [x] **Step 5: Apply migrations to `schema=e2e` and verify `npm run check:all` passes**

  Run: `DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/prisma migrate deploy && npm run format:write && npm run check:all`
  Expected: `schema=e2e` migrated cleanly; all 8 gates in `npm run check:all` pass (`vitest` ignores `tests/e2e-browser/**`, `knip` & `knip:prod` pass; update `knip.json` + `tests/unit/knipConfig.test.ts` only if Knip flags `@axe-core/playwright` or `e2eDb.ts`).

---

### Task 2: Implement the 3 Lean Playwright + Axe & Viewport Overflow Journeys (and Fix Surfaced UI Issues)

**Files:**

- Create: `tests/e2e-browser/helpers/authFlow.ts`, `tests/e2e-browser/auth-routing.spec.ts`, `tests/e2e-browser/quiz-rsvp-edit.spec.ts`, `tests/e2e-browser/a11y-viewports.spec.ts`
- Possibly modify (if `@axe-core/playwright` or overflow assertions uncover real WCAG / layout issues): affected `src/components/**` or `src/app/**` files + corresponding `renderToStaticMarkup` tests

**Interfaces:**

- Consumes: `seedE2eState()`, `disconnectE2eDb()` from `tests/e2e-browser/helpers/e2eDb.ts`
- Produces: `loginWithPin(page: Page, memberName: string, pin: string): Promise<void>` in `tests/e2e-browser/helpers/authFlow.ts`.

- [x] **Step 1: Create `tests/e2e-browser/helpers/authFlow.ts` and the 3 Playwright spec files**

  - Every spec file (`auth-routing.spec.ts`, `quiz-rsvp-edit.spec.ts`, `a11y-viewports.spec.ts`) MUST call `seedE2eState()` in `test.beforeEach` (or `test.beforeAll` for read-only `a11y-viewports.spec.ts`) and `disconnectE2eDb()` in `test.afterAll` so tests remain order-independent.
  - `tests/e2e-browser/helpers/authFlow.ts`:
    - `loginWithPin(page, memberName, pin)`: navigates to `/auth/login`, clicks member button by name (`page.getByRole("button", { name: new RegExp(memberName) })`), fills PIN input (`input[type="password"]`), clicks `"Aanmelden"`, and waits for URL `/\/quizzes/`.
  - `tests/e2e-browser/auth-routing.spec.ts` (**Journey 1: `proxy.ts` redirects, PIN login & `/admin` role guard**):
    1. Unauthenticated visit to `/quizzes` redirects to `/auth/login` over plain HTTP without TLS error.
    2. Logging in as regular `USER` (`Sarah`, PIN `5678`) lands on `/quizzes` and displays `"E2E Café Quiz"`; navigating to `/admin` renders `AdminUnauthorizedDialog` (`"Toegang Gewijzigd"` + `"Naar Quizzen"` button).
    3. Logging in as `ADMIN` (`Marc`, PIN `1234`) in a fresh browser context allows accessing `/admin` cleanly (`"Beheer & Instellingen"` visible, no `"Toegang Gewijzigd"` dialog).
  - `tests/e2e-browser/quiz-rsvp-edit.spec.ts` (**Journey 2: `/quizzes/[id]` RSVP toggle + `EditQuizDialog` hydration & persistence**):
    1. Logs in as `Marc` (`1234`), opens `"E2E Café Quiz"`.
    2. Clicks `"Ik doe mee"`, asserts `"In de ploeg"` pill appears, reloads page (`page.reload()`), asserts `"In de ploeg"` persists; clicks `"Kan niet"`, asserts `"Afgemeld"` persists after reload.
    3. Clicks `"Bewerken"` to open `EditQuizDialog`, updates `#quiz-title-input` to `"E2E Bijgewerkte Quiz"`, clicks `"Opslaan"`, waits for dialog close, reloads page, and asserts `"E2E Bijgewerkte Quiz"` persists.
  - `tests/e2e-browser/a11y-viewports.spec.ts` (**Journey 3: `#E.5` `@axe-core/playwright` WCAG 2.0/2.1 A/AA & horizontal overflow across 3 viewports**):
    - Viewports: `mobile-portrait` (`390×844`), `mobile-landscape` (`844×390`), `tablet` (`768×1024`).
    - Routes checked: `/auth/login` (unauthenticated), `/quizzes`, `/quizzes/${quizId}`, and `/admin` (as `Marc`).
    - On each route × viewport:
      - Wait for network/render idle, assert `document.documentElement.scrollWidth <= window.innerWidth`.
      - Run `new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()` and assert `violations` is `[]`.

- [x] **Step 2: Build the Next.js app and run the Playwright suite**

  Run: `DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/next build && npm run test:e2e`
  Expected: Either all 3 specs pass, OR real `axe` / hydration / overflow issues are surfaced with exact file/selector diagnostics.

- [x] **Step 3: Fix any surfaced `axe`, hydration, or horizontal-overflow defects (if any)**

  Fix any real accessibility (e.g., color contrast, missing accessible names, duplicate landmarks, heading hierarchy) or viewport overflow issues cleanly at root cause in `src/`, preserving all `AGENTS.md` and `ADR 0003` invariants.

- [x] **Step 4: Re-build and re-run `npm run test:e2e` + `npm run check:all`**

  Run: `DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/next build && npm run test:e2e && npm run format:write && npm run check:all`
  Expected: All Playwright E2E + Axe + 3-viewport overflow tests pass AND all 8 gates in `npm run check:all` pass with exit `0`.

---

### Task 3: CI `e2e` Workflow Job & Documentation Closeout

**Files:**

- Modify: `.github/workflows/ci.yml`, `docs/adr/0005-ci-postgresql-service-container.md`, `docs/adr/0011-testing-strategy-and-scope-boundaries.md`, `docs/deployment/overview.md`, `docs/roadmap.md`, `README.md`, `CHANGELOG.md`, `package.json`, `package-lock.json`
- Create: `docs/superpowers/feedback/archive-v2.15.0-completed.md`

**Interfaces:**

- Produces: Blocking `e2e` CI job in `.github/workflows/ci.yml` (`needs: validate`, `postgres:17-alpine`, Node `24`, cached Chromium binaries + unconditional `install-deps chromium`, zero `npx`), synced `v2.15.0` release docs (`#E.5` archived, `#E.4` updated with remaining unbuilt journeys).

- [x] **Step 1: Add the `e2e` job to `.github/workflows/ci.yml`**

  Add `e2e` job (`name: Playwright E2E & Axe Smoke`, `needs: validate`, `runs-on: ubuntu-latest`) with:
  - `services.postgres` (`postgres:17-alpine`, matching `validate` job per `ADR 0005`)
  - `env.DATABASE_URL: "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e"`
  - `actions/checkout@v7` + `actions/setup-node@v7` (Node `24`, `cache: "npm"`)
  - `npm ci --ignore-scripts` + `./node_modules/.bin/prisma generate` + `./node_modules/.bin/prisma migrate deploy`
  - Cache `~/.cache/ms-playwright` keyed on `${{ runner.os }}-playwright-${{ hashFiles('package-lock.json') }}`:
    - On cache miss (`if: steps.playwright-cache.outputs.cache-hit != 'true'`), run `./node_modules/.bin/playwright install chromium`.
    - **Unconditionally** on every run, run `./node_modules/.bin/playwright install-deps chromium` (OS `apt-get` shared libs are not in `~/.cache/ms-playwright`).
    - Zero `npx` commands.
  - `./node_modules/.bin/next build` + `npm run test:e2e`
  - Upload `playwright-report/` artifact on `if: failure()`.

- [x] **Step 2: Sync `ADR 0005`, `ADR 0011`, `docs/deployment/overview.md`, `README.md`, `docs/roadmap.md`, `CHANGELOG.md`, and `package.json` (`2.15.0`)**

  - Bump version to `2.15.0` in `package.json` + `package-lock.json`.
  - Add `## [v2.15.0] - 2026-12-12` to `CHANGELOG.md` covering `#E.4` (lean 3-journey starter) + `#E.5` (Axe + 3-viewport overflow) + `src/lib/requestUrl.ts` loopback HTTP fix.
  - Archive **`#E.5`** cleanly in `docs/superpowers/feedback/archive-v2.15.0-completed.md` and remove `#E.5` from `docs/roadmap.md` (renumbering Ranks cleanly and updating `**Current App Version:** v2.15.0` on line 3). Update `#E.4` in `docs/roadmap.md` to record that the Playwright harness + 3 core journeys (`auth-routing`, `quiz-rsvp-edit`, `a11y-viewports`) shipped in `v2.15.0` while keeping only the remaining journeys (`invite claim`, `flyer upload`, `reserve promotion`, `feedback screenshot`) as an open follow-up.
  - Add dated `2026-12-12` amendment notes to `docs/adr/0011-testing-strategy-and-scope-boundaries.md` (Layer 3 starter + Layer 4 activation) and `docs/adr/0005-ci-postgresql-service-container.md` (`e2e` CI job with `schema=e2e`).
  - Document `npm run test:e2e` and the `e2e` CI job in `README.md` and `docs/deployment/overview.md` Section 1.1.
  - Mark all completed steps `[x]` in this plan.

- [x] **Step 3: Run full final verification (`npm run format:write && npm run check:all && npm run test:e2e`)**

  Run: `npm run format:write && npm run check:all && DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/next build && npm run test:e2e`
  Expected: All 8 `check:all` gates and all Playwright E2E + Axe + 3-viewport overflow tests pass with exit `0` (holding `git commit`, `git tag`, and `git push` for explicit user consent).
