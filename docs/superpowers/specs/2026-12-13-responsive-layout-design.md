# Design Document: App-Wide Responsive Tablet, Landscape & Desktop Layout (`#F.6`)

- **Date:** 2026-12-13
- **Status:** Approved (Ready for Implementation Planning)
- **Author:** Marc & AI Agent
- **Roadmap Reference:** `#F.6` (`docs/roadmap.md`)
- **Related ADRs:**
  - [ADR 0001: Use Next.js App Router and Server Actions](../../adr/0001-use-nextjs-and-server-actions.md)
  - [ADR 0003: Single Source of Truth for Client State](../../adr/0003-single-source-of-truth-for-client-state.md)
  - [ADR 0011: Multi-Layer Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)
  - [ADR 0015: Hybrid ESLint Coverage & SonarCloud CI](../../adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md)

---

## 1. Intent & Work Size

**Work Size:** Project (App-wide responsive layout upgrade spanning `src/app/layout.tsx`, `src/app/globals.css`, dashboard, quiz detail, quiz entry/edit, admin views, auth compact landscape tuning, component render tests, and Playwright multi-viewport geometry/a11y checks).

Currently, `RootLayout` (`src/app/layout.tsx`) constrains `<main>` to `max-w-md` (`448px`), forcing every route into a single narrow mobile column even on rotated smartphones (`640px–896px` wide), tablets (`768px–1024px`), and desktop screens (`1280px+`). Meanwhile, rotated smartphones have short vertical viewports (`~390px` tall) where tall banners and stacked headers push primary content below the fold.

This design delivers a **real responsive layout across every route in the app** while keeping **phone portrait (`<640px`) visually and functionally unchanged**.

---

## 2. Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - Preserve the existing phone portrait (`<640px`) single-column layout and thumb-friendly interaction model untouched.
  - Expand `<main>` progressively across `sm:`, `md:`, and `lg:` breakpoints so wider viewports use available horizontal space naturally without stretched inputs or awkward margins.
  - Preserve the **In Beraad / Gepland / Archief** tabs (`TimelineTabs`) on every viewport and render quiz cards in **Z-pattern row-major order** (left-to-right across each row, keeping chronological sort order) with equal-height row alignment.
  - Provide a side-by-side split-view on `/quizzes/[id]` starting at `md:` (`768px+`), pairing event info & actions on the left with personal RSVP & `TeamLineup` on the right.
  - Give `/quizzes/new`, `/admin`, `/admin/members`, `/admin/feedback`, `/quizzes/[id]/edit`, and `/admin/settings` purposeful responsive layouts (multi-column grids or comfortably capped centered forms).
  - Optimize short landscape viewports (rotated smartphones, `orientation: landscape` and `max-height: 500px`) so headers, flyers, and login hero blocks stay compact without hiding content.
  - Maintain zero horizontal overflow (`scrollWidth <= innerWidth`) and zero WCAG 2.0/2.1 A/AA violations across mobile portrait, mobile landscape, tablet, and desktop.
- **Non-Goals:**
  - No global persistent top navigation bar replacing per-page back-link headers (preserves existing PWA/mobile navigation model).
  - No changes to domain services, Prisma schema, Server Actions, `rsvpReducer` state logic, or capability flags.
  - No changes to `FeedbackWidget` modal architecture or `AppFooter` version derivation.
- **Anti-Goals:**
  - Zero new npm dependencies.
  - No column-major (inverse-N) card ordering that buries soonest/newest quizzes below the fold.
  - No `jsdom` or `@testing-library/react` in Vitest (`ADR 0003`, `ADR 0011`).

---

## 3. Approaches Considered

1. **Approach A: App-Wide Adaptive Shell & Per-Route Responsive Grids _(Selected)_**
   - Expands `<main>` in `src/app/layout.tsx` progressively up to `max-w-6xl`, while each route defines its own responsive grid or comfortable form cap (`max-w-sm` / `max-w-xl` / `max-w-2xl`).
   - _Pros:_ Delivers a cohesive responsive design across every screen (dashboard, quiz detail, quiz creation, admin hub, members, feedback, auth) with zero domain-logic risk and minimal disruption to existing headers and tests.
   - _Cons:_ Touches ~10 UI route/component files across the app.
2. **Approach B: Dashboard & Detail Split Only (Narrow Strips Elsewhere) _(Rejected)_**
   - Expands only `/quizzes` and `/quizzes/[id]`, leaving `/quizzes/new` and `/admin/*` as narrow `448px` strips floating in wide space.
   - _Rejected because:_ Fails to deliver a true app-wide responsive design on tablets and desktops.
3. **Approach C: Full-Bleed Shell with Shared Global Top Navigation Bar _(Rejected)_**
   - Removes the centered shell on wider screens and moves per-page navigation into a shared auth-aware top bar in `RootLayout`.
   - _Rejected because:_ Alters mobile/PWA navigation identity, couples `RootLayout` to route-aware navigation state, and expands test/selector churn without UX benefit.

---

## 4. Detailed Responsive Architecture

### 4.1 Breakpoint Model & Root Shell (`src/app/layout.tsx`, `src/app/globals.css`)

Tailwind CSS v4 default width breakpoints govern horizontal layout transitions:

| Viewport Tier                               | Width / Media Condition                            | Example Devices        | Layout Behavior                                                                                                                                                 |
| :------------------------------------------ | :------------------------------------------------- | :--------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phone Portrait**                          | `< 640px` (base)                                   | `390×844`              | Unchanged single-column full-width layout (`w-full`).                                                                                                           |
| **Phone Landscape / Small Tablet**          | `sm:` (`>= 640px`)                                 | `667×375`, `844×390`   | 2-column dashboard card grid; compact headers & forms.                                                                                                          |
| **Tablet Portrait / Large Landscape Phone** | `md:` (`>= 768px`)                                 | `768×1024`, `844×390`  | 2-column dashboard; split-view on `/quizzes/[id]`, `/quizzes/new`, `/admin/*`.                                                                                  |
| **Tablet Landscape & Desktop**              | `lg:` (`>= 1024px`)                                | `1024×768`, `1280×800` | 3-column dashboard & admin hub; generous split-view inside `max-w-6xl`.                                                                                         |
| **Short Landscape Height**                  | `(orientation: landscape) and (max-height: 500px)` | `844×390`              | Custom Tailwind v4 variant (`@custom-variant landscape-short`) in `src/app/globals.css` compacts vertical padding, flyer banner height, and login hero spacing. |

- **`RootLayout` (`src/app/layout.tsx`) & `.prettierrc.json`:**
  - Change `<main>` width constraint from `max-w-md` to `w-full sm:max-w-2xl md:max-w-4xl lg:max-w-6xl` while keeping `relative flex min-h-screen flex-col bg-white shadow-sm sm:border-x sm:border-slate-200`. (Using `sm:border-x` avoids 2px side borders crowding narrow portrait screens while framing the sheet cleanly on wider viewports.)
  - Add `@custom-variant landscape-short (@media (orientation: landscape) and (max-height: 500px));` to `src/app/globals.css`, and configure `"tailwindStylesheet": "./src/app/globals.css"` in `.prettierrc.json` so `prettier-plugin-tailwindcss` sorts `landscape-short:*` deterministically.
  - `<AppFooter />` remains pinned at the bottom (`mt-auto`) and `<FeedbackWidget />` remains fixed (`right-5 bottom-5 z-40`), with page wrappers keeping `pb-20` (or `landscape-short:pb-16`) so the floating pill never covers bottom actions.

### 4.2 Dashboard (`/quizzes`, `QuizzesDashboard.tsx`, `QuizCard.tsx`, `TimelineTabs.tsx`)

- **Header (`QuizzesDashboard.tsx`):**
  - Keeps `teamName`, `"Jullie kwisagenda"`, `Beheer` (admin only), `Nieuwe Quiz`, and `Afmelden`.
  - Uses `flex flex-wrap items-center justify-between gap-3 pt-2 landscape-short:mb-2 landscape-short:pt-0`, `min-w-0` + `truncate` on the `<h1>` team title block, and `shrink-0` on the header icon and action button group so long team names truncate cleanly on `390px` portrait without pushing buttons off-screen, while wider viewports display the full header cleanly on one row.
- **`TimelineTabs` (`TimelineTabs.tsx`):**
  - Remains visible on **all** viewports directly below the header (`In Beraad (n)`, `Gepland (n)`, `Archief (n)`).
  - Spans full container width (`w-full`, `mb-4 landscape-short:mb-3`) so the three equal `flex-1` tabs align flush with the dashboard header above and the multi-column card grid below.
- **Quiz Card Grid (`QuizzesDashboard.tsx` -> `DashboardQuizList` & `QuizCard.tsx`):**
  - `DashboardQuizList` wraps rendered cards in `<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">`.
  - Empty states (`initialQuizzes.length === 0` or `filteredQuizzes.length === 0`) remain rendered outside the grid and center cleanly inside the wider shell (`mx-auto max-w-md` for the empty illustration card).
  - **Z-Pattern Ordering:** Cards render in DOM order left-to-right across each row, preserving the existing sort (`startsAt` ascending for `IN_BERAAD` and `GEPLAND`, `startsAt` descending for `ARCHIEF`).
  - **`QuizCard.tsx`:** Replace `mb-3` on the card container with `<Link href={...} className="block h-full">` and `<div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md active:scale-[0.99]">`, wrapping the upper header + date/location metadata in a single `<div className="space-y-2">` container so only the bottom footer (`👥 X / Y` + payment status) anchors to the bottom of equal-height row cards without stretching middle elements. Add `min-w-0` on flex children holding `quiz.title` and `quiz.location` so long titles/locations never widen grid tracks.

### 4.3 Quiz Detail (`/quizzes/[id]`, `QuizDetailClient.tsx`, `TeamLineup.tsx`, `ActionToolbar.tsx`)

- **Top Navigation Bar:**
  - `flex flex-wrap items-center justify-between gap-2 mb-4 landscape-short:mb-2 pt-1` so `Overzicht`, `Bewerken`, `Admin`, and `Quiz Details` stay aligned without overflow on any screen width.
- **Responsive Split-View (`md:` / `768px+`) Preserving Portrait Order (Builder Call):**
  - Outer container uses `flex flex-col gap-4 md:grid md:grid-cols-12 md:items-start md:gap-6`.
  - Left and right column wrappers use `contents md:col-span-6 md:block md:space-y-4 lg:col-span-7` (left) and `contents md:col-span-6 md:block md:space-y-4 lg:col-span-5` (right), paired with mobile flex order classes (`order-1`..`order-7 md:order-none`) on direct blocks:
    - **Portrait (`<768px`) visual order** remains 100% unchanged: `1: Flyer Banner` -> `2: Meta Details` -> `3: QuizRatingWidget` -> `4: RsvpControl` -> `5: Guest/Enroll Buttons` -> `6: TeamLineup` -> `7: ActionToolbar`.
    - **Split-view (`md:` / `768px+`)** places independent stacked columns side-by-side without cross-column row-height gaps:
      - **Left Column (`md:col-span-6 lg:col-span-7`):** Flyer Banner (`max-h-64`, `landscape-short:max-h-36`; non-flyer banner `h-32 landscape-short:h-24`), Meta Details Card (`min-w-0 break-words` on location), `QuizRatingWidget` (when present), `ActionToolbar`.
      - **Right Column (`md:col-span-6 lg:col-span-5`):** `RsvpControl`, Guest & Admin Member Addition buttons (`+ Gast toevoegen`, `+ Teamlid toevoegen`), `TeamLineup` (Active lineup, Reserve list, Declined list).
  - **Root Margin Ownership (Builder Call):** Remove standalone root `mb-4` from `QuizRatingWidget.tsx`, `RsvpControl.tsx`, and `TeamLineup.tsx` (verified `QuizDetailClient.tsx` is their sole caller in `src/`), and remove `mb-4` from the Meta Details Card and Guest/Member button row in `QuizDetailClient.tsx`, so parent `gap-4` / `md:space-y-4` owns vertical spacing cleanly across both single-column and split-view modes. `TeamLineup` already preserves `min-w-0` on names and `shrink-0` on action buttons.

### 4.4 Quiz Entry & Edit (`/quizzes/new`, `/quizzes/[id]/edit`)

- **New Quiz (`src/app/quizzes/new/page.tsx`, `QuizEntryForm.tsx`, `QuizMetadataFields.tsx`):**
  - On `md:`+ (`768px+`), `QuizEntryForm` renders a 2-column split (`grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start md:gap-6`):
    - Left column (`md:col-span-5 space-y-4`): Scan/Manual mode tabs (when `vision` enabled) + `FlyerUploader` or Flyer preview card.
    - Right column (`md:col-span-7 space-y-4`): Error banner + Quiz Metadata form card.
  - **`QuizMetadataFields.tsx` (Builder Call):** Preserve its existing responsive field pairings (`grid-cols-2` for `Datum` + `Aanvangsuur` across all viewports, `flex-col gap-3 sm:flex-row` for `Locatie` + optional `teamSizeControl`, and `grid-cols-1 gap-3 sm:grid-cols-2` for `Inschrijf Email` + `Inschrijvingsgeld`). Because `EditQuizDialog.tsx` (`max-w-md`) also reuses `QuizMetadataFields`, keeping `sm:grid-cols-2` avoids squeezing the `€` + `/ ploeg | / persoon` toggle inside the dialog while adapting cleanly inside `/quizzes/new`.
- **Edit Quiz Settings (`src/components/EditQuizClient.tsx`):**
  - Wrap the settings card in `mx-auto w-full max-w-2xl` inside the page container so controls and confirmation buttons keep a focused, scannable line length on desktops while filling tablets cleanly.

### 4.5 Admin Routes (`/admin`, `/admin/members`, `/admin/feedback`, `/admin/settings`)

- **Admin Hub (`src/app/admin/page.tsx`):**
  - Navigation cards container switches from `space-y-3` to `grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 md:gap-4`, with each `<Link>` card using `h-full` and `min-w-0` / `flex-wrap gap-2` on card header badges so cards align cleanly across rows without badge crowding.
- **Members Management (`src/components/MemberRosterClient.tsx`):**
  - Switches to a 2-column split on `md:`+ (`grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start md:gap-6`):
    - Left column (`md:col-span-5 space-y-4`): `"Nieuwe Vriend Toevoegen"` card + optional `"Persoonlijke PIN reset-link"` alert card.
    - Right column (`md:col-span-7 space-y-4`): `"Beheerders"` card + `"Leden"` card, adding `flex-wrap gap-2` and `min-w-0` on both section header rows and individual member rows so long names + role/PIN buttons never overflow.
- **Feedback Inbox (`src/components/AdminFeedbackClient.tsx`):**
  - Status filter tabs and category filter chips span full width (`w-full`) above the feedback section so filter controls align flush with the grid below. When `filtered.length === 0`, render the empty state outside the grid (matching `DashboardQuizList`); otherwise render a responsive grid (`grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4`) with equal-height feedback cards (`flex h-full flex-col justify-between`), wrapping top metadata/message/screenshot/diagnostics in a `<div className="space-y-3">` so only the bottom action toolbar pins to the card bottom.
- **Team Settings (`src/app/admin/settings/page.tsx`):**
  - Wrap `<TeamSettingsClient />` in `mx-auto w-full max-w-xl` so the single-input form never stretches across a wide desktop container.

### 4.6 Auth Routes (`/auth/login`, `/auth/set-pin`)

- Already centered with `mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-6`.
- Add `landscape-short:py-3` and compact hero icon spacing (`landscape-short:mb-3 landscape-short:h-12 landscape-short:w-12`) so rotated smartphone users (`844×390`) see both the team title and the member/PIN controls comfortably without vertical crowding.

---

## 5. ADR Compliance

- **ADR 0001 (Next.js App Router & Server Actions):** Preserved. Only layout/presentation JSX and Tailwind styling are modified; Server Components and Server Actions remain untouched.
- **ADR 0003 (Single Source of Truth for Client State):** Preserved. `rsvpReducer` and pure state derivations in `QuizDetailClient` remain unmodified.
- **ADR 0011 & ADR 0015 (Multi-Layer Testing & Coverage):** Preserved. Vitest remains strictly `environment: "node"` using `renderToStaticMarkup` (zero `jsdom`), while Playwright + `@axe-core/playwright` owns real viewport geometry, horizontal overflow, and WCAG 2.0/2.1 A/AA verification.
- **New-ADR Trigger Check:** No new runtime dependency, no change to security/auth/deployment/testing invariants, and no cross-cutting architectural trade-off beyond standard Tailwind CSS responsive utilities. **No new ADR is required.**

---

## 6. Review Focus & Testing Strategy (1:1 Traceability)

Every architectural requirement maps directly to an automated verification gate:

1. **Vitest `renderToStaticMarkup` Layout & Grid Contracts (`environment: "node"`):**
   - `tests/components/ResponsiveLayout.test.tsx` (new) + existing component suites (`AppFooter.test.tsx`, `QuizzesDashboardOrdering.test.tsx`, `QuizzesDashboardHeader.test.tsx`, `QuizDetailFlyer.test.tsx`):
     - Verify `RootLayout` renders progressive max-width shell classes (`sm:max-w-2xl`, `md:max-w-4xl`, `lg:max-w-6xl`) without `max-w-md` locking `<main>`, while preserving `<AppFooter />` and zoomable viewport metadata.
     - Verify `QuizzesDashboard` renders `TimelineTabs` ("In Beraad", "Gepland", "Archief") above the responsive Z-pattern grid (`sm:grid-cols-2`, `lg:grid-cols-3`) and `QuizCard` renders `h-full` equal-height card markup while preserving chronological sort order.
     - Verify `QuizDetailClient` renders the `md:grid-cols-12` split-view container (`contents md:block` column wrappers + portrait `order-*` classes) housing both the flyer/metadata/toolbar column and the RSVP/`TeamLineup` column, with `RsvpControl`, `TeamLineup`, and `QuizRatingWidget` free of root `mb-4`.
     - Verify `QuizEntryForm`, `EditQuizClient`, `MemberRosterClient`, `AdminFeedbackClient`, and `AdminHomePage` (mocking `@/lib/auth` and `@/lib/db` cleanly as in `AppFooter.test.tsx`) render their responsive multi-column or capped containers without breaking existing form labels or action triggers.
2. **Playwright Real-Browser Multi-Viewport Geometry, Overflow & WCAG A/AA (`tests/e2e-browser/a11y-viewports.spec.ts`):**
   - Extend `tests/e2e-browser/helpers/e2eDb.ts` (keeping `seedE2eState()` backward-compatible for `auth-routing.spec.ts` and `quiz-rsvp-edit.spec.ts`, adding an optional `quizCount` parameter or `seedMultiQuizE2eState()` helper seeding 4 `IN_BERAAD` quizzes in chronological order).
   - Expand `VIEWPORTS` to 4 viewports:
     - `mobile-portrait` (`390×844`)
     - `mobile-landscape` (`844×390`)
     - `tablet` (`768×1024`)
     - `desktop` (`1280×800`)
   - Expand route coverage across all 4 viewports to `/auth/login`, `/quizzes`, `/quizzes/[id]`, `/quizzes/new`, `/quizzes/[id]/edit`, `/admin`, `/admin/members`, `/admin/feedback`, `/admin/settings` (plus `/auth/set-pin` or `SetPinPage` layout check via invite/reset flow if unauthenticated, or `ResponsiveLayout.test.tsx`):
     - Assert `scrollWidth <= innerWidth` (zero horizontal overflow) on every route × viewport.
     - Assert zero `@axe-core/playwright` WCAG 2.0/2.1 A/AA violations on every route × viewport.
   - Add explicit bounding-box layout assertions in Playwright verifying:
     - **Phone portrait (`390×844`):** dashboard cards stack vertically (`y` increases, single column); `/quizzes/[id]` lineup sits below metadata/flyer and above `ActionToolbar`.
     - **Tablet (`768×1024`):** 4 seeded quizzes on `/quizzes` render side-by-side in 2 columns (card 2 shares row `y` with card 1, `x2 > x1`, Z-pattern row 2 below row 1); `/quizzes/[id]` renders metadata/flyer and `TeamLineup` side-by-side (`lineupBox.x > metaBox.x`).
     - **Desktop (`1280×800`):** 4 seeded quizzes on `/quizzes` render 3 columns across row 1 (`x1 < x2 < x3` at matching row `y`, card 4 starts row 2 below row 1); `/quizzes/[id]` renders side-by-side split-view.
3. **Full Quality & Static Gates:**
   - `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) and `npm run test:e2e`.
