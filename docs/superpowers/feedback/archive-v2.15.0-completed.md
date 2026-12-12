# Archive: v2.15.0 Completed Playwright A11y & Viewport Overflow Checks (+ E2E Starter)

- **Release Version:** `v2.15.0`
- **Release Date:** 2026-12-12
- **Focus:** Playwright E2E Browser Harness (`#E.4` Starter), Automated `@axe-core/playwright` WCAG 2.0/2.1 A/AA & Multi-Viewport Overflow Checks (`#E.5`), Loopback HTTP Fix (`requestUrl.ts`), and CI `e2e` Job

---

## Completed Items

### #E.5 Playwright Accessibility (`axe`) & Multi-Viewport Overflow Checks

- **Original Backlog Item:** Part 2, Section E, Item 3 (`#E.5`)
- **Status:** Completed in `v2.15.0`
- **Artifacts:**
  - Plan: [`docs/superpowers/plans/2026-12-12-playwright-e2e-and-axe.md`](../plans/2026-12-12-playwright-e2e-and-axe.md)
  - ADR Amendments: [`docs/adr/0005-ci-postgresql-service-container.md`](../../adr/0005-ci-postgresql-service-container.md) & [`docs/adr/0011-testing-strategy-and-scope-boundaries.md`](../../adr/0011-testing-strategy-and-scope-boundaries.md) (`2026-12-12` amendments)
- **Changes Delivered:**
  - **Playwright + Axe Harness (`playwright.config.ts`, `tests/e2e-browser/helpers/`, `vitest.config.ts`, `sonar-project.properties`):** Installed `@playwright/test@^1.66.0` and `@axe-core/playwright@^4.14.1`, configured Chromium on port `3100` against `next start` and an isolated `schema=e2e` PostgreSQL schema (`seedE2eState()` / `disconnectE2eDb()`), excluded `tests/e2e-browser/**` from Vitest so Vitest remains `environment: "node"` (`ADR 0003`, `ADR 0011`), and excluded `playwright-report/` & `test-results/` across Git, Prettier, Docker, ESLint, and SonarQube Cloud.
  - **Multi-Viewport Axe & Overflow Suite (`tests/e2e-browser/a11y-viewports.spec.ts`):** Verified zero `@axe-core/playwright` violations (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) and zero horizontal overflow (`scrollWidth <= innerWidth`) across mobile portrait (`390×844`), mobile landscape (`844×390`), and tablet (`768×1024`) on `/auth/login`, `/quizzes`, `/quizzes/[id]`, and `/admin`.
  - **Lean `#E.4` Starter Journeys & Loopback HTTP Fix (`src/lib/requestUrl.ts`, `tests/e2e-browser/auth-routing.spec.ts`, `tests/e2e-browser/quiz-rsvp-edit.spec.ts`):** Fixed `getRequestOrigin()` / `getAppOriginFromHeaders()` for `x-forwarded-proto`-absent loopback/HTTP requests under `NODE_ENV=production` (`tests/lib/requestUrl.test.ts`), and shipped core browser journeys for `src/proxy.ts` redirects + PIN login + `/admin` role guard and `/quizzes/[id]` RSVP toggling + `EditQuizDialog` persistence (remaining `#E.4` journeys stay open in `docs/roadmap.md`).
  - **Root-Cause WCAG 2.0/2.1 AA Fixes (`src/app/layout.tsx`, `src/components/`, `src/app/admin/page.tsx`):** Removed `maximumScale: 1, userScalable: false` from `RootLayout` (`tests/components/AppFooter.test.tsx`) and upgraded low-contrast `text-slate-400` labels and white-text `-500`/`-600` badges/CTAs to WCAG 2 AA compliant shades (`AppFooter`, `QuizCard`, `QuizDetailClient`, `TeamLineup`, `QuizzesDashboard`, `ActionToolbar`, `AlertDialog`, `/admin`).
  - **Blocking CI `e2e` Job (`.github/workflows/ci.yml`):** Added `Playwright E2E & Axe Smoke` (`needs: validate`, `postgres:17-alpine`, Node `24`, `schema=e2e`, cached Chromium + unconditional `install-deps chromium`, `./node_modules/.bin/next build`, `npm run test:e2e`, zero `npx`).
