# Pub Quiz App (BE-Quiz) — Roadmap & Feature Backlog

**Current App Version:** `v2.9.1` (Dependency Hygiene, Security Audit Overrides & Dependabot Grouping)  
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

1. **Operational Risk, Infrastructure, Availability & Storage Limits:** Preventing deployment failures, service outages, PIN brute-forcing/abuse, and platform disk or API quota exhaustion.
2. **Code Quality, Security & Architectural Integrity:** Establishing automated guardrails, dead code elimination, whole-project static analysis (Knip), zero unauthenticated Server Action RPC endpoints, and preventing bundle bloat _before_ building new features.
3. **Core Admin & Real-World Team Workflow:** Eliminating high-friction administrative surgery (e.g., manual database edits for typos) and supporting game-night team logistics (venue navigation, registration reset).
4. **Data Integrity & Concurrency Safeguards:** Freezing lineups upon quiz start, avoiding duplicate event entries, and preventing double-booked player conflicts.
5. **Mobile Ergonomics & Admin Quality of Life:** Reducing recurring input friction (date/time pickers), responsive rotation/tablet layouts, and member soft-deletes.
6. **Dependency Hygiene & Tooling Automation:** Dependabot grouping configurations, confirmation dialogs, and automated housekeeping.
7. **Visual Polish & Speculative Features:** Aesthetic enhancements (branding, fractional stars, capacity icons) and features already handled naturally (WhatsApp carpooling).

### Value Ranking Summary

| Rank   | Item                                                                                                                        | Category           | Key Benefit                                                      |
| :----- | :-------------------------------------------------------------------------------------------------------------------------- | :----------------- | :--------------------------------------------------------------- |
| **1**  | **[#C.6 Availability, PIN Brute-Force & Anti-Abuse Hardening](#c-member-management--security)**                             | Security / Abuse   | Stops PIN guessing, login hijacks, and quiz/upload/feedback spam |
| **2**  | **[#C.5 Server Action & Route Authorization Hardening](#c-member-management--security)**                                    | Security           | Closes unauthenticated upload/extract routes & BOLA `creatorId`  |
| **3**  | **[#E.2 Automated PostgreSQL & Uploads Backup](#e-infrastructure-backups--cicd)**                                           | Resilience         | Protects self-hosted Dokploy DB & `/uploads` volume off-site     |
| **4**  | **[#E.3 CI Parity & Docker Compose Smoke Test](#e-infrastructure-backups--cicd)**                                           | CI / Resilience    | Catches broken Docker builds/uploads before Dokploy deploy       |
| **5**  | **[#15 Flexible Registration Channels](#15-flexible-quiz-registration-channels-website-forms-facebook-qr-codes--other)**    | Core Admin         | Supports website, form, Facebook, QR & other signup methods      |
| **6**  | **[#5 Date & Time Input Picker](#5-date--time-input-flexibility-calendar-picker--time-selector)**                           | Admin Ergonomics   | Eliminates manual typing of dates/times on mobile                |
| **7**  | **[#9 Admin Unread Feedback Indicator](#9-admin-unread-feedback-indicator-badge--alert)**                                   | Core Admin         | Ambient badge ensures member bugs & feedback aren't missed       |
| **8**  | **[#E.4 Playwright E2E Browser Smoke Suite](#e-infrastructure-backups--cicd)**                                              | Quality / E2E      | Automates 5–8 core browser/cookie flows (~80% less manual QA)    |
| **9**  | **[#14 Valid PWA App Icons](#14-valid-pwa-app-icons-icon-192png--icon-512png)**                                             | Quick Win / PWA    | Fixes manifest console error with real 192x192 / 512x512 icons   |
| **10** | **[#4 WhatsApp Share for Invites](#4-whatsapp-share-for-member-invites)**                                                   | Admin Ergonomics   | 1-tap invite link sharing via WhatsApp                           |
| **11** | **[#10 Fractional Star Rating](#10-read-only-fractional-star-rating-component)**                                            | Visual Polish      | Clipped SVG decimal stars (Spec ready)                           |
| **12** | **[#7 Quiz Schedule Conflict Indicator](#7-quiz-schedule--date-conflict-indicator)**                                        | Event Coordination | Ambient warning for overlapping events on the calendar           |
| **13** | **[#6 Duplicate Quiz Detection](#6-duplicate-quiz-detection-on-entry)**                                                     | Data Hygiene       | Prevents split RSVPs and duplicate events                        |
| **14** | **[#B.2 Same-Day Member Conflict Warning](#b-teams--headcount)**                                                            | Team Operations    | Visual warning for double-booked players on registered quizzes   |
| **15** | **[#3 Venue Maps Integration](#3-venue-maps-integration--navigation)**                                                      | Player Experience  | 1-tap route navigation on quiz night (needs address spec)        |
| **16** | **[#13 Responsive Tablet & Rotation Layout](#13-responsive-tablet--smartphone-rotation-layout-optimization-pwa-landscape)** | UX / Responsive    | Optimizes screen usage on tablets and rotated smartphones        |
| **17** | **[#E.5 Playwright A11y & Viewport Overflow Checks](#e-infrastructure-backups--cicd)**                                      | Quality / UX       | Automated `axe` & mobile/tablet overflow checks in Playwright    |
| **18** | **[#C.2 / C.3 Member Soft-Delete & Details](#c-member-management--security)**                                               | Admin Management   | Clean roster management without breaking history                 |
| **19** | **[#2 Dynamic Capacity Icon](#2-dynamic-capacity-icon-for-player-count)**                                                   | Visual Polish      | Dynamic icon alongside player ratio                              |
| **20** | **[#11 Custom Team Logo & Branding](#11-custom-team-logo-upload--header-branding)**                                         | Visual Polish      | Custom logo upload in settings & header                          |
| **21** | **[#C.1 Secure PIN Storage Upgrade](#c-member-management--security)**                                                       | Security Hygiene   | Offline DB-leak salted/scrypt PIN hash (complements `#C.6`)      |
| **22** | **[#B.1 Multiple Teams per Quiz](#b-teams--headcount)**                                                                     | Team Operations    | Major v2 refactor: allows fielding 2 teams when 8 people sign up |
| **23** | **[#A.2 Public Share Preview](#a-integrations--logistics)**                                                                 | Growth / Subbing   | Shareable preview link for WhatsApp group chats                  |
| **24** | **[#C.4 Hard Delete with Confirmation](#c-member-management--security)**                                                    | Admin Utility      | Permanent removal of test/erroneous entries                      |
| **25** | **[#E.1 Scheduled Prisma 7 & TS 7 Migrations](#e-infrastructure-backups--cicd)**                                            | CI / CD            | Coordinated migration path (Dependabot guards active)            |
| **26** | **[#E.7 Autonomous AI Exploratory Testing Agent](#e-infrastructure-backups--cicd)**                                         | Quality / AI QA    | On-demand exploratory bug discovery on isolated test instance    |
| **27** | **[#A.1 Carpooling & Ride-Sharing](#a-integrations--logistics)**                                                            | Feature            | Complex; already handled organically in WhatsApp                 |
| **28** | **[#D.1 Smart Historical Suggestion](#d-post-quiz-evaluation--historical-insights)**                                        | Insights           | Suggests past ratings on entry (Deferred)                        |
| **29** | **[#E.6 Multi-Team Hosting & URL Routing on Dokploy](#e-infrastructure-backups--cicd)**                                     | Infrastructure     | Isolated Compose stacks (subdomain vs. `basePath`; ADR 0012)     |

### Tier Breakdown

- **Tier 1: Security, Availability, Resilience & Core Workflow (Ranks 1–7)**
  - Stopping PIN brute-forcing, login hijacks, and resource flooding (`#C.6`), closing unauthenticated upload/AI endpoints & BOLA `creatorId` (`#C.5`), protecting Dokploy DB & uploads (`#E.2`), CI/Docker build smoke verification (`#E.3`), flexible registration channels (`#15`), date/time pickers (`#5`), and admin feedback visibility (`#9`).
- **Tier 2: E2E Browser Safety & Quick Wins (Ranks 8–11)**
  - Core Playwright E2E smoke suite (`#E.4`), fixing placeholder PWA icons (`#14`), 1-tap WhatsApp invite sharing (`#4`), and spec-ready fractional stars (`#10`).
- **Tier 3: Coordination, Conflicts & Game-Night Navigation (Ranks 12–15)**
  - Shared same-date collision & duplicate guards (`#7`, `#6`, `#B.2`) and venue navigation (`#3`).
- **Tier 4: Responsive UX, Accessibility, Roster Admin & Low-Priority Hygiene (Ranks 16–21)**
  - Tablet/landscape layouts (`#13`), automated `axe`/viewport checks (`#E.5`), member lifecycle (`#C.2/C.3`), visual polish (`#2`, `#11`), and offline salted PIN storage hygiene (`#C.1`).
- **Tier 5: Heavy v2 Architecture, Scheduled Tooling & Speculative / Deferred (Ranks 22–29)**
  - Multi-team schema/UI overhaul (`#B.1`), public previews (`#A.2`), hard delete (`#C.4`), deferred Prisma 7 / TS 7 upgrades (`#E.1`), on-demand AI exploratory testing (`#E.7`, after `#E.4`), speculative/deferred features (`#A.1`, `#D.1`), and exploratory multi-instance Dokploy routing (`#E.6`).
  - _(Note: Visual screenshot regression, live AI Vision CI tests, and load/stress testing were evaluated and explicitly excluded at current scale per [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md).)_

---

## Part 1: Active Priorities & Polish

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
- **Scope:** `QuizMetadataFields.tsx`, `QuizEntryForm.tsx`, and `EditQuizDialog.tsx`.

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

### 13. Responsive Tablet & Smartphone Rotation Layout Optimization (PWA Landscape)

- **Status:** `[ ] Open`
- **Source:** User Feedback Intake (`[docs/superpowers/feedback/inbox/2026-11-15-tablet-responsive-screen-optimization.md](superpowers/feedback/inbox/2026-11-15-tablet-responsive-screen-optimization.md)`)
- **Feedback:** When rotating a smartphone to landscape or viewing the app on a tablet (iPad, Android tablet), the single-column portrait layout underutilizes screen space with excessive vertical scrolling and wide empty margins.
- **Requirement:**
  - Adapt `/quizzes` card lists to responsive multi-column grids (`md:grid-cols-2`, `lg:grid-cols-3`) on tablet and landscape screens.
  - Adapt `/quizzes/[id]` to a responsive split-view on wider screens (e.g. side-by-side quiz overview/actions and team lineup/reserve roster).
  - Optimize sticky headers, action toolbars, and modal dialogs for constrained viewport heights in landscape mode (`landscape:` or `max-h` CSS utilities).
  - Verify PWA manifest settings (`manifest.json` / Next.js metadata) support natural rotation (`"orientation": "any"` or `"natural"`).
- **Scope:** `src/app/layout.tsx`, `QuizCard.tsx`, `QuizDetailClient.tsx`, `TeamLineup.tsx`, `public/manifest.json`.

### 14. Valid PWA App Icons (`icon-192.png` & `icon-512.png`)

- **Status:** `[ ] Open`
- **Feedback:** Browser DevTools reports `Error while trying to use the following icon from the Manifest: /icon-192.png (Resource size is not correct - typo in the Manifest?)`.
- **Root Cause:** `public/manifest.json` declares `192x192` and `512x512` PNG icons, while `public/icon-192.png` and `public/icon-512.png` are currently `1x1` pixel placeholder PNG files.
- **Requirement:**
  - Replace `public/icon-192.png` and `public/icon-512.png` with valid `192x192` and `512x512` PNG app icons matching `public/manifest.json` (and optionally align with `#11` custom branding).
- **Scope:** `public/icon-192.png`, `public/icon-512.png`, `public/manifest.json`.

### 15. Flexible Quiz Registration Channels (Website, Forms, Facebook, QR Codes & Other)

- **Status:** `[ ] Open (Needs Spec)`
- **Feedback:** Registering for a quiz often happens by email, but regularly requires signing up via an organizer's website, a Google Form, Facebook (event/page/DM), QR codes printed on flyers, or other means (e.g., phone, WhatsApp, or in-person signup). Users need to be able to capture and view this both when entering/editing quiz details manually and when scanning a flyer.
- **Current Baseline:**
  - `Quiz.registrationUrl` (`String?`) already exists in `prisma/schema.prisma`, `quizService.ts`, and `visionService.ts` prompts, and `QuizEntryForm.tsx` saves an AI-extracted `registrationUrl`.
  - However, `QuizMetadataFields.tsx` (used for manual entry and `EditQuizDialog.tsx`) only exposes `organizerEmail`, `ActionToolbar.tsx` / `QuizDetailClient.tsx` only surface email registration (`mailto:`), and non-URL registration instructions ("other means") have no dedicated input or AI extraction field.
  - Additionally, `FlyerUploader.tsx` downscales flyers to `1600×1600` JPEG before upload and relies solely on Vision LLMs, which cannot reliably decode QR-code pixel matrices.
- **Requirement:**
  - Support capturing, editing, and displaying non-email registration channels (website, Google Form, Facebook, or other means) alongside `organizerEmail`.
  - **Manual Entry & Editing:** Allow entering and updating the registration link and/or registration method/instructions directly in the quiz creation and edit forms.
  - **AI Flyer & QR Code Recognition:**
    - Decode QR codes client-side from full-resolution canvas `ImageData` in `FlyerUploader.tsx` before JPEG downscaling (avoiding heavy server-side image libraries) and route decoded payloads (`https://`, `mailto:`, `tel:`/text) into the appropriate registration fields, while accounting for flyers with multiple QR codes (e.g., Payconiq payment QR vs. registration QR).
    - Ensure `visionService.ts` reliably recognizes printed website/Google Form/Facebook links as well as non-URL signup instructions from uploaded flyers and populates the form fields for review.
  - **Quiz Detail & Action Workflow:** Surface the registration link or instructions clearly on the quiz detail page (`ActionToolbar` / `QuizDetailClient`) so teammates can register with 1 tap even when email registration is not used.
- **Scope:** `prisma/schema.prisma` (if adding channel/instruction fields), `src/components/FlyerUploader.tsx`, `src/services/visionService.ts`, `src/services/quizService.ts`, `src/actions/quizActions.ts`, `src/components/QuizMetadataFields.tsx`, `src/components/QuizEntryForm.tsx`, `src/components/EditQuizDialog.tsx`, `src/components/ActionToolbar.tsx`, `src/components/QuizDetailClient.tsx`.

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

1. **Secure PIN Storage Upgrade & Seamless Migration (`#C.1`):**
   - Upgrade PIN hashing from unsalted SHA-256 to a secure, brute-force-resistant mechanism (e.g. `bcrypt` or per-user salted hashing) so that 4-digit PINs cannot be precomputed or looked up via rainbow tables if database access is ever compromised.
   - Provide a seamless migration (precomputing existing hashes or migrating on login) so no PINs are invalidated and zero users are disrupted.
   - _Relation to `#C.6`:_ `#C.1` hardens offline database dumps; online PIN guessing and login hijacks are addressed at higher priority in `#C.6`.
2. **Member Deactivation / Soft-Delete:** Ability for an admin to deactivate or archive departed members without corrupting historical quiz records.
3. **Member Contact Details & Editing:** Ability to add email addresses, phone numbers, and edit member names post-creation.
4. **Hard Delete with Confirmation:** A permanent deletion action for quizzes created entirely by mistake (as opposed to cancelling/archiving).
5. **Server Action & Route Handler Authorization Hardening (`#C.5`):**
   - **Status:** `[ ] Open` (Source: [docs/superpowers/feedback/inbox/2026-11-22-authorization-and-role-guard-audit.md](superpowers/feedback/inbox/2026-11-22-authorization-and-role-guard-audit.md))
   - **Baseline:** `resetRegisteredAction` was removed in `v2.6.2`, and `rsvpActions` / `registrationActions` were hardened in `v2.7.0`.
   - **Remaining Gaps:**
     - `createQuizAction(data, creatorId)` in `src/actions/quizActions.ts` still accepts a client-supplied `creatorId` instead of deriving `sessionMember.id` via `getSessionMember()`.
     - `POST /api/quizzes/upload-flyer` (`src/app/api/quizzes/upload-flyer/route.ts`) and `POST /api/quizzes/extract` (`src/app/api/quizzes/extract/route.ts`) do not verify an active session via `getSessionMember()` (returning `401` when unauthenticated). Completing this closes anonymous disk and AI Vision quota exhaustion vectors alongside `#C.6`.
   - **Scope:** `src/actions/quizActions.ts`, `src/components/QuizEntryForm.tsx`, `src/app/api/quizzes/upload-flyer/route.ts`, `src/app/api/quizzes/extract/route.ts`, `docs/api/openapi.yaml`.
6. **Availability, PIN Brute-Force & Anti-Abuse Hardening (`#C.6`):**
   - **Status:** `[ ] Plan Ready: [docs/superpowers/plans/2026-12-06-availability-and-pin-abuse-hardening.md](superpowers/plans/2026-12-06-availability-and-pin-abuse-hardening.md)` (Spec: [docs/superpowers/specs/2026-12-06-availability-and-pin-abuse-hardening-design.md](superpowers/specs/2026-12-06-availability-and-pin-abuse-hardening-design.md), Source: [docs/superpowers/feedback/inbox/2026-12-06-availability-and-pin-abuse-hardening.md](superpowers/feedback/inbox/2026-12-06-availability-and-pin-abuse-hardening.md))
   - **Threat Model & Risk:** Because the app holds no sensitive PII or financial data, the primary risk is **availability loss, vandalism, and resource exhaustion**—an attacker cracking a 4-digit PIN or abusing open endpoints to flood thousands of quizzes, members, feedback entries, or uploaded images.
   - **Gaps Identified:**
     - `loginWithPinAction` (`src/actions/authActions.ts`) has no rate limiting, backoff, or temporary lockout against brute-forcing `0000–9999`.
     - `src/app/auth/login/page.tsx` exposes `role` publicly to unauthenticated visitors, making `ADMIN` IDs trivial targets.
     - `setupInitialPinAction` (`src/actions/authActions.ts`) allows anyone knowing a `memberId` with `pinHash === null` to claim a PIN and obtain a session without proving possession of the invite token.
     - `src/app/auth/join/route.ts` does not gate `isDevMasterToken` (`"admin-marc-login"`) to `NODE_ENV !== "production"`.
     - `submitFeedbackAction` (`src/actions/feedbackActions.ts`) accepts anonymous up-to-5 MB screenshot uploads with no rate limit.
     - Authenticated `USER`s have no sanity caps or creation throttling on `createQuizAction` or `addGuestAction`.
   - **Requirement:**
     - Add per-member and per-IP rate limiting / temporary lockout on `loginWithPinAction`.
     - Require invite-token proof (or admin-issued one-time code) for `setupInitialPinAction`, omit `role` from `/auth/login`, and restrict or remove the dev master token outside development.
     - Throttle anonymous `submitFeedbackAction` submissions (and/or restrict anonymous screenshot uploads), add reasonable sanity caps/throttles on quiz and guest creation, and document optional Traefik/Cloudflare edge rate limiting in deployment docs.
   - **Scope:** `src/actions/authActions.ts`, `src/app/auth/login/page.tsx`, `src/app/auth/join/route.ts`, `src/actions/feedbackActions.ts`, `src/actions/quizActions.ts`, `src/services/quizService.ts`, `src/services/rsvpService.ts`, `DEPLOYMENT.md`.

### D. Post-Quiz Evaluation & Historical Insights

1. **Smart Historical Suggestion When Entering a New Quiz:**
   - **Status:** `[ ] Open (Deferred / Future Backlog)`
   - When an admin scans a flyer or types in a quiz title and location (e.g. _"Den Dries Kwies 4"_), the system automatically checks whether the team has participated in prior editions in past years.
   - **Immediate Context on the Entry Screen:**
     - _"💡 You previously participated in this quiz! Previous rating: ⭐⭐⭐⭐☆ (4/5)"_
   - Provides immediate decision support when deciding whether to add and register for a recurring annual pub quiz.

### E. Infrastructure, Backups & CI/CD

1. **Major Upgrade Strategy (Prisma 7 & TypeScript 7):**
   - **Status:** `[ ] Open (Deferred — Dependabot grouping & semver-major ignores active in .github/dependabot.yml)`
   - **Background:** Previously, unconstrained Dependabot PRs split `prisma` from `@prisma/client` (`PR #13`, `PR #7`) and attempted breaking major bumps (`TypeScript 7`, `PR #11`). `.github/dependabot.yml` now groups `prisma` + `@prisma/client` together and ignores `version-update:semver-major` for `prisma`, `@prisma/client`, and `typescript`.
   - **Remaining Planned Work:**
     1. **Planned Prisma 7 Migration (When Scheduled):** Upgrade both `prisma` and `@prisma/client` together, migrate `DATABASE_URL` and `seed` config from `prisma/schema.prisma` / `package.json` into `prisma.config.ts`, configure `@prisma/adapter-pg` in `src/lib/db.ts` and `prisma/seed.ts`, refactor `@prisma/client` imports to the generated client output, and update `Dockerfile`.
     2. **TypeScript 7 Ecosystem Alignment:** Defer upgrading to TypeScript 7 until `@typescript-eslint` and Next.js release official peer support.
2. **Automated PostgreSQL & Uploads Backup (+ Restore Verification):**
   - **Status:** `[ ] Open (Needs Spec)`
   - **Problem / Risk:** Following the move to Dokploy (`ADR 0010`), both the PostgreSQL database (`postgres_data`) and local uploaded assets (`uploads_data` at `/app/public/uploads`) reside on a single VPS with only manual `pg_dump` instructions in `DEPLOYMENT.md`. A VPS disk failure or accidental/malicious destructive change would risk permanent data/asset loss (complements the preventive anti-abuse guardrails in `#C.6` and `#C.5`).
   - **Requirement:**
     - Establish automated, scheduled off-box backups covering **both** PostgreSQL (`pg_dump --format=custom`) and `/app/public/uploads` (flyers and feedback screenshots) with retention cleanup.
     - Evaluate Dokploy-native scheduled backups (e.g., to S3-compatible/R2/Backblaze or remote storage) vs. a lightweight Compose backup script/service, and document a tested restore drill in `DEPLOYMENT.md` / `docs/deployment/`.
   - **Scope:** `DEPLOYMENT.md`, `docker-compose.prod.yml` (if adding a backup service/script), `docs/deployment/overview.md`.
3. **CI Parity (`Node 24` / `PG 17`) & Docker Compose Production Smoke Test (`#E.3`):**
   - **Status:** `[ ] Open` (Aligned with [ADR 0010](adr/0010-dokploy-docker-primary-hosting.md) & [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md))
   - **Problem / Gap:** `.github/workflows/ci.yml` currently runs Node 22 + `postgres:16-alpine` (vs. Dokploy `node:24-alpine` + `postgres:17-alpine`) and never builds `Dockerfile` or boots `docker-compose.prod.yml`, leaving `migrator`, `next build` DB-free prerender, and `/uploads/[...path]` serving unverified until live deploy.
   - **Requirement:**
     - Align `.github/workflows/ci.yml` to Node `24` and `postgres:17-alpine` (amending `ADR 0005`).
     - Add a CI smoke job that builds and boots `docker-compose.prod.yml`, waits for `app` healthcheck, and verifies `GET /auth/login` (`200`) and runtime `/uploads/` serving.
   - **Estimated Effort:** 1.5–2.5 hours.
   - **Scope:** `.github/workflows/ci.yml`, `docs/adr/0005-ci-postgresql-service-container.md`.
4. **Playwright E2E Browser Smoke Suite (`#E.4`):**
   - **Status:** `[ ] Open` (Aligned with [ADR 0003](adr/0003-single-source-of-truth-for-client-state.md) & [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md))
   - **Problem / Gap:** Vitest (`environment: "node"`) never boots Next.js, never executes `src/proxy.ts` cookie redirects, and never tests client hydration, modals, drag-and-drop, or `router.refresh()` cache invalidation.
   - **Requirement:**
     - Add a lean **5–8 journey** Playwright E2E smoke suite against `next start` + PostgreSQL covering: (1) invite claim + PIN login, (2) quiz creation + flyer upload/load, (3) RSVP + reserve promotion, (4) `EditQuizDialog` + post-start lockdown, (5) `/admin` role guard, (6) feedback widget + screenshot preview.
     - Keep Vitest strictly in `environment: "node"` without `jsdom`.
   - **Estimated Effort:** 4–6 hours.
   - **Scope:** `playwright.config.ts`, `tests/e2e-browser/`, `package.json`, `.github/workflows/ci.yml`.
5. **Playwright Accessibility (`axe`) & Multi-Viewport Overflow Checks (`#E.5`):**
   - **Status:** `[ ] Open` (Aligned with [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md); pairs with `#13`)
   - **Requirement:** Run `@axe-core/playwright` and horizontal-overflow assertions (`scrollWidth <= innerWidth`) inside existing Playwright flows across portrait mobile (`390×844`), landscape (`844×390`), and tablet (`768×1024`) viewports.
   - **Estimated Effort:** 1–2 hours (after `#E.4`).
   - **Scope:** `tests/e2e-browser/`, `package.json`.
6. **Multi-Instance / Multi-Team Hosting & URL Routing on Dokploy (`#E.6`):**
   - **Status:** `[ ] Open (Proposal / Exploration: [ADR 0012](adr/0012-dokploy-multi-team-routing-strategy.md))`
   - **Distinction from `#B.1`:** Separate from `#B.1` (_Multiple Teams per Quiz_, where one club fields Team A + Team B at the same event). `#E.6` covers hosting completely isolated quiz clubs/teams on Dokploy with separate databases, uploads, and logins.
   - **Options Evaluated ([ADR 0012](adr/0012-dokploy-multi-team-routing-strategy.md)):**
     - **Recommended (Zero Code Changes):** Dedicated subdomain per team (e.g., `team-2.be-quiz.marcbogaerts.be`) backed by an isolated `docker-compose.prod.yml` stack in Dokploy (Traefik HTTPS, independent Postgres & `/uploads` volumes, host-only cookies).
     - **Optional Subpath Path (`basePath`, Needs App Changes):** If single-domain subpaths (`/team-1`, `/team-2`) are ever required instead of subdomains, wire a build-time `BASE_PATH` build-arg into `next.config.ts` and `Dockerfile`, prefix hardcoded `/` URLs (`FlyerUploader.tsx`, `ActionToolbar.tsx`, `storage.ts`, `feedbackStorage.ts`, `proxy.ts`, `join`/`logout` routes, Compose healthcheck), and scope `session_token` cookie `Path` per team (cannot rely on Nginx/Traefik path stripping alone).
   - **Scope (if `basePath` option is ever chosen):** `next.config.ts`, `Dockerfile`, `docker-compose.prod.yml`, `src/proxy.ts`, `src/actions/authActions.ts`, `src/app/auth/`, `src/components/FlyerUploader.tsx`, `src/components/ActionToolbar.tsx`, `src/lib/storage.ts`, `src/lib/feedbackStorage.ts`.
7. **Autonomous AI Exploratory Testing Agent (`#E.7`):**
   - **Status:** `[ ] Open (Needs Spec; after #E.4)` (Source: [docs/superpowers/feedback/inbox/2026-12-06-autonomous-ai-exploratory-testing-agent.md](superpowers/feedback/inbox/2026-12-06-autonomous-ai-exploratory-testing-agent.md); aligned with [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md))
   - **Complements `#E.4` & `#E.5`:** While `#E.4` and `#E.5` run deterministic `$0` Playwright smoke, `axe`, and overflow checks in CI, `#E.7` provides an **on-demand local AI exploratory agent** (Playwright + OpenAI API + Zod + SQLite history + Markdown bug reports) to probe unscripted flows, edge cases, and console/network failures. Explicitly **excluded from CI** per `ADR 0011`.
   - **Target Environment (Full Write Access):** Run against a **dedicated isolated test instance with its own database** (disposable seed data), allowing full write/mutation testing (quiz creation, RSVPs, lineup management, admin actions) without risking production data.
   - **Deferred Architectural Decisions (At Spec Time):** Decide whether `#E.7` lives in a standalone repository or an isolated workspace (e.g., `tools/ai-explorer/`) and complete the required ADR evaluation for new runtime dependencies (`openai`, `better-sqlite3`, etc.).
   - **Scope:** TBD (`standalone repo` vs. `tools/ai-explorer/`, isolated test Compose/DB config).
