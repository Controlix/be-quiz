# Pub Quiz App (BE-Quiz) — Roadmap & Feature Backlog

**Current App Version:** `v2.10.0` (Availability, PIN Brute-Force, Anti-Abuse & Endpoint Authorization Hardening)  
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

To maximize development impact, enforce uncompromising architectural quality, and protect service stability, backlog items are ranked from highest to lowest value based on the following explicit criteria hierarchy:

1. **Operational Risk, Infrastructure, Availability & Storage Limits:** Preventing deployment failures, service outages, PIN brute-forcing/abuse, and platform disk or API quota exhaustion.
2. **Code Quality, Security & Architectural Integrity:** Establishing automated guardrails, dead code elimination, whole-project static analysis (Knip), zero unauthenticated Server Action RPC endpoints, and preventing bundle bloat _before_ building new features.
3. **Core Admin & Real-World Team Workflow:** Eliminating high-friction administrative surgery (e.g., manual database edits for typos) and supporting game-night team logistics (venue navigation, registration reset).
4. **Data Integrity & Concurrency Safeguards:** Freezing lineups upon quiz start, avoiding duplicate event entries, and preventing double-booked player conflicts.
5. **Mobile Ergonomics & Admin Quality of Life:** Reducing recurring input friction (date/time pickers), responsive rotation/tablet layouts, and member soft-deletes.
6. **Dependency Hygiene & Tooling Automation:** Dependabot grouping configurations, confirmation dialogs, and automated housekeeping.
7. **Visual Polish & Speculative Features:** Aesthetic enhancements (branding, fractional stars, capacity icons) and features already handled naturally (WhatsApp carpooling).

### Value Ranking Summary

| Rank   | Item                                                                                              | Category           | Key Benefit                                                      |
| :----- | :------------------------------------------------------------------------------------------------ | :----------------- | :--------------------------------------------------------------- |
|        | **Tier 1 — Resilience & Core Workflow**                                                           |                    |                                                                  |
| **1**  | **[#E.2 Automated PostgreSQL & Uploads Backup](#e-infrastructure-backups--cicd)**                 | Resilience         | Protects self-hosted Dokploy DB & `/uploads` volume off-site     |
| **2**  | **[#E.3 CI Parity & Docker Compose Smoke Test](#e-infrastructure-backups--cicd)**                 | CI / Resilience    | Catches broken Docker builds/uploads before Dokploy deploy       |
| **3**  | **[#A.5 Flexible Registration Channels](#a-integrations--logistics)**                             | Core Admin         | Supports website, form, Facebook, QR & other signup methods      |
| **4**  | **[#F.1 Date & Time Input Picker](#f-quiz-entry-ux--visual-polish)**                              | Admin Ergonomics   | Eliminates manual typing of dates/times on mobile                |
| **5**  | **[#F.4 Admin Unread Feedback Indicator](#f-quiz-entry-ux--visual-polish)**                       | Core Admin         | Ambient badge ensures member bugs & feedback aren't missed       |
|        | **Tier 2 — E2E Browser Safety & Quick Wins**                                                      |                    |                                                                  |
| **6**  | **[#E.4 Playwright E2E Browser Smoke Suite](#e-infrastructure-backups--cicd)**                    | Quality / E2E      | Automates 5–8 core browser/cookie flows (~80% less manual QA)    |
| **7**  | **[#F.7 Valid PWA App Icons](#f-quiz-entry-ux--visual-polish)**                                   | Quick Win / PWA    | Fixes manifest console error with real 192x192 / 512x512 icons   |
| **8**  | **[#A.4 WhatsApp Share for Invites](#a-integrations--logistics)**                                 | Admin Ergonomics   | 1-tap invite link sharing via WhatsApp                           |
| **9**  | **[#D.2 Fractional Star Rating](#d-post-quiz-evaluation--historical-insights)**                   | Visual Polish      | Clipped SVG decimal stars (Spec ready)                           |
|        | **Tier 3 — Coordination, Conflicts & Game-Night Navigation**                                      |                    |                                                                  |
| **10** | **[#F.3 Quiz Schedule Conflict Indicator](#f-quiz-entry-ux--visual-polish)**                      | Event Coordination | Ambient warning for overlapping events on the calendar           |
| **11** | **[#F.2 Duplicate Quiz Detection](#f-quiz-entry-ux--visual-polish)**                              | Data Hygiene       | Prevents split RSVPs and duplicate events                        |
| **12** | **[#B.2 Same-Day Member Conflict Warning](#b-teams--headcount)**                                  | Team Operations    | Visual warning for double-booked players on registered quizzes   |
| **13** | **[#A.3 Venue Maps Integration](#a-integrations--logistics)**                                     | Player Experience  | 1-tap route navigation on quiz night (needs address spec)        |
|        | **Tier 4 — Responsive UX, Accessibility, Quality Metrics, Roster Admin & Hygiene**                |                    |                                                                  |
| **14** | **[#F.6 Responsive Tablet & Rotation Layout](#f-quiz-entry-ux--visual-polish)**                   | UX / Responsive    | Optimizes screen usage on tablets and rotated smartphones        |
| **15** | **[#E.5 Playwright A11y & Viewport Overflow Checks](#e-infrastructure-backups--cicd)**            | Quality / UX       | Automated `axe` & mobile/tablet overflow checks in Playwright    |
| **16** | **[#E.8 Sonar-Equivalent Quality, Coverage & Complexity Gates](#e-infrastructure-backups--cicd)** | Quality / CI       | Adds test coverage %, cognitive complexity & duplication gates   |
| **17** | **[#C.2 / C.3 Member Soft-Delete & Details](#c-member-management--security)**                     | Admin Management   | Clean roster management without breaking history                 |
| **18** | **[#B.3 Dynamic Capacity Icon](#b-teams--headcount)**                                             | Visual Polish      | Dynamic icon alongside player ratio                              |
| **19** | **[#F.5 Custom Team Logo & Branding](#f-quiz-entry-ux--visual-polish)**                           | Visual Polish      | Custom logo upload in settings & header                          |
| **20** | **[#C.1 Secure PIN Storage Upgrade](#c-member-management--security)**                             | Security Hygiene   | Offline DB-leak salted/scrypt PIN hash (complements `v2.10.0`)   |
|        | **Tier 5 — Heavy v2 Architecture, Scheduled Tooling & Speculative / Deferred**                    |                    |                                                                  |
| **21** | **[#B.1 Multiple Teams per Quiz](#b-teams--headcount)**                                           | Team Operations    | Major v2 refactor: allows fielding 2 teams when 8 people sign up |
| **22** | **[#A.2 Public Share Preview](#a-integrations--logistics)**                                       | Growth / Subbing   | Shareable preview link for WhatsApp group chats                  |
| **23** | **[#C.4 Hard Delete with Confirmation](#c-member-management--security)**                          | Admin Utility      | Permanent removal of test/erroneous entries                      |
| **24** | **[#E.1 Scheduled Prisma 7 & TS 7 Migrations](#e-infrastructure-backups--cicd)**                  | CI / CD            | Coordinated migration path (Dependabot guards active)            |
| **25** | **[#E.7 Autonomous AI Exploratory Testing Agent](#e-infrastructure-backups--cicd)**               | Quality / AI QA    | On-demand exploratory bug discovery on isolated test instance    |
| **26** | **[#A.1 Carpooling & Ride-Sharing](#a-integrations--logistics)**                                  | Feature            | Complex; already handled organically in WhatsApp                 |
| **27** | **[#D.1 Smart Historical Suggestion](#d-post-quiz-evaluation--historical-insights)**              | Insights           | Suggests past ratings on entry (Deferred)                        |
| **28** | **[#E.6 Multi-Team Hosting & URL Routing on Dokploy](#e-infrastructure-backups--cicd)**           | Infrastructure     | Isolated Compose stacks (subdomain vs. `basePath`; ADR 0012)     |

### Tier Guide

- **Tier 1 (Resilience & Core Workflow):** Protects production data and deployments while removing high-friction daily team and admin bottlenecks.
- **Tier 2 (E2E Browser Safety & Quick Wins):** High-ROI automated browser coverage paired with small, spec-ready polish wins.
- **Tier 3 (Coordination, Conflicts & Game-Night Navigation):** Prevents split RSVPs or double-booked lineups and streamlines venue navigation on quiz night.
- **Tier 4 (Responsive UX, Accessibility, Quality Metrics, Roster Admin & Hygiene):** Tablet/landscape layouts, automated a11y/code-quality gates, member lifecycle management, and low-urgency branding/security hygiene.
- **Tier 5 (Heavy v2 Architecture, Scheduled Tooling & Speculative / Deferred):** Large schema refactors, scheduled major dependency migrations, optional on-demand tooling, and deferred ideas.
  - _(Note: Visual screenshot regression, live AI Vision CI tests, and load/stress testing were evaluated and explicitly excluded at current scale per [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md).)_

---

## Feature & Architecture Backlog

### A. Integrations & Logistics

1. **Carpooling & Ride-Sharing:** Allow members to indicate if they can drive (with seat counts) and assign passengers to cars, replacing ride discussions in WhatsApp.
2. **Public / Unauthenticated Share Preview:** A minimal read-only preview link for WhatsApp so non-members can view public event details (date, venue, spots left) without seeing personal friend rosters or requiring a login.
3. **Venue Maps Integration & Navigation (`#A.3`):**
   - **Status:** `[ ] Open (Postponed / Needs Address vs. Nickname Spec)`
   - **Feedback:** Users have to manually copy-paste the venue address into their navigation app.
   - **Requirement:**
     - Tapping the venue/address on quiz cards or detail views opens Google Maps / Apple Maps / Waze with direct route navigation.
     - **Edge Case & Real-World Nuance:** Locations frequently use informal nicknames or private homes (e.g. _"Bij Peter thuis"_) rather than official street addresses or registered venues, which fail on blind Google Maps queries.
     - Requires a clear design decision on whether to support an optional dedicated address/maps URL field or detect addresses before rendering clickable navigation links.
   - **Scope:** `QuizCard.tsx`, `QuizDetailClient.tsx`, quiz form / schema.
4. **WhatsApp Share for Member Invites (`#A.4`):**
   - **Status:** `[ ] Open`
   - **Feedback:** Copying invite links manually is tedious when onboarding friends via WhatsApp.
   - **Requirement:** In `/admin/members` (when adding a member or viewing an active invite link), provide a direct 1-tap "Deel via WhatsApp" button that pre-fills a friendly greeting and their join link.
   - **Scope:** `/admin/members` management screen.
5. **Flexible Quiz Registration Channels (Website, Forms, Facebook, QR Codes & Other) (`#A.5`):**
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
3. **Dynamic Capacity Icon for Player Count (`#B.3`):**
   - **Status:** `[ ] Open`
   - **Feedback:** The static group icon (`👥`) doesn't give an immediate visual hint on whether a quiz is full or still seeking players.
   - **Requirement:**
     - Dynamically update the icon displayed alongside the player ratio (`attending / max`, e.g. on quiz cards and headers):
       - **Full / Complete:** Display a full/complete indicator (e.g. `UserCheck` or checkmark badge).
       - **Open / Seeking:** Display an open/seeking indicator (e.g. `UserPlus` or `Users` with spots remaining).
   - **Scope:** `QuizCard.tsx` and `TeamLineup.tsx`.

### C. Member Management & Security

1. **Secure PIN Storage Upgrade & Seamless Migration (`#C.1`):**
   - Upgrade PIN hashing from unsalted SHA-256 to a secure, brute-force-resistant mechanism (e.g. `bcrypt` or per-user salted hashing) so that 4-digit PINs cannot be precomputed or looked up via rainbow tables if database access is ever compromised.
   - Provide a seamless migration (precomputing existing hashes or migrating on login) so no PINs are invalidated and zero users are disrupted.
   - _Relation to `v2.10.0` (`#C.6`):_ `#C.1` hardens offline database dumps; online PIN guessing and login hijacks shipped in `v2.10.0`.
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
2. **Read-Only Fractional Star Rating Component (`#D.2`):**
   - **Status:** `[ ] Spec Ready: [docs/superpowers/specs/2026-11-15-fractional-star-rating-design.md](superpowers/specs/2026-11-15-fractional-star-rating-design.md)`
   - **Feedback:** Aggregate post-quiz ratings calculate decimal scores (e.g. `4.35` / 5), but read-only star displays currently lack continuous decimal precision.
   - **Requirement:**
     - Render arbitrary decimal ratings by layering a percentage-clipped foreground star over a full-width background star.
     - Pure SVG + Tailwind implementation avoiding dynamic JIT class compilation issues and SVG squishing.
     - Integrate into `QuizRatingWidget.tsx` (team score footer & visitor view) and `QuizCard.tsx`.
   - **Scope:** `src/components/ReadOnlyStarRating.tsx`, `QuizRatingWidget.tsx`, `QuizCard.tsx`.

### E. Infrastructure, Backups & CI/CD

1. **Major Upgrade Strategy (Prisma 7 & TypeScript 7):**
   - **Status:** `[ ] Open (Deferred — Dependabot grouping & semver-major ignores active in .github/dependabot.yml)`
   - **Background:** Previously, unconstrained Dependabot PRs split `prisma` from `@prisma/client` (`PR #13`, `PR #7`) and attempted breaking major bumps (`TypeScript 7`, `PR #11`). `.github/dependabot.yml` now groups `prisma` + `@prisma/client` together and ignores `version-update:semver-major` for `prisma`, `@prisma/client`, and `typescript`.
   - **Remaining Planned Work:**
     1. **Planned Prisma 7 Migration (When Scheduled):** Upgrade both `prisma` and `@prisma/client` together, migrate `DATABASE_URL` and `seed` config from `prisma/schema.prisma` / `package.json` into `prisma.config.ts`, configure `@prisma/adapter-pg` in `src/lib/db.ts` and `prisma/seed.ts`, refactor `@prisma/client` imports to the generated client output, and update `Dockerfile`.
     2. **TypeScript 7 Ecosystem Alignment:** Defer upgrading to TypeScript 7 until `@typescript-eslint` and Next.js release official peer support.
2. **Automated PostgreSQL & Uploads Backup (+ Restore Verification):**
   - **Status:** `[ ] Spec Ready: [docs/superpowers/specs/2026-12-06-automated-backups-design.md](superpowers/specs/2026-12-06-automated-backups-design.md)` (Aligned with [ADR 0014](adr/0014-automated-dokploy-s3-backups.md))
   - **Problem / Risk:** Following the move to Dokploy (`ADR 0010`), both the PostgreSQL database (`postgres_data`) and local uploaded assets (`uploads_data` at `/app/public/uploads`) reside on a single VPS with only manual `pg_dump` instructions in `DEPLOYMENT.md`. A VPS disk failure or accidental/malicious destructive change would risk permanent data/asset loss (complements the preventive anti-abuse guardrails shipped in `v2.10.0`).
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
   - **Status:** `[ ] Open` (Aligned with [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md); pairs with `#F.6`)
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
8. **Sonar-Equivalent Code Quality, Coverage & Complexity Gates (`#E.8`):**
   - **Status:** `[ ] Open (Needs Spec)` (Aligned with [ADR 0004](adr/0004-code-quality-and-security-tooling.md) & [ADR 0011](adr/0011-testing-strategy-and-scope-boundaries.md))
   - **Existing Baseline:** SAST (`CodeQL`), secret scanning (`Gitleaks`, `secretlint`), CVE auditing (`audit-ci`), dead-code analysis (`knip`, `knip:prod`), type checking (`tsc --noEmit`), and Next.js/TS ESLint + Prettier are already active.
   - **Remaining Gaps vs. SonarQube:** No automated **test coverage %** reporting/thresholds (`vitest.config.ts`), no **cognitive complexity / code-smell rules** (`eslint.config.mjs`), and no **copy-paste duplication %** check.
   - **Options to Evaluate at Spec Time:**
     - **Option A (Node-Native "Sonar in CI" — Fits `ADR 0004` / `ADR 0011`):** Add `@vitest/coverage-v8` (`lcov` + thresholds), `eslint-plugin-sonarjs` (SonarSource's cognitive complexity & maintainability rules inside ESLint), `jscpd` (copy-paste duplication threshold), and optionally tighten `eslint.config.mjs` to `tseslint.configs.recommendedTypeChecked`. Zero extra servers or recurring cost.
     - **Option B (SonarQube Cloud / Self-Hosted Community Build):** Connect `SonarSource/sonarqube-scan-action` in `.github/workflows/ci.yml` ingesting Vitest `lcov.info` for PR decoration and Quality Gates (free on SonarQube Cloud for public repos; self-hosted `sonarqube:community` requires 2–4 GB RAM and should not be co-located on the small Dokploy app VPS).
   - **ADR Note (At Spec Time):** Evaluate whether new quality gates/tooling require amending `ADR 0004` and/or `ADR 0011`.
   - **Scope:** `package.json`, `vitest.config.ts`, `eslint.config.mjs`, `.github/workflows/ci.yml`.

### F. Quiz Entry, UX & Visual Polish

1. **Date & Time Input Flexibility (Calendar Picker & Time Selector) (`#F.1`):**
   - **Status:** `[ ] Open`
   - **Feedback:** Typing dates manually in `DD/MM/YYYY` format can be slow on mobile.
   - **Requirement:**
     - Support both typing the date directly and tapping a calendar icon/button to open an interactive visual date picker.
     - Provide an easy time selection mechanism alongside text entry (e.g. native time picker dropdown or quick preset buttons like `19:30`, `20:00`, `20:30`, `14:00`).
   - **Scope:** `QuizMetadataFields.tsx`, `QuizEntryForm.tsx`, and `EditQuizDialog.tsx`.
2. **Duplicate Quiz Detection on Entry (`#F.2`):**
   - **Status:** `[ ] Open`
   - **Feedback:** Accidental duplicate quizzes can split RSVPs and cause confusion.
   - **Requirement:** Warn the user when creating a quiz if another quiz already exists on the same date or at the same venue.
   - **Scope:** `QuizEntryForm.tsx` and `quizService.ts`.
3. **Quiz Schedule & Date Conflict Indicator (`#F.3`):**
   - **Status:** `[ ] Open`
   - **Feedback:** Multiple quizzes can be entered on the same date (or overlapping times). Coordinators need immediate ambient awareness on the dashboard when scheduling collisions exist.
   - **Requirement:**
     - Detect when two or more active quizzes share the same date.
     - Display a visible indicator or warning badge on affected quiz cards and detail views (e.g., _"⚠️ Datumconflict: 2 quizzen gepland op deze datum"_).
     - Provide a 1-tap view or link to inspect the conflicting quiz(zes).
   - **Scope:** `QuizCard.tsx`, `QuizDetailClient.tsx`, `quizService.ts`.
4. **Admin Unread Feedback Indicator (Badge & Alert) (`#F.4`):**
   - **Status:** `[ ] Open`
   - **Feedback:** When teammates submit bug reports, glitches, or suggestions via the floating in-app feedback widget, administrators have no ambient notification and must manually navigate to `/admin/feedback` to discover them.
   - **Requirement:**
     - Display an ambient unread count badge (e.g. amber or red counter pill) beside the "Beheer" navigation trigger and on `/admin` menu links whenever unreviewed feedback submissions exist.
     - Clear or update the badge count as feedback items are inspected or dismissed in `/admin/feedback`.
   - **Scope:** `src/components/QuizzesDashboard.tsx`, `AdminFeedbackClient.tsx`, feedback domain queries.
5. **Custom Team Logo Upload & Header Branding (`#F.5`):**
   - **Status:** `[ ] Open`
   - **Feedback:** Teams want custom visual branding beyond the team name string configured in `/admin/settings`.
   - **Requirement:**
     - Allow administrators to upload a team crest/logo image in `/admin/settings` (persisted to storage via local volume or Vercel Blob).
     - Display the team logo in the main navigation header beside the dynamic team name, on unauthenticated share preview cards, and in PWA manifest metadata.
     - Fall back gracefully to a default quiz icon if no custom logo is uploaded.
   - **Scope:** `/admin/settings`, `QuizzesDashboard.tsx`, `TeamSetting` schema & storage service.
6. **Responsive Tablet & Smartphone Rotation Layout Optimization (PWA Landscape) (`#F.6`):**
   - **Status:** `[ ] Open`
   - **Source:** User Feedback Intake (`[docs/superpowers/feedback/inbox/2026-11-15-tablet-responsive-screen-optimization.md](superpowers/feedback/inbox/2026-11-15-tablet-responsive-screen-optimization.md)`)
   - **Feedback:** When rotating a smartphone to landscape or viewing the app on a tablet (iPad, Android tablet), the single-column portrait layout underutilizes screen space with excessive vertical scrolling and wide empty margins.
   - **Requirement:**
     - Adapt `/quizzes` card lists to responsive multi-column grids (`md:grid-cols-2`, `lg:grid-cols-3`) on tablet and landscape screens.
     - Adapt `/quizzes/[id]` to a responsive split-view on wider screens (e.g. side-by-side quiz overview/actions and team lineup/reserve roster).
     - Optimize sticky headers, action toolbars, and modal dialogs for constrained viewport heights in landscape mode (`landscape:` or `max-h` CSS utilities).
     - Verify PWA manifest settings (`manifest.json` / Next.js metadata) support natural rotation (`"orientation": "any"` or `"natural"`).
   - **Scope:** `src/app/layout.tsx`, `QuizCard.tsx`, `QuizDetailClient.tsx`, `TeamLineup.tsx`, `public/manifest.json`.
7. **Valid PWA App Icons (`icon-192.png` & `icon-512.png`) (`#F.7`):**
   - **Status:** `[ ] Open`
   - **Feedback:** Browser DevTools reports `Error while trying to use the following icon from the Manifest: /icon-192.png (Resource size is not correct - typo in the Manifest?)`.
   - **Root Cause:** `public/manifest.json` declares `192x192` and `512x512` PNG icons, while `public/icon-192.png` and `public/icon-512.png` are currently `1x1` pixel placeholder PNG files.
   - **Requirement:**
     - Replace `public/icon-192.png` and `public/icon-512.png` with valid `192x192` and `512x512` PNG app icons matching `public/manifest.json` (and optionally align with `#F.5` custom branding).
   - **Scope:** `public/icon-192.png`, `public/icon-512.png`, `public/manifest.json`.
