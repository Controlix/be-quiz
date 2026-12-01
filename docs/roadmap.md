# Pub Quiz App (BE-Quiz) — Roadmap & Feature Backlog

**Current App Version:** `v2.9.0` (Dokploy Container Readiness & Parallel Production Deployment)  
This document is the **single source of truth for active and planned roadmap items**. For past releases and completed milestone notes, see [CHANGELOG.md](../CHANGELOG.md) and [Feedback Archives](superpowers/feedback/).

---

## Guiding Principle: Mobile Player Experience vs. Desktop Admin Back-Office

- **Flyer Upload (Core Web App Feature):**
  - Flyer upload (AI Vision scanning, drag-and-drop, clipboard paste, and mobile camera/gallery upload) is and remains a core, first-class feature in the web application on both mobile and desktop.
- **Mobile Focus (Team Players):**
  - The mobile web experience is optimized for fast, thumb-friendly interaction for quiz team members.
  - Core actions: viewing upcoming quizzes, RSVPing (_"Ik doe mee"_ / _"Ik pas"_), seeing team lineups & reserves, quick WhatsApp sharing, 1-tap native calendar sync, snapping/uploading flyers, and a simple floating feedback submission tool.
  - Keeps the mobile UI lightweight, clean, and distraction-free without complex administrative overhead.
- **Desktop Focus (Admin & Back-Office):**
  - Heavy administrative tasks are naturally suited for a desktop browser with keyboard and larger screen space.
  - Desktop actions: detailed quiz entry and editing, bulk flyer upload analysis, member roster management & role assignments, reviewing user-submitted feedback and screenshots, and configuring shared team calendars or settings.

---

## Prioritized Backlog by Business & Operational Value

To maximize development impact, enforce uncompromising architectural quality, and protect service stability, backlog items across Part 1 and Part 2 are ranked from highest to lowest value based on the following explicit criteria hierarchy:

1. **Operational Risk, Infrastructure & Storage Limits:** Preventing deployment failures, service outages, and platform quota exhaustion (active quota risk currently mitigated via Vercel retention settings and manual deployment pruning).
2. **Code Quality, Security & Architectural Integrity:** Establishing automated guardrails, dead code elimination, whole-project static analysis (Knip), zero unauthenticated Server Action RPC endpoints, and preventing bundle bloat _before_ building new features.
3. **Core Admin & Real-World Team Workflow:** Eliminating high-friction administrative surgery (e.g., manual database edits for typos) and supporting game-night team logistics (venue navigation, registration reset).
4. **Data Integrity & Concurrency Safeguards:** Freezing lineups upon quiz start, avoiding duplicate event entries, and preventing double-booked player conflicts.
5. **Mobile Ergonomics & Admin Quality of Life:** Reducing recurring input friction (date/time pickers), responsive rotation/tablet layouts, and member soft-deletes.
6. **Dependency Hygiene & Tooling Automation:** Dependabot grouping configurations, confirmation dialogs, and automated housekeeping.
7. **Visual Polish & Speculative Features:** Aesthetic enhancements (branding, fractional stars, capacity icons) and features already handled naturally (WhatsApp carpooling).

### Value Ranking Summary

| Rank   | Item                                                                                                                        | Category           | Key Benefit                                                    |
| :----- | :-------------------------------------------------------------------------------------------------------------------------- | :----------------- | :------------------------------------------------------------- |
| **1**  | **[#3 Venue Maps Integration](#3-venue-maps-integration--navigation)**                                                      | Player Experience  | 1-tap route navigation on quiz night                           |
| **2**  | **[#6 Duplicate Quiz Detection](#6-duplicate-quiz-detection-on-entry)**                                                     | Data Hygiene       | Prevents split RSVPs and duplicate events                      |
| **3**  | **[#7 Quiz Schedule Conflict Indicator](#7-quiz-schedule--date-conflict-indicator)**                                        | Event Coordination | Ambient warning for overlapping events on the calendar         |
| **4**  | **[#15 Flexible Registration Channels](#15-flexible-quiz-registration-channels-website-forms-facebook--other)**             | Core Admin         | Supports website, form, Facebook & other signup methods        |
| **5**  | **[#B.2 Same-Day Member Conflict Warning](#b-teams--headcount)**                                                            | Team Operations    | Visual warning for double-booked players on registered quizzes |
| **6**  | **[#B.1 Multiple Teams per Quiz](#b-teams--headcount)**                                                                     | Team Operations    | Allows fielding 2 teams when 8 people sign up                  |
| **7**  | **[#9 Admin Unread Feedback Indicator](#9-admin-unread-feedback-indicator-badge--alert)**                                   | Core Admin         | Ambient badge ensures member bugs & feedback aren't missed     |
| **8**  | **[#5 Date & Time Input Picker](#5-date--time-input-flexibility-calendar-picker--time-selector)**                           | Admin Ergonomics   | Eliminates manual typing of dates/times on mobile              |
| **9**  | **[#13 Responsive Tablet & Rotation Layout](#13-responsive-tablet--smartphone-rotation-layout-optimization-pwa-landscape)** | UX / Responsive    | Optimizes screen usage on tablets and rotated smartphones      |
| **10** | **[#C.1 Secure PIN Storage Upgrade](#c-member-management--security)**                                                       | Security           | Replaces unsalted SHA-256 with salted/bcrypt hash              |
| **11** | **[#C.2 / C.3 Member Soft-Delete & Details](#c-member-management--security)**                                               | Admin Management   | Clean roster management without breaking history               |
| **12** | **[#A.2 Public Share Preview](#a-integrations--logistics)**                                                                 | Growth / Subbing   | Shareable preview link for WhatsApp group chats                |
| **13** | **[#4 WhatsApp Share for Invites](#4-whatsapp-share-for-member-invites)**                                                   | Admin Ergonomics   | 1-tap invite link sharing via WhatsApp                         |
| **14** | **[#E.1 Dependabot Grouping Config](#e-cicd--dependency-automation-infrastructure)**                                        | CI / CD            | Stops failing Prisma 7 / TS 7 Dependabot PRs                   |
| **15** | **[#C.4 Hard Delete with Confirmation](#c-member-management--security)**                                                    | Admin Utility      | Permanent removal of test/erroneous entries                    |
| **16** | **[#11 Custom Team Logo & Branding](#11-custom-team-logo-upload--header-branding)**                                         | Visual Polish      | Custom logo upload in settings & header                        |
| **17** | **[#10 Fractional Star Rating](#10-read-only-fractional-star-rating-component)**                                            | Visual Polish      | Clipped SVG decimal stars (Spec ready)                         |
| **18** | **[#2 Dynamic Capacity Icon](#2-dynamic-capacity-icon-for-player-count)**                                                   | Visual Polish      | Dynamic icon alongside player ratio                            |
| **19** | **[#14 Valid PWA App Icons](#14-valid-pwa-app-icons-icon-192png--icon-512png)**                                             | Visual Polish      | Replace 1x1 placeholder PNGs with real 192x192 / 512x512 icons |
| **20** | **[#12 Vercel Storage Optimization](#12-vercel-functions-storage--serverless-bundle-optimization)**                         | Infrastructure     | Serverless bundle & output tracing optimization (deferred)     |
| **21** | **[#A.1 Carpooling & Ride-Sharing](#a-integrations--logistics)**                                                            | Feature            | Complex; already handled organically in WhatsApp               |
| **22** | **[#D.1 Smart Historical Suggestion](#d-post-quiz-evaluation--historical-insights)**                                        | Insights           | Suggests past ratings on entry (Deferred)                      |

### Tier Breakdown

- **Tier 1: Core Admin & Real-World Team Workflow (Ranks 1–4)**
  - High-frequency friction reducers, registration workflows, and game-night navigation.
- **Tier 2: Team Operations & Data Integrity (Ranks 5–8)**
  - Safeguards for lineups, multiple team signups, scheduling collisions, and admin feedback visibility.
- **Tier 3: Core Mobile & Admin Quality of Life (Ranks 9–13)**
  - Major ergonomic, responsive layout, security, and team capacity upgrades that simplify season-long management.
- **Tier 4: Tooling Hygiene (Rank 14)**
  - Dependency automation (`Dependabot`) with straightforward configuration paths.
- **Tier 5: Visual Polish, Deferred Infrastructure & Speculative Features (Ranks 15–22)**
  - Aesthetic enhancements, non-urgent build optimizations (Vercel functions storage), or speculative features where existing habits already suffice.

---

## Part 1: Active Priorities & v1.1 Polish

### 2. Dynamic Capacity Icon for Player Count

- **Status:** `[ ] Open`
- **Feedback:** The static group icon (`👥`) doesn't give an immediate visual hint on whether a quiz is full or still seeking players.
- **Requirement:**
  - Dynamically update the icon displayed alongside the player ratio (`attending / max`, e.g. on quiz cards and headers):
    - **Full / Complete:** Display a full/complete indicator (e.g. `UserCheck` or checkmark badge).
    - **Open / Seeking:** Display an open/seeking indicator (e.g. `UserPlus` or `Users` with spots remaining).
- **Scope:** `QuizCard.tsx` and `TeamLineup.tsx`.

### 3. Venue Maps Integration & Navigation

- **Status:** `[ ] Open (Postponed / Needs Address vs. Nickname Spec)`
- **Feedback:** Users have to manually copy-paste the venue address into their navigation app.
- **Requirement:**
  - Tapping the venue/address on quiz cards or detail views opens Google Maps / Apple Maps / Waze with direct route navigation.
  - **Edge Case & Real-World Nuance:** Locations frequently use informal nicknames or private homes (e.g. _"Bij Peter thuis"_) rather than official street addresses or registered venues, which fail on blind Google Maps queries.
  - Requires a clear design decision on whether to support an optional dedicated address/maps URL field or detect addresses before rendering clickable navigation links.
- **Scope:** `QuizCard.tsx`, `QuizDetailClient.tsx`, quiz form / schema.

### 4. WhatsApp Share for Member Invites

- **Status:** `[ ] Open`
- **Feedback:** Copying invite links manually is tedious when onboarding friends via WhatsApp.
- **Requirement:** In `/admin/members` (when adding a member or viewing an active invite link), provide a direct 1-tap "Deel via WhatsApp" button that pre-fills a friendly greeting and their join link.
- **Scope:** `/admin/members` management screen.

### 5. Date & Time Input Flexibility (Calendar Picker & Time Selector)

- **Status:** `[ ] Open`
- **Feedback:** Typing dates manually in `DD/MM/YYYY` format can be slow on mobile.
- **Requirement:**
  - Support both typing the date directly and tapping a calendar icon/button to open an interactive visual date picker.
  - Provide an easy time selection mechanism alongside text entry (e.g. native time picker dropdown or quick preset buttons like `19:30`, `20:00`, `20:30`, `14:00`).
- **Scope:** `QuizEntryForm.tsx` and `EditQuizClient.tsx`.

### 6. Duplicate Quiz Detection on Entry

- **Status:** `[ ] Open`
- **Feedback:** Accidental duplicate quizzes can split RSVPs and cause confusion.
- **Requirement:** Warn the user when creating a quiz if another quiz already exists on the same date or at the same venue.
- **Scope:** `QuizEntryForm.tsx` and `quizService.ts`.

### 7. Quiz Schedule & Date Conflict Indicator

- **Status:** `[ ] Open`
- **Feedback:** Multiple quizzes can be entered on the same date (or overlapping times). Coordinators need immediate ambient awareness on the dashboard when scheduling collisions exist.
- **Requirement:**
  - Detect when two or more active quizzes share the same date.
  - Display a visible indicator or warning badge on affected quiz cards and detail views (e.g., _"⚠️ Datumconflict: 2 quizzen gepland op deze datum"_).
  - Provide a 1-tap view or link to inspect the conflicting quiz(zes).
- **Scope:** `QuizCard.tsx`, `QuizDetailClient.tsx`, `quizService.ts`.

### 9. Admin Unread Feedback Indicator (Badge & Alert)

- **Status:** `[ ] Open`
- **Feedback:** When teammates submit bug reports, glitches, or suggestions via the floating in-app feedback widget, administrators have no ambient notification and must manually navigate to `/admin/feedback` to discover them.
- **Requirement:**
  - Display an ambient unread count badge (e.g. amber or red counter pill) beside the "Beheer" navigation trigger and on `/admin` menu links whenever unreviewed feedback submissions exist.
  - Clear or update the badge count as feedback items are inspected or dismissed in `/admin/feedback`.
- **Scope:** `src/components/QuizzesDashboard.tsx`, `AdminFeedbackClient.tsx`, feedback domain queries.

### 10. Read-Only Fractional Star Rating Component

- **Status:** `[ ] Spec Ready: [docs/superpowers/specs/2026-11-15-fractional-star-rating-design.md](superpowers/specs/2026-11-15-fractional-star-rating-design.md)`
- **Feedback:** Aggregate post-quiz ratings calculate decimal scores (e.g. `4.35` / 5), but read-only star displays currently lack continuous decimal precision.
- **Requirement:**
  - Render arbitrary decimal ratings by layering a percentage-clipped foreground star over a full-width background star.
  - Pure SVG + Tailwind implementation avoiding dynamic JIT class compilation issues and SVG squishing.
  - Integrate into `QuizRatingWidget.tsx` (team score footer & visitor view) and `QuizCard.tsx`.
- **Scope:** `src/components/ReadOnlyStarRating.tsx`, `QuizRatingWidget.tsx`, `QuizCard.tsx`.

### 11. Custom Team Logo Upload & Header Branding

- **Status:** `[ ] Open`
- **Feedback:** Teams want custom visual branding beyond the team name string configured in `/admin/settings`.
- **Requirement:**
  - Allow administrators to upload a team crest/logo image in `/admin/settings` (persisted to storage via local volume or Vercel Blob).
  - Display the team logo in the main navigation header beside the dynamic team name, on unauthenticated share preview cards, and in PWA manifest metadata.
  - Fall back gracefully to a default quiz icon if no custom logo is uploaded.
- **Scope:** `/admin/settings`, `QuizzesDashboard.tsx`, `TeamSetting` schema & storage service.

### 12. Vercel Functions Storage & Serverless Bundle Optimization

- **Status:** `[ ] Backlog (Deferred / Non-urgent): [docs/superpowers/feedback/inbox/2026-11-15-vercel-functions-storage-analysis-optimization-plan.md](superpowers/feedback/inbox/2026-11-15-vercel-functions-storage-analysis-optimization-plan.md)`
- **Operational Update:** Deployments were cleaned up manually and Vercel deployment retention settings were updated, successfully relieving immediate storage quota pressure. Deeper serverless bundle tracing optimization remains a valid improvement for the future, but is no longer an urgent blocker.
- **Problem / Evidence:**
  - Vercel Functions Storage usage previously reached **7.42 GB / 10 GB (74%)** across `be-quiz` and `be-quiz-2`, approaching the Hobby plan ceiling.
  - Each deployment packages **17 serverless function bundles** (11 pages, 5 API routes, 1 middleware), each weighing **~42.4 MB to 43.0 MB compressed (~101 MB uncompressed)**.
  - A single deployment consumes **~729 MB** of Functions Storage, meaning retaining just ~10 builds exceeds 7.4 GB.
- **Root Cause:**
  - Next.js output file tracing copies shared heavy server packages redundantly into every single route bundle independently.
  - Full Node.js runtime middleware (`/_middleware`) deploys across all regions with heavy imports (~42.4 MB).
  - Unconstrained deployment retention retains older preview and errored builds.
- **Action Plan:**
  1. ~~**Immediate Dashboard Cleanup:** Tighten retention policies (previews: 1–3 days, canceled/errored: 1 day, prod: 7–14 days), delete old previews, and retire/clean up superseded `be-quiz-2` project.~~ _(Completed manually)_
  2. **Audit Output Tracing:** Inspect `.next/server/**/*.nft.json` locally using production build or bundle analyzer to locate the oversized dependency tree.
  3. **Build & Config Optimization (`next.config.ts`):** Apply `outputFileTracingExcludes` and `serverExternalPackages` for heavy server libraries; streamline middleware to avoid pulling database/auth SDKs into the edge routing layer.
- **Scope:** Vercel project settings, `next.config.ts`, `src/proxy.ts` / middleware.

### 13. Responsive Tablet & Smartphone Rotation Layout Optimization (PWA Landscape)

- **Status:** `[ ] Open`
- **Source:** User Feedback Intake (`[docs/superpowers/feedback/inbox/2026-11-15-tablet-responsive-screen-optimization.md](superpowers/feedback/inbox/2026-11-15-tablet-responsive-screen-optimization.md)`)
- **Feedback:** When rotating a smartphone to landscape or viewing the app on a tablet (iPad, Android tablet), the single-column portrait layout underutilizes screen space with excessive vertical scrolling and wide empty margins.
- **Requirement:**
  - Adapt `/quizzes` card lists to responsive multi-column grids (`md:grid-cols-2`, `lg:grid-cols-3`) on tablet and landscape screens.
  - Adapt `/quizzes/[id]` to a responsive split-view on wider screens (e.g. side-by-side quiz overview/actions and team lineup/reserve roster).
  - Optimize sticky headers, action toolbars, and modal dialogs for constrained viewport heights in landscape mode (`landscape:` or `max-h` CSS utilities).
  - Verify PWA manifest settings (`manifest.json` / Next.js metadata) support natural rotation (`"orientation": "any"` or `"natural"`).
- **Scope:** `src/app/layout.tsx`, `QuizCard.tsx`, `QuizDetailClient.tsx`, `TeamLineup.tsx`, `manifest.json`.

### 14. Valid PWA App Icons (`icon-192.png` & `icon-512.png`)

- **Status:** `[ ] Open`
- **Feedback:** Browser DevTools reports `Error while trying to use the following icon from the Manifest: /icon-192.png (Resource size is not correct - typo in the Manifest?)`.
- **Root Cause:** `public/manifest.json` declares `192x192` and `512x512` PNG icons, while `public/icon-192.png` and `public/icon-512.png` are currently `1x1` pixel placeholder PNG files.
- **Requirement:**
  - Replace `public/icon-192.png` and `public/icon-512.png` with valid `192x192` and `512x512` PNG app icons matching `public/manifest.json` (and optionally align with `#11` custom branding).
- **Scope:** `public/icon-192.png`, `public/icon-512.png`, `public/manifest.json`.

### 15. Flexible Quiz Registration Channels (Website, Forms, Facebook & Other)

- **Status:** `[ ] Open (Needs Spec)`
- **Feedback:** Registering for a quiz often happens by email, but regularly requires signing up via an organizer's website, a Google Form, Facebook (event/page/DM), or other means (e.g., phone, WhatsApp, or in-person signup). Users need to be able to capture and view this both when entering/editing quiz details manually and when scanning a flyer via AI recognition.
- **Current Baseline:**
  - `Quiz.registrationUrl` (`String?`) already exists in `prisma/schema.prisma`, `quizService.ts`, and `visionService.ts` prompts, and `QuizEntryForm.tsx` saves an AI-extracted `registrationUrl`.
  - However, `QuizMetadataFields.tsx` (used for manual entry and `EditQuizDialog.tsx`) only exposes `organizerEmail`, `ActionToolbar.tsx` / `QuizDetailClient.tsx` only surface email registration (`mailto:`), and non-URL registration instructions ("other means") have no dedicated input or AI extraction field.
- **Requirement:**
  - Support capturing, editing, and displaying non-email registration channels (website, Google Form, Facebook, or other means) alongside `organizerEmail`.
  - **Manual Entry & Editing:** Allow entering and updating the registration link and/or registration method/instructions directly in the quiz creation and edit forms.
  - **AI Flyer Recognition:** Ensure `visionService.ts` reliably recognizes website/Google Form/Facebook links as well as non-URL signup instructions from uploaded flyers and populates the form fields for review.
  - **Quiz Detail & Action Workflow:** Surface the registration link or instructions clearly on the quiz detail page (`ActionToolbar` / `QuizDetailClient`) so teammates can register with 1 tap even when email registration is not used.
- **Scope:** `prisma/schema.prisma` (if adding channel/instruction fields), `src/services/visionService.ts`, `src/services/quizService.ts`, `src/actions/quizActions.ts`, `src/components/QuizMetadataFields.tsx`, `src/components/QuizEntryForm.tsx`, `src/components/EditQuizDialog.tsx`, `src/components/ActionToolbar.tsx`, `src/components/QuizDetailClient.tsx`.

---

## Part 2: v2 Major Feature & Architecture Backlog

### A. Integrations & Logistics

1. **Carpooling & Ride-Sharing:** Allow members to indicate if they can drive (with seat counts) and assign passengers to cars, replacing ride discussions in WhatsApp.
2. **Public / Unauthenticated Share Preview:** A minimal read-only preview link for WhatsApp so non-members can view public event details (date, venue, spots left) without seeing personal friend rosters or requiring a login.

### B. Teams & Headcount

1. **Multiple Teams per Quiz (e.g. Team A / Team B):** When more friends want to join than the maximum team limit (e.g. 8 people for a 4-person quiz), allow fielding a second team instead of putting everyone on reserve. _(The schema already decouples `Team` from `Quiz` to make this seamless)._
2. **Same-Day Member Enrollment Conflict Warning:**
   - **Status:** `[ ] Open`
   - **Feedback:** Members frequently mark _"Ik doe mee"_ across multiple quizzes on the same calendar date to signal availability during planning. However, once a team is officially registered (`isRegistered`), placing the same player in active lineups on conflicting quizzes creates game-night attendance failures.
   - **Requirement:**
     - Purely visual non-blocking warning (players may still RSVP freely while quizzes are open/unregistered).
     - When a quiz is officially marked as registered (`isRegistered: true`), check whether seated lineup members are also enrolled in another registered quiz on that same calendar day.
     - Render an informational warning chip in the lineup (e.g., _"⚠️ Let op: [Naam] staat ook opgesteld bij [Quiz Naam]"_) so admins and coordinators avoid double-booking players on game night.
   - **Scope:** `TeamLineup.tsx`, `rsvpService.ts`, `QuizDetailClient.tsx`.

### C. Member Management & Security

1. **Secure PIN Storage Upgrade & Seamless Migration (Bcrypt / Salted Hash):**
   - Upgrade PIN hashing from unsalted SHA-256 to a secure, brute-force-resistant mechanism (e.g. `bcrypt` or per-user salted hashing) so that 4-digit PINs cannot be precomputed or looked up via rainbow tables if database access is ever compromised.
   - Provide a seamless migration (precomputing existing hashes or migrating on login) so no PINs are invalidated and zero users are disrupted.
2. **Member Deactivation / Soft-Delete:** Ability for an admin to deactivate or archive departed members without corrupting historical quiz records.
3. **Member Contact Details & Editing:** Ability to add email addresses, phone numbers, and edit member names post-creation.
4. **Hard Delete with Confirmation:** A permanent deletion action for quizzes created entirely by mistake (as opposed to cancelling/archiving).

### D. Post-Quiz Evaluation & Historical Insights

1. **Smart Historical Suggestion When Entering a New Quiz:**
   - **Status:** `[ ] Open (Deferred / Future Backlog)`
   - When an admin scans a flyer or types in a quiz title and location (e.g. _"Den Dries Kwies 4"_), the system automatically checks whether the team has participated in prior editions in past years.
   - **Immediate Context on the Entry Screen:**
     - _"💡 You previously participated in this quiz! Previous rating: ⭐⭐⭐⭐☆ (4/5)"_
   - Provides immediate decision support when deciding whether to add and register for a recurring annual pub quiz.

### E. CI/CD & Dependency Automation Infrastructure

1. **Dependency Automation & Major Upgrade Strategy (Prisma 7 & TypeScript 7):**
   - **Status:** `[ ] Open`
   - **Problem / Observed Evidence:** Automated Dependabot PRs for major dependency bumps fail deployment and build checks:
     - **Prisma 7 (`PR #13`, `PR #7`):** Fails Vercel deployment with `Error code: P1012: The datasource property 'url' is no longer supported in schema files`. Dependabot decoupled `prisma` from `@prisma/client`, causing engine version mismatches and failing on Prisma 7's breaking schema architecture.
     - **TypeScript 7 (`PR #11`):** Fails `npm install` due to a strict peer dependency conflict with `typescript-eslint@8.x` (`peer typescript@">=4.8.4 <6.1.0"`).
   - **Root Cause:** `.github/dependabot.yml` currently runs unconstrained weekly updates without grouping related packages together or ignoring major breaking version jumps that require deliberate codebase refactoring.
   - **Requirement:**
     1. **Dependabot Configuration Polish:** Update `.github/dependabot.yml` to:
        - Group `prisma` and `@prisma/client` together so they are never bumped out of sync.
        - Configure `ignore` rules for major upgrades of ecosystem-sensitive packages (like `prisma` and `typescript`) until they are intentionally scheduled for migration.
     2. **Planned Prisma 7 Migration (When Scheduled):** When ready to adopt Prisma 7, perform a coordinated migration:
        - Upgrade both `prisma` and `@prisma/client` together.
        - Migrate database connection URLs out of `schema.prisma` into `prisma.config.ts`.
        - Configure driver adapters (e.g. `@prisma/adapter-pg`) in `src/lib/prisma.ts`.
     3. **TypeScript 7 Ecosystem Alignment:** Defer upgrading to TypeScript 7 until `@typescript-eslint` and Next.js release official peer support.
