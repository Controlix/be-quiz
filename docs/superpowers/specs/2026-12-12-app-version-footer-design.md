# Design Document: App Version Footer (`vX.Y.Z`)

- **Date:** 2026-12-12
- **Status:** Approved (Ready for Implementation Planning)
- **Author:** Team & AI Agent
- **Related ADRs:**
  - [ADR 0004: Code Quality and Security Tooling](../../adr/0004-code-quality-and-security-tooling.md)
  - [ADR 0010: Dokploy Docker Primary Hosting](../../adr/0010-dokploy-docker-primary-hosting.md)
  - [ADR 0011: Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)

---

## 1. Intent & Work Size

**Work Size:** Small change (`src/components/AppFooter.tsx`, `src/app/layout.tsx`, `tests/components/AppFooter.test.tsx`).

To verify at a glance which version is live on `be-quiz.marcbogaerts.be` or in local/PWA sessions, display the current `package.json` version (`vX.Y.Z`) as a subtle, muted footer across all screens inside `RootLayout`.

---

## 2. Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - Derive the displayed version automatically from `package.json#version` (single source of truth, updated on every release via `documenting-feature-release`), bundled at compile time so it works identically in `next dev`, Vitest, and `next build` (`output: "standalone"` in Docker).
  - Render `<AppFooter />` inside `RootLayout`'s `<main>` container below `{children}` with `mt-auto px-4 pb-6 pt-2 text-center text-[11px] text-slate-400` (omitting `border-t` so no hairline crosses behind the bottom-right floating `FeedbackWidget` pill, and using `mt-auto` so it stays pinned to the bottom even on routes without `flex-1`).
- **Non-Goals:**
  - No Git SHA lookup, runtime `fs.readFileSync("package.json")`, or new environment variables (`process.env`).
  - No changelog modal or clickable version link.
- **Anti-Goals:**
  - Zero new npm dependencies.
  - No hardcoded duplicate version string outside `package.json`.

---

## 3. Approaches Considered

1. **Approach 1: `<AppFooter />` importing `package.json#version` directly _(Selected)_**
   - `tsconfig.json` already enables `resolveJsonModule: true`. Importing `package.json` in `src/components/AppFooter.tsx` inlines `version` into the Next.js standalone server bundle at build time without touching `next.config.ts` or introducing `process.env` keys, and lets `tests/components/AppFooter.test.tsx` test both `<AppFooter />` and `RootLayout` directly via `renderToStaticMarkup`.
2. **Approach 2: `NEXT_PUBLIC_APP_VERSION` in `next.config.ts` _(Rejected)_**
   - Adds unnecessary `env` wiring when `RootLayout` / `AppFooter` renders on the server and `resolveJsonModule` already works cleanly.
3. **Approach 3: Runtime `fs.readFileSync("package.json")` _(Rejected)_**
   - Fragile in Next.js standalone / serverless output traces and unnecessary filesystem I/O.

---

## 4. ADR Compliance

- **ADR 0004 & ADR 0010:** Zero new dependencies, zero `process.env` additions, works inside `output: "standalone"` Docker runner (`Dockerfile`).
- **ADR 0011:** Verified in Vitest (`environment: "node"`) via `renderToStaticMarkup` in `tests/components/AppFooter.test.tsx`.
- **New-ADR Trigger Check:** No new runtime dependency, no security/auth/deployment/testing invariant change, no lasting architectural trade-off. **No new ADR required.**

---

## 5. Review Focus & Testing Strategy

1. **`AppFooter` Rendering (`tests/components/AppFooter.test.tsx`):**
   - `renderToStaticMarkup(<AppFooter />)` renders `<footer`, `v${pkg.version}`, and matches `/v\d+\.\d+\.\d+/`.
2. **`RootLayout` Integration (`tests/components/AppFooter.test.tsx`):**
   - `renderToStaticMarkup(await RootLayout({ children: <div>Test</div> }))` (with `getSessionMember` mocked cleanly) renders `<footer` with `v${pkg.version}` alongside the child content.
3. **Static Gates:**
   - `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
