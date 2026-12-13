# Archive: v2.17.0 Completed Responsive Tablet, Landscape & Desktop Layout (`#F.6`)

- **Release Version:** `v2.17.0`
- **Release Date:** 2026-12-13
- **Focus:** App-Wide Responsive Design Across Phone Portrait, Phone Landscape, Tablet, and Desktop (`#F.6`), Multi-Viewport Playwright Geometry & WCAG A/AA Verification

---

## Completed Items

### #F.6 Responsive Tablet & Smartphone Rotation Layout Optimization

- **Original Backlog Item:** Section F, Item 6 (`#F.6`)
- **Status:** Completed in `v2.17.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-13-responsive-layout-design.md`](../specs/2026-12-13-responsive-layout-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-13-responsive-layout.md`](../plans/2026-12-13-responsive-layout.md)
  - Cost Ledger: [`docs/superpowers/audit/implementation-costs.md`](../audit/implementation-costs.md)
- **Changes Delivered:**
  - **Progressive App Shell & Short-Landscape Variant (`src/app/layout.tsx`, `src/app/globals.css`, `.prettierrc.json`):** Expanded `<main>` from `max-w-md` to `w-full sm:max-w-2xl sm:border-x sm:border-slate-200 md:max-w-4xl lg:max-w-6xl`, added `@custom-variant landscape-short (@media (orientation: landscape) and (max-height: 500px));`, and configured `"tailwindStylesheet": "./src/app/globals.css"` for deterministic Prettier Tailwind sorting.
  - **Dashboard Z-Pattern Grid (`src/components/QuizzesDashboard.tsx`, `src/components/QuizCard.tsx`, `src/components/TimelineTabs.tsx`):** Preserved full-width `In Beraad / Gepland / Archief` tabs (`w-full`) above a `1` → `2` (`sm:`) → `3` (`lg:`) column row-major Z-pattern grid with equal-height cards (`min-w-0`, grouped upper card content, `flex-wrap` footer) and centered empty states outside the grid.
  - **Quiz Detail Split-View (`src/components/QuizDetailClient.tsx`, `src/components/RsvpControl.tsx`, `src/components/TeamLineup.tsx`, `src/components/QuizRatingWidget.tsx`):** Used `contents md:block` column wrappers and `order-1..7 md:order-none` so `<768px` keeps exact phone portrait order while `md:`+ splits cleanly into two independent columns without phantom gaps, paired with `landscape-short` banner compaction.
  - **Responsive Forms, Admin & Auth (`src/components/QuizEntryForm.tsx`, `src/components/EditQuizClient.tsx`, `src/app/admin/page.tsx`, `src/components/MemberRosterClient.tsx`, `src/components/AdminFeedbackClient.tsx`, `src/app/admin/settings/page.tsx`, `src/app/auth/login/page.tsx`, `src/app/auth/set-pin/page.tsx`):** Added 2-col flyer/form split on `/quizzes/new`, `max-w-2xl` / `max-w-xl` caps on edit/settings, `md:grid-cols-2 lg:grid-cols-3` admin hub, 2-col member management split, 2-col equal-height feedback grid, and `landscape-short` auth hero spacing.
  - **WCAG 2.0/2.1 AA Contrast Fixes (`src/app/quizzes/new/page.tsx`, `src/components/QuizMetadataFields.tsx`, `src/components/EditQuizClient.tsx`, `src/components/MemberRosterClient.tsx`, `src/app/admin/feedback/page.tsx`, `src/components/AdminFeedbackClient.tsx`):** Strengthened low-contrast muted text and `bg-red-50` / `bg-rose-50` / `bg-emerald-600` controls uncovered across the expanded 9-route `@axe-core/playwright` audit.
  - **Verification (`tests/components/ResponsiveLayout.test.tsx`, `tests/e2e-browser/a11y-viewports.spec.ts`, `tests/e2e-browser/helpers/e2eDb.ts`):** Verified `npm run check:all` (102 Vitest files / 440 tests, `typecheck`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) and `npm run test:e2e` (15/15 Playwright tests across `390×844`, `844×390`, `768×1024`, and `1280×800` on 9 routes).
