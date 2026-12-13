# Pub Quiz App (BE-Quiz) — Roadmap & Feature Backlog

**Current App Version:** `v2.16.0` (App Version Footer)  
This document is the **single source of truth for active and planned roadmap items**. For past releases and completed milestone notes, see [CHANGELOG.md](../CHANGELOG.md) and [Feedback Archives](superpowers/feedback/).

---

## Roadmap Structure & Numbering Conventions

- **Two Views, One Backlog:**
  - **Priority View (`Value Ranking Summary` & `Tier Guide`):** Ranks all active items (`Rank 1..N`) from highest to lowest value inside a single table with inline Tier dividers (`Tier 1`–`Tier 5`).
  - **Topic View (`Feature & Architecture Backlog`, Sections `A`–`F`):** Groups detailed specifications by domain (`A` Integrations & Logistics, `B` Teams & Headcount, `C` Member Management & Security, `D` Post-Quiz Evaluation & Insights, `E` Infrastructure, Backups & CI/CD, `F` Quiz Entry, UX & Visual Polish).
- **Permanent Item IDs (`#<Section>.<Number>`):**
  - Add new items to the end of their matching topic section using the next sequential number (`#A.6`, `#E.9`, `#F.8`, etc.). Only introduce a new lettered section if an item genuinely does not fit `A`–`F`.
  - **Never renumber existing IDs** when items ship, get archived, or change priority—existing specs, ADRs, and commit messages rely on stable IDs.
- **Keeping Both Views in Sync:**
  - When adding an item: append it to its topic section (`A`–`F`), place it under the matching Tier divider at the appropriate `Rank` in the **Value Ranking Summary** table, and keep `Rank` numbers contiguous (`1..N`).
  - When an item ships: remove it from both the summary table and its topic section (leaving remaining IDs unchanged), re-number `Rank 1..N`, and archive completion notes to `CHANGELOG.md` and `docs/superpowers/feedback/archive-<milestone>-completed.md`.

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

Backlog items are ranked from highest to lowest based on user-validated priority, practical pain points, and system resilience:

### Value Ranking Summary

| Rank   | Item                                                                                    | Category           | Key Benefit                                                                          |
| :----- | :-------------------------------------------------------------------------------------- | :----------------- | :----------------------------------------------------------------------------------- |
|        | **Tier 1 — High Impact & Active Needs**                                                 |                    |                                                                                      |
| **1**  | **[#F.4 Admin Email Alert for Feedback](#f-quiz-entry-ux--visual-polish)**              | Admin Operations   | Immediate Resend email notification when members report bugs/feedback                |
| **2**  | **[#F.6 Responsive Tablet & Rotation Layout](#f-quiz-entry-ux--visual-polish)**         | UX / Responsive    | Optimizes screen usage on tablets and rotated smartphones (multi-column / split)     |
| **3**  | **[#A.3 Venue Maps Navigation & Address Separation](#a-integrations--logistics)**       | Player Experience  | Separates Venue Name from Physical Address for clean Google Calendar & Maps routing  |
|        | **Tier 2 — Automated Quality & Security Hygiene**                                       |                    |                                                                                      |
| **4**  | **[#E.4 Playwright E2E Remaining Journeys](#e-infrastructure-backups--cicd)**           | Quality / E2E      | Follow-up journeys (`invite claim`, `flyer upload`, `reserve promotion`, `feedback`) |
| **5**  | **[#C.1 Secure PIN Storage Upgrade](#c-member-management--security)**                   | Security Hygiene   | Offline DB-leak salted/scrypt PIN hash with seamless login migration                 |
| **6**  | **[#C.4 Hard Delete with Confirmation](#c-member-management--security)**                | Admin Utility      | Permanent removal of test/erroneous quiz entries                                     |
|        | **Tier 3 — Explorations & Dedicated Isolations**                                        |                    |                                                                                      |
| **7**  | **[#A.6 Native / Lightweight QR Handling for Flyers](#a-integrations--logistics)**      | Flyer Scanning     | Native BarcodeDetector or isolated QR image display without heavy bundle baggage     |
| **8**  | **[#C.2 / C.3 Member Lifecycle & Privacy](#c-member-management--security)**             | Data Architecture  | Dedicated milestone: soft-deletes and privacy-safe contact management                |
|        | **Tier 4 — Nice-to-Have Backlog & Low-Urgency Preventive Safeguards**                   |                    |                                                                                      |
| **9**  | **[#F.3 Quiz Schedule Conflict Indicator](#f-quiz-entry-ux--visual-polish)**            | Event Coordination | Ambient warning for overlapping events (no active collisions encountered)            |
| **10** | **[#F.2 Duplicate Quiz Detection](#f-quiz-entry-ux--visual-polish)**                    | Data Hygiene       | Warning on duplicate entry (no active collisions encountered)                        |
| **11** | **[#B.2 Same-Day Member Conflict Warning](#b-teams--headcount)**                        | Team Operations    | Visual warning for double-booked players (no active collisions encountered)          |
| **12** | **[#A.4 WhatsApp Share for Invites](#a-integrations--logistics)**                       | Admin Ergonomics   | 1-tap invite sharing (parked: team roster is currently stable)                       |
| **13** | **[#F.5 Custom Team Logo & Branding](#f-quiz-entry-ux--visual-polish)**                 | Visual Polish      | Custom logo upload in settings & header (nice to have)                               |
|        | **Tier 5 — Heavy Architecture, Developer Tooling & Speculative / Deferred**             |                    |                                                                                      |
| **14** | **[#B.1 Multiple Teams per Quiz](#b-teams--headcount)**                                 | Team Operations    | Fielding Team A + Team B (parked: currently focused on fielding 1 full team)         |
| **15** | **[#A.2 Public Share Preview](#a-integrations--logistics)**                             | Growth / Subbing   | Shareable preview link for WhatsApp groups without login                             |
| **16** | **[#F.1 Date & Time Input Picker](#f-quiz-entry-ux--visual-polish)**                    | Admin Ergonomics   | Calendar picker / time selector (deferred: no user complaints received)              |
| **17** | **[#E.1 Scheduled Prisma 7 & TS 7 Migrations](#e-infrastructure-backups--cicd)**        | CI / CD            | Coordinated migration path when upstream packages mature                             |
| **18** | **[#E.7 Autonomous AI Exploratory Testing Agent](#e-infrastructure-backups--cicd)**     | Quality / AI QA    | On-demand exploratory bug discovery on isolated test instance                        |
| **19** | **[#E.9 On-Demand Penetration Testing (Strix)](#e-infrastructure-backups--cicd)**       | Security / QA      | Adversarial auth, BOLA & upload probing on isolated test stack                       |
| **20** | **[#A.1 Carpooling & Ride-Sharing](#a-integrations--logistics)**                        | Feature            | Handled naturally in WhatsApp                                                        |
| **21** | **[#D.1 Smart Historical Suggestion](#d-post-quiz-evaluation--historical-insights)**    | Insights           | Suggests past ratings on entry (deferred: needs multiple seasons of data)            |
| **22** | **[#E.6 Multi-Team Hosting & URL Routing on Dokploy](#e-infrastructure-backups--cicd)** | Infrastructure     | Isolated Compose stacks per team on Dokploy (low prio)                               |

### Tier 1 Implementation Effort & Google Gemini 4 Hydrogen Token Cost Estimates

Estimated AI agent session time, prompt turns, context token volume, and API token costs based on **Google Gemini 4 Hydrogen** (`$1.50` / 1M input tokens, `$7.50` / 1M output tokens):

| Item                                           | Focus / Complexity                                              | Est. AI Session Time | Est. Turns   | Est. Input / Output Tokens           | Est. Token Cost (Gemini 4 Hydrogen) |
| :--------------------------------------------- | :-------------------------------------------------------------- | :------------------- | :----------- | :----------------------------------- | :---------------------------------- |
| **[#F.4] Admin Email Alert (Resend)**          | Low — Self-contained Action & Resend email helper               | ~10 – 15 min         | ~6 – 8       | ~150k – 250k in / ~4k – 8k out       | **~$0.25 – $0.45**                  |
| **[#F.6] Responsive Tablet & Rotation Layout** | Med — Multi-column grid & split-view UI components              | ~20 – 30 min         | ~10 – 14     | ~350k – 500k in / ~10k – 18k out     | **~$0.60 – $0.90**                  |
| **[#A.3] Venue Maps & Address Separation**     | High — Full-stack (Prisma migration, AI prompts, Calendar sync) | ~35 – 50 min         | ~20 – 25     | ~800k – 1.3M in / ~25k – 40k out     | **~$1.40 – $2.25**                  |
| **Total Tier 1 Package**                       | Complete Tier 1 delivery                                        | **~1.0 – 1.5 hrs**   | **~36 – 47** | **~1.3M – 2.0M in / ~40k – 65k out** | **~$2.25 – $3.60**                  |

### Tier Guide

- **Tier 1 (High Impact & Active Needs):** User-requested features that solve direct operational bottlenecks (instant feedback notification, tablet/landscape layout, and Google Maps/Calendar address sync).
- **Tier 2 (Automated Quality & Security Hygiene):** High-ROI E2E regression prevention, database-at-rest credential hardening, and clean quiz cleanup tooling.
- **Tier 3 (Explorations & Dedicated Isolations):** Exploratory mobile capabilities and privacy/lifecycle architectural milestones that require isolated design specifications.
- **Tier 4 (Nice-to-Have Backlog & Low-Urgency Preventive Safeguards):** Quality-of-life improvements and edge-case guards where no real-world problems have occurred yet.
- **Tier 5 (Heavy Architecture, Developer Tooling & Speculative / Deferred):** Large structural refactors, developer/security test scripts, and speculative features already handled via WhatsApp.

---

## Feature & Architecture Backlog

### A. Integrations & Logistics

1. **Carpooling & Ride-Sharing (`#A.1`):**
   - **Status:** `[ ] Open (Nice to Have / Deferred)`
   - Allow members to indicate if they can drive (with seat counts) and assign passengers to cars. Currently handled naturally and flexibly in WhatsApp.
2. **Public / Unauthenticated Share Preview (`#A.2`):**
   - **Status:** `[ ] Open (Low Priority)`
   - A minimal read-only preview link for WhatsApp so potential substitutes can view public event details (date, venue, spots left) without seeing personal friend rosters or requiring a login.
3. **Venue Maps Integration & Physical Address Separation (`#A.3`):**
   - **Status:** `[ ] Open (High Priority / Tier 1)`
   - **Feedback:** Users have to manually copy-paste the venue address into navigation apps. Furthermore, the existing `location` string combines the venue name and street address (e.g., _"Turnzaal Opwijksestraat 22 9280 Lebbeke"_), which causes Google Calendar and Google Maps geocoders to fail because of the prepended venue name ("Turnzaal").
   - **Requirement:**
     - Cleanly separate **Venue Name** (e.g. _"Turnzaal"_, _"Zaal De Kring"_, _"Bij Peter thuis"_) from the **Physical Street Address / Coordinates** (e.g. _"Opwijksestraat 22, 9280 Lebbeke"_).
     - Sync the clean physical address to Google Calendar location properties.
     - Provide a 1-tap route navigation trigger on quiz cards and detail views that opens Google Maps / Apple Maps / Waze with the clean address.
   - **Scope:** `QuizCard.tsx`, `QuizDetailClient.tsx`, `QuizEntryForm.tsx`, `calendarService.ts`, `schema.prisma`.
4. **WhatsApp Share for Member Invites (`#A.4`):**
   - **Status:** `[ ] Open (Parked / Low Priority)`
   - In `/admin/members`, provide a direct 1-tap "Deel via WhatsApp" button pre-filling a friendly invite text. Parked as team roster is currently stable and all active members are onboarded.
5. **Native / Lightweight QR Code Handling for Flyers (`#A.6`):**
   - **Status:** `[ ] Open (Exploration / Follow-up to #A.5)`
   - **Feedback:** Flyers occasionally place registration or payment details exclusively inside a QR code. Rather than bundling heavy JavaScript image decoding libraries, explore lightweight or native options.
   - **Exploration Requirement:**
     - Evaluate browser-native `window.BarcodeDetector` API for client-side decoding without npm dependencies.
     - Alternatively, detect/crop the QR code area to display it as an isolated image on the quiz detail view so players/admins can scan it or long-press it with their phone's native camera/lens.
   - **Scope:** `FlyerUploader.tsx`, `QuizEntryForm.tsx`, exploratory spec.

### B. Teams & Headcount

1. **Multiple Teams per Quiz (e.g. Team A / Team B) (`#B.1`):**
   - **Status:** `[ ] Open (Low Priority)`
   - When more friends want to join than the maximum team limit, allow fielding a second team instead of putting everyone on reserve. Kept with low priority as team operations currently focus on fielding 1 full squad.
2. **Same-Day Member Enrollment Conflict Warning (`#B.2`):**
   - **Status:** `[ ] Open (Low Priority / Parked)`
   - Non-blocking visual indicator when a member is seated in multiple registered quizzes on the same calendar day. Parked as no active scheduling collisions have occurred.
   - **Scope:** `TeamLineup.tsx`, `rsvpService.ts`, `QuizDetailClient.tsx`.

### C. Member Management & Security

1. **Secure PIN Storage Upgrade & Seamless Migration (`#C.1`):**
   - **Status:** `[ ] Open (Tier 2 Quality Gate)`
   - Upgrade PIN hashing from unsalted SHA-256 to a salted slow hash (e.g. `scrypt` or `bcrypt`) to protect offline database dumps from rainbow table precomputation.
   - Provide a seamless transparent migration (upgrade hash upon next member login) so zero existing PINs are disrupted.
   - **Scope:** `authService.ts`, `authActions.ts`, DB schema.
2. **Member Lifecycle & Deactivation (Soft-Delete) (`#C.2`):**
   - **Status:** `[ ] Open (Isolated Milestone with #C.3)`
   - Ability to archive/deactivate departing members without breaking historical quiz lineups or past records.
3. **Member Contact Details & Privacy-Safe Editing (`#C.3`):**
   - **Status:** `[ ] Open (Isolated Milestone with #C.2)`
   - Ability to store contact info (phone/email) and edit member details. Requires explicit privacy design regarding sensitive personal data (GDPR) and decoupled storage.
4. **Hard Delete with Confirmation (`#C.4`):**
   - **Status:** `[ ] Open (Tier 2)`
   - Provide an explicit "Permanently Delete Quiz" action in the admin quiz editor with confirmation modal to cleanly erase mistakenly created or test quizzes.
   - **Scope:** `quizService.ts`, `EditQuizDialog.tsx`, admin actions.

### D. Post-Quiz Evaluation & Historical Insights

1. **Smart Historical Suggestion When Entering a New Quiz (`#D.1`):**
   - **Status:** `[ ] Open (Deferred / Low Priority)`
   - Checks if the team previously participated in past editions of an annual quiz and displays prior ratings/notes on the entry screen. Deferred until the app has accumulated multiple seasons of historical data.

### E. Infrastructure, Backups & CI/CD

1. **Major Upgrade Strategy (Prisma 7 & TypeScript 7) (`#E.1`):**
   - **Status:** `[ ] Open (Deferred)`
   - Dependabot grouping and semver-major ignores are active. Planned migration will execute once Next.js and `@typescript-eslint` release official peer support.
2. **Playwright E2E Browser Smoke Suite — Remaining Journeys (`#E.4`):**
   - **Status:** `[ ] Open (Tier 2)`
   - Follow-up to `v2.15.0`. Add remaining browser smoke journeys for:
     1. **Invite claim:** `/auth/join` -> `/auth/set-pin`
     2. **Flyer upload:** `/quizzes/new` + upload pipeline
     3. **Reserve promotion:** Capacity overflow & automatic promotion on decline
     4. **Feedback submission:** `FeedbackWidget` -> submission
   - **Scope:** `tests/e2e-browser/`.
3. **Multi-Instance / Multi-Team Hosting & URL Routing on Dokploy (`#E.6`):**
   - **Status:** `[ ] Open (Low Priority; ADR 0012)`
   - Evaluates hosting isolated quiz teams on Dokploy. Recommended strategy is isolated subdomains with dedicated Compose stacks.
4. **Autonomous AI Exploratory Testing Agent (`#E.7`):**
   - **Status:** `[ ] Open (Tooling Backlog)`
   - On-demand local Playwright + LLM exploratory testing script against an isolated test database. Excluded from CI.
5. **On-Demand Penetration Testing (Strix Open Source) (`#E.9`):**
   - **Status:** `[ ] Open (Tooling Backlog)`
   - Pre-release Dockerized Strix agent targeting an isolated test instance and `docs/api/openapi.yaml` to probe auth and injection vulnerabilities. Excluded from CI.

### F. Quiz Entry, UX & Visual Polish

1. **Date & Time Input Flexibility (Calendar Picker & Time Selector) (`#F.1`):**
   - **Status:** `[ ] Open (Deferred)`
   - Deferred until members report friction typing dates/times.
2. **Duplicate Quiz Detection on Entry (`#F.2`):**
   - **Status:** `[ ] Open (Low Priority / Parked)`
   - Warn on duplicate entry. Parked as no accidental duplicates have occurred in real-world usage.
3. **Quiz Schedule & Date Conflict Indicator (`#F.3`):**
   - **Status:** `[ ] Open (Low Priority / Parked)`
   - Ambient dashboard warning for overlapping event dates. Parked as no scheduling collisions have occurred.
4. **App Maintainer Feedback Alert via Resend & Admin Role Separation (`#F.4`):**
   - **Status:** `[ ] Open (High Priority / Tier 1)`
   - **Feedback:** Admins do not proactively check `/admin/feedback`. Furthermore, there are two distinct admin roles:
     1. **Team Admin / Captain:** Manages friends, roster PINs, team name/branding, and game night lineups.
     2. **App Maintainer / Tech Admin (Developer/DevOps):** Maintains hosting infrastructure, databases, backups, and diagnoses technical bugs or system errors.
   - **Requirement:**
     - **Email Alerts to Maintainer:** When a team member submits feedback/bugs via `FeedbackWidget.tsx`, route an immediate email notification via Resend directly to the configured App Maintainer email (`MAINTAINER_EMAIL` / `TECH_ADMIN_EMAIL`), bypassing team captains.
     - **Remove Feedback from Team Hub:** Move the feedback view out of the team admin dashboard (`/admin/feedback`) so regular team admins do not see technical reports or device screenshots.
     - **Maintainer Inspection Portal:** Prepare an isolated maintainer-only inspection view/token or separate maintenance portal accessible exclusively to app maintainers.
   - **Scope:** `src/actions/feedbackActions.ts`, email service / Resend client, `src/app/admin/page.tsx`, maintainer route / access guard.
5. **Custom Team Logo Upload & Header Branding (`#F.5`):**
   - **Status:** `[ ] Open (Nice to Have / Low Priority)`
   - Upload team crest/logo image in `/admin/settings` to display in the header.
6. **Responsive Tablet & Smartphone Rotation Layout Optimization (`#F.6`):**
   - **Status:** `[ ] Open (High Priority / Tier 1 — Confirmed Need)`
   - **Feedback:** Single-column mobile layout underutilizes screen space when phones are rotated horizontally or viewed on tablets.
   - **Requirement:**
     - Multi-column grid (`md:grid-cols-2`, `lg:grid-cols-3`) for dashboard quiz lists on wider screens.
     - Split-view layout on `/quizzes/[id]` (quiz details & actions side-by-side with team lineup and reserve roster).
     - Responsive optimization for headers and action toolbars in landscape viewports.
   - **Scope:** `src/app/layout.tsx`, `QuizCard.tsx`, `QuizDetailClient.tsx`, `TeamLineup.tsx`.
