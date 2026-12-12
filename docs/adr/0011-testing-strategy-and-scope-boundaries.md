# ADR 0011: Multi-Layer Testing Strategy & Scope Boundaries

**Date:** 2026-12-05  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

Currently, **be-quiz** has strong automated coverage in Vitest (`environment: "node"`)—spanning pure unit tests, real PostgreSQL integration tests (`ADR 0005`), `renderToStaticMarkup` component tests (`ADR 0003`), OpenAPI contract verification, and static gates (`tsc`, `eslint`, `prettier`, `secretlint`, `audit-ci`, `knip`). However, everything beyond Node-executed TypeScript—real Next.js HTTP routing (`src/proxy.ts`), browser hydration/interactions, container builds (`Dockerfile`), and responsive mobile/tablet viewports—is still verified manually.

Adding every possible testing tool indiscriminately would introduce high CI runtime, flaky snapshots, or recurring LLM API costs disproportionate to a ~10-user team application. We need an explicit testing pyramid defining which layers we adopt and which low-ROI layers we intentionally exclude.

## Decision Drivers

- **Maximize Bug-Catching ROI per Engineering Hour:** Focus automation on real production failure modes (Docker build/startup regressions, auth cookie redirects, cache revalidation staleness, mobile layout breakage).
- **Zero Recurring API Cost & Minimal Flakiness:** CI must stay free (`$0`), deterministic, and fast on GitHub Actions without calling paid external Vision APIs or maintaining brittle pixel snapshots.
- **Preserve Pure Node Vitest Speed (`ADR 0003`):** Never reintroduce `jsdom` or mock-heavy DOM emulation into Vitest.
- **Scale-Appropriate Scope:** Design for a ~10-member private coordination app running on Dokploy (`ADR 0010`), not a high-concurrency public SaaS.

## Considered Options

1. **Option 1: Keep Vitest Node-Only + Manual Verification**
   - _Pros:_ Zero additional CI time or test tooling.
   - _Cons:_ Leaves `Dockerfile` builds, `/uploads/[...path]` runtime serving, `proxy.ts` redirects, client modal/form interactions, and responsive layouts completely unguarded.
2. **Option 2: Exhaustive Enterprise Suite (Playwright Full Matrix + Visual Diffs + Live LLM OCR + `k6` Load Tests)**
   - _Pros:_ Broad theoretical coverage.
   - _Cons:_ High maintenance and runtime cost; OS font rendering differences break visual diffs; live LLM Vision calls incur token cost and non-deterministic failures; load testing solves concurrency problems that don't exist at 10 users.
3. **Option 3: Targeted 4-Layer Pyramid with Explicit Exclusions (Selected)**
   - **Layer 1 (Existing — Fast Core):** Vitest (`environment: "node"`) unit, PostgreSQL service-container integration, `renderToStaticMarkup`, and OpenAPI contract tests + `npm run check:all`.
   - **Layer 2 (`#E.3` — Container Smoke):** CI parity (`Node 24`, `postgres:17-alpine`) + `docker compose -f docker-compose.prod.yml` build, `migrator`, healthcheck, and HTTP `/auth/login` + `/uploads/` smoke test.
   - **Layer 3 (`#E.4` — Lean Browser E2E):** Small Playwright smoke suite capped at **5–8 core user journeys** against `next start` + PostgreSQL (login/invite, quiz + flyer upload, RSVP queue, `EditQuizDialog` + lockdown, admin role guard, feedback screenshot).
   - **Layer 4 (`#E.5` — A11y & Viewport Checks):** Automated `@axe-core/playwright` and horizontal-overflow assertions inside existing Playwright flows across portrait mobile, landscape, and tablet viewports.
   - **Explicitly Excluded / Rejected at Current Scale:**
     - **Visual Screenshot Regression (`toHaveScreenshot`):** Rejected due to cross-OS font rendering churn and high maintenance for small UI tweaks.
     - **Live AI Vision OCR CI Tests (Gemini/OpenAI):** Rejected due to recurring API token costs, secret exposure in PRs, and non-deterministic LLM responses; keep parser and client QR tests deterministic offline.
     - **Load / Stress Testing (`k6` / Artillery):** Rejected because ~10 active members do not generate sustained load, and burst RSVP race conditions are already covered by PostgreSQL `SELECT ... FOR UPDATE` concurrency tests in Vitest.

## Decision Outcome

We chose **Option 3 (Targeted 4-Layer Pyramid with Explicit Exclusions)** because it closes the exact gaps where manual testing and production regressions occur (Docker builds, browser/cookie flows, mobile viewports) at `$0` recurring cost while explicitly keeping low-ROI test layers out of the backlog.

## Consequences

- **Positive:**
  - Every Dokploy container build and migration path is verified in CI before deploy (`#E.3`).
  - Core interactive user flows and `proxy.ts` redirects gain automated browser regression coverage (`#E.4`, `#E.5`) without polluting Vitest with `jsdom`.
  - Clear rejection criteria prevent future bloat from visual snapshot diffing, live LLM CI calls, or unnecessary load-test harnesses.
- **Negative / Trade-offs:**
  - Adds ~2–5 minutes of CI execution time once Docker smoke and Playwright jobs are enabled (mitigable by scoping Docker smoke checks to `main` or container-file changes).
  - Visual polish and AI Vision prompt quality remain verified manually during feature development.
- **Invariants Introduced:**
  - Vitest MUST remain `environment: "node"` without `jsdom` or `@testing-library/react` (`ADR 0003`); browser tests belong strictly in Playwright (`#E.4`).
  - Playwright suites must stay focused on high-signal smoke journeys (target 5–8 flows) rather than duplicating unit/service matrix permutations already tested in Vitest.
  - Re-evaluate excluded layers only if user scale grows beyond a single team/small club or visual regressions become frequent.

## Validation & Confirmation

- Roadmap items `#E.3`, `#E.4`, and `#E.5` tracked in `docs/roadmap.md` with ROI-aligned priority; excluded low-ROI layers recorded in `docs/superpowers/feedback/archive-retired-items.md`.
- Each adopted layer (`#E.3`–`#E.5`) will be validated in `.github/workflows/ci.yml` upon implementation (with `ADR 0005` amended when CI moves to `Node 24` / `postgres:17-alpine`).

> **Amendment (2026-12-12):** Layer 1 (Fast Core) was extended in `v2.14.0` (`#E.8`) with `@vitest/coverage-v8` (`npm run test:coverage`, emitting `coverage/lcov.info` with calibrated thresholds in `vitest.config.ts`) while keeping Vitest strictly in `environment: "node"` without `jsdom` or `@testing-library/react`. App Router SSR entrypoints (`page`, `layout`, `loading`, `error`, `not-found`) and `src/instrumentation.ts` are excluded from unit coverage thresholds and mirrored in `sonar-project.properties` (`sonar.coverage.exclusions`) so Layer 2 (`docker-smoke`) and Layer 3 (`#E.4` Playwright) own their verification — see [ADR 0015](0015-hybrid-eslint-coverage-and-sonarcloud-ci.md).

> **Amendment (2026-12-12 — `v2.15.0` Layer 3 Starter & Layer 4 Activation, `#E.4` Lite & `#E.5`):**
>
> - **Layer 3 Starter (`#E.4` Lite):** Activated `@playwright/test` (`playwright.config.ts`, `npm run test:e2e`) running Chromium against `next start -p 3100` and an isolated PostgreSQL `schema=e2e` schema (`tests/e2e-browser/helpers/e2eDb.ts`, `helpers/authFlow.ts`) with core journeys `auth-routing.spec.ts` (`src/proxy.ts` redirects, PIN login, `/admin` role guard) and `quiz-rsvp-edit.spec.ts` (RSVP toggle + `EditQuizDialog` persistence across reloads). Fixed `src/lib/requestUrl.ts` (`getRequestOrigin()` / `getAppOriginFromHeaders()`) so `x-forwarded-proto`-absent loopback requests (`127.0.0.1`, `localhost`, `[::1]`) or HTTP `APP_URL` resolve `http` rather than `https` under `NODE_ENV=production`. Remaining `#E.4` journeys (`invite claim`, `flyer upload`, `reserve promotion`, `feedback screenshot`) remain tracked in `docs/roadmap.md`.
> - **Layer 4 Activation (`#E.5`):** Activated `@axe-core/playwright` (`tests/e2e-browser/a11y-viewports.spec.ts`) enforcing zero WCAG 2.0/2.1 A/AA violations and zero horizontal overflow (`scrollWidth <= innerWidth`) across mobile portrait (`390×844`), mobile landscape (`844×390`), and tablet (`768×1024`) viewports on `/auth/login`, `/quizzes`, `/quizzes/[id]`, and `/admin` (completing `#E.5`, archived in `docs/superpowers/feedback/archive-v2.15.0-completed.md`).
> - **Isolation & CI Integration:** `vitest.config.ts` excludes `tests/e2e-browser/**` so Vitest remains strictly `environment: "node"`, and `.github/workflows/ci.yml` executes the blocking `e2e` job (`needs: validate`, `postgres:17-alpine`, `schema=e2e` — see [ADR 0005](0005-ci-postgresql-service-container.md)).
