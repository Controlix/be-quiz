# Pub Quiz App (BE-Quiz) — Roadmap & Feature Backlog

**Current App Version:** `v2.21.1` (App Version Footer)  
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
  - Core actions: viewing upcoming quizzes, RSVPing (_"Ik doe mee"_ / _"Ik pas"_), seeing team lineups & reserves, quick WhatsApp sharing, 1-tap native calendar sync, snapping/uploading flyers, and optional bug/feedback reporting (when `ENABLE_FEEDBACK=true`).
  - Keeps the mobile UI lightweight, clean, and distraction-free without complex administrative overhead.
- **Desktop Focus (Admin & Back-Office):**
  - Heavy administrative tasks are naturally suited for a desktop browser with keyboard and larger screen space.
  - Desktop actions: detailed quiz entry and editing, bulk flyer upload analysis, member roster management & role assignments, and configuring shared team calendars or settings. (Maintainer feedback triage lives externally in PocketBase per [ADR 0016](./adr/0016-external-pocketbase-feedback-backend.md).)

---

## Prioritized Backlog by Business & Operational Value

Backlog items are ranked from highest to lowest based on user-validated priority, practical pain points, and system resilience:

### Value Ranking Summary

| Rank   | Item                                                                                     | Category           | Key Benefit                                                                          |
| :----- | :--------------------------------------------------------------------------------------- | :----------------- | :----------------------------------------------------------------------------------- |
|        | **Tier 1 — High Impact & Active Needs**                                                  |                    |                                                                                      |
| **1**  | **[#C.2 Member Lifecycle & Deactivation](#c-member-management--security)**               | Data Architecture  | Deactivate departing members safely without breaking past quiz records               |
| **2**  | **[#C.4 Protected Hard Delete with Safeguards](#c-member-management--security)**         | Admin Utility      | Permanent removal of test/erroneous quiz entries with participation guards           |
| **3**  | **[#A.4 Unified Native Web Share across Quizzes & Invites](#a-integrations--logistics)** | Ergonomics / Share | Native OS share sheet (`navigator.share`) with fallback for lineups & member invites |
|        | **Tier 2 — Automated Quality & Security Hygiene**                                        |                    |                                                                                      |
| **4**  | **[#E.4 Playwright E2E Remaining Journeys](#e-infrastructure-backups--cicd)**            | Quality / E2E      | Follow-up journeys (`invite claim`, `flyer upload`, `reserve promotion`)             |
|        | **Tier 3 — Explorations & Dedicated Isolations**                                         |                    |                                                                                      |
| **5**  | **[#A.6 Native / Lightweight QR Handling for Flyers](#a-integrations--logistics)**       | Flyer Scanning     | Native BarcodeDetector or isolated QR image display without heavy bundle baggage     |
|        | **Tier 4 — Nice-to-Have Backlog & Low-Urgency Preventive Safeguards**                    |                    |                                                                                      |
| **6**  | **[#F.3 Quiz Schedule Conflict Indicator](#f-quiz-entry-ux--visual-polish)**             | Event Coordination | Ambient warning for overlapping events (no active collisions encountered)            |
| **7**  | **[#F.2 Duplicate Quiz Detection](#f-quiz-entry-ux--visual-polish)**                     | Data Hygiene       | Warning on duplicate entry (no active collisions encountered)                        |
| **8**  | **[#B.2 Same-Day Member Conflict Warning](#b-teams--headcount)**                         | Team Operations    | Visual warning for double-booked players (no active collisions encountered)          |
| **9**  | **[#F.5 Custom Team Logo & Branding](#f-quiz-entry-ux--visual-polish)**                  | Visual Polish      | Custom logo upload in settings & header (nice to have)                               |
|        | **Tier 5 — Heavy Architecture, Developer Tooling & Speculative / Deferred**              |                    |                                                                                      |
| **10** | **[#B.1 Multiple Teams per Quiz](#b-teams--headcount)**                                  | Team Operations    | Fielding Team A + Team B (parked: currently focused on fielding 1 full squad)        |
| **11** | **[#A.2 Public Share Preview](#a-integrations--logistics)**                              | Growth / Subbing   | Shareable preview link for WhatsApp groups without login                             |
| **12** | **[#F.1 Date & Time Input Picker](#f-quiz-entry-ux--visual-polish)**                     | Admin Ergonomics   | Calendar picker / time selector (deferred: no user complaints received)              |
| **13** | **[#E.1 Scheduled Prisma 7 & TS 7 Migrations](#e-infrastructure-backups--cicd)**         | CI / CD            | Coordinated migration path when upstream packages mature                             |
| **14** | **[#E.7 Autonomous AI Exploratory Testing Agent](#e-infrastructure-backups--cicd)**      | Quality / AI QA    | On-demand exploratory bug discovery on isolated test instance                        |
| **15** | **[#E.9 On-Demand Penetration Testing (Strix)](#e-infrastructure-backups--cicd)**        | Security / QA      | Adversarial auth, BOLA & upload probing on isolated test stack                       |
| **16** | **[#A.1 Carpooling & Ride-Sharing](#a-integrations--logistics)**                         | Feature            | Handled naturally in WhatsApp                                                        |
| **17** | **[#D.1 Smart Historical Suggestion](#d-post-quiz-evaluation--historical-insights)**     | Insights           | Suggests past ratings on entry (deferred: needs multiple seasons of data)            |
| **18** | **[#E.6 Multi-Team Hosting & URL Routing on Dokploy](#e-infrastructure-backups--cicd)**  | Infrastructure     | Isolated Compose stacks per team on Dokploy (low prio)                               |
| **19** | **[#C.8 Retire Legacy SHA-256 PIN Migration Fallback](#c-member-management--security)**  | Security Cleanup   | Remove temporary SHA-256 PIN fallback & session invalidation once all users migrate  |

### Implementation Effort & AI Token Cost Tracking

Estimated vs. actual implementation time, turns, and Google Gemini 4 Hydrogen token costs are tracked permanently in [`docs/superpowers/audit/implementation-costs.md`](./superpowers/audit/implementation-costs.md) so historical figures remain preserved after shipped items leave this backlog.

### Tier Guide

- **Tier 1 (High Impact & Active Needs):** User-requested features that solve direct operational bottlenecks (such as Google Maps/Calendar address sync).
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
3. **Unified Native Web Share across Quizzes & Member Invites (`#A.4`):**
   - **Status:** `[ ] Open (Tier 1)`
   - Replace WhatsApp-locked deep links with the device-native Web Share API (`navigator.share`) across the application:
     1. **Member Onboarding & PIN Reset (`/admin/members`):** Provide a direct 1-tap "Deel Link" action alongside clipboard copy for new invite links and PIN reset links.
     2. **Quiz Detail & Team Lineup (`ActionToolbar.tsx`):** Transform the "Deel via WhatsApp" action into a native "Deel Quiz" sheet allowing players to share quiz details and lineups to WhatsApp, Signal, Messages, Mail, or any installed app.
     3. **Progressive Fallback:** Seamlessly fallback to opening the web WhatsApp link (`https://wa.me/?text=...`) or clipboard copy on desktop browsers where the Web Share API is unavailable.
   - **Scope:** `src/features/sharing/`, `src/lib/whatsapp.ts`, `src/components/ActionToolbar.tsx`, `src/components/MemberRosterClient.tsx`.
4. **Native / Lightweight QR Code Handling for Flyers (`#A.6`):**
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

1. **Member Lifecycle & Deactivation (Soft-Delete) (`#C.2`):**
   - **Status:** `[ ] Open (Tier 1)`
   - Provide an admin-controlled capability to deactivate departing members without breaking historical quiz lineups, past attendances, or submitted evaluations.
   - **Invariants & Safeguards:**
     - Preserve 100% of relational integrity (all foreign keys and historical records remain attributed).
     - Display an inactive badge or label in the UI driven by an `isActive` boolean/status flag (keeping the member's true database name untouched).
     - Prevent identity conflation or accidental merging when members share identical display names.
     - Immediately revoke active sessions and block PIN authentication and all interactive actions (RSVPing, commenting, joining lineups, rating).
     - Provide complete reversibility: admins can cleanly reactivate members at any future time.
   - **Scope:** `src/services/memberService.ts`, `src/app/admin/members/`, `src/lib/auth.ts`, `src/components/MemberRosterClient.tsx`, Prisma schema.
2. **Protected Hard Delete with Deletion Safeguards (`#C.4`):**
   - **Status:** `[ ] Open (Tier 1)`
   - Provide an explicit "Permanently Delete Quiz" action in the admin quiz editor with confirmation modal to cleanly erase mistakenly created, duplicate, or test quizzes.
   - **Invariants & Safeguards:**
     - **Strict Deletion Block (Upcoming):** Prohibited if the quiz is planned (upcoming) and our team was officially enrolled (`registeredAt !== null`).
     - **Strict Deletion Block (Past):** Prohibited if the quiz has already occurred and our team participated (protecting historical attendance, team lineups, and ratings).
     - **Permitted Deletion:** Disposable/uncommitted entries, test records, or erroneous drafts where the team never enrolled or participated.
   - **Scope:** `src/services/quizService.ts`, `src/components/EditQuizDialog.tsx`, admin quiz actions.
3. **Retire Legacy Unsalted SHA-256 PIN Migration Fallback (`#C.8`):**
   - **Status:** `[ ] Open (Tier 5 — Security Cleanup; Follow-up to #C.1)`
   - After sufficient time in production for every active `Member` to log in once (verified by confirming zero `Member.pinHash` rows match `^[0-9a-f]{64}$`), remove the temporary legacy SHA-256 fallback in `verifyPin` (`src/lib/crypto.ts`), `isLegacySha256PinHash` session invalidation in `validateSession` (`src/lib/auth.ts`), and the legacy SHA-256 migration test cases.
   - **Scope:** `src/lib/crypto.ts`, `src/lib/auth.ts`, `tests/unit/pinCrypto.test.ts`, `tests/auth/pinAuth.test.ts`, `tests/integration/authHardening.test.ts`.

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
4. **Custom Team Logo Upload & Header Branding (`#F.5`):**
   - **Status:** `[ ] Open (Nice to Have / Low Priority)`
   - Upload team crest/logo image in `/admin/settings` to display in the header.
