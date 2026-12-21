# Architecture Overview: be-quiz

Welcome to the **be-quiz** architecture documentation. This document outlines the high-level application architecture, subsystem boundaries, domain services, and runtime execution split between the browser and the server.

For details on compute models and deployment methods (Docker / Dokploy), see [Deployment Overview](../deployment/overview.md).  
For details on backing services, databases, storage tiers, and networking, see [Infrastructure Overview](../infrastructure/overview.md) and [Backing Services, Storage & Egress](../infrastructure/backing-services.md).

---

## 1. System Context & Overview

**be-quiz** is a collaborative quiz team coordination web application. It enables team members to organize upcoming trivia/quiz nights, track team RSVP rosters with automatic queueing, register and track team entry payments, extract quiz details directly from event flyers using AI Vision, and share event info via WhatsApp, email, or iCalendar.

```mermaid
graph TD
    subgraph BrowserClient["Frontend (Web Browser Runtime)"]
        LineupUI["Roster & Lineup ('use client')<br/>• QuizDetailClient<br/>• TeamLineup<br/>• MemberRosterClient"]
        FormsUI["Forms & Wizards ('use client')<br/>• QuizEntryForm<br/>• QuizMetadataFields<br/>• EditQuizDialog<br/>• EditQuizClient<br/>• FlyerUploader"]
        AuthUI["Auth & Modals ('use client')<br/>• LoginPinClient<br/>• FeedbackWidget<br/>• ConfirmDialog"]
        ClientCaps["CapabilitiesContext & useCapabilities<br/>(features/capabilities)"]
        ShareMod["Sharing Helpers: WhatsApp & Mailto<br/>(features/sharing)"]

        LineupUI --> ClientCaps
        LineupUI --> ShareMod
    end

    subgraph NextServer["Backend (Next.js Server Runtime)"]
        RSC["React Server Components<br/>(Layouts & Pages)"]
        Actions["Server Actions<br/>(Form Mutations & Auth Cookies)"]
        RouteHandlers["Route Handlers<br/>(Calendar .ics, Flyer OCR & Address Lookup)"]

        subgraph ServerFeatures["Server Feature Modules"]
            ServerCaps["getCapabilities()<br/>(features/capabilities)"]
            VisionMod["AI Flyer OCR<br/>(features/vision)"]
            AddressMod["Address Lookup Grounding<br/>(features/addressLookup)"]
            CalMod["iCal Feed Generator<br/>(features/calendar)"]
            SharedCalMod["Shared Google Calendar Sync<br/>(features/calendar/shared)"]
        end

        subgraph CoreServices["Core Domain Services"]
            QuizService[quizService]
            RsvpService[rsvpService]
            RegService[registrationService]
            PayService[paymentService]
        end

        subgraph CoreLib["Core Library & Persistence"]
            AuthLib[auth & crypto]
            EventBus["Domain Event Bus (pub/sub)<br/>(lib/events)"]
            PrismaClient[(Prisma ORM Client)]
        end
    end

    subgraph DataAndExternal["Backing Stores & External Services"]
        Postgres[(PostgreSQL Database)]
        StorageTarget[Asset Storage: Persistent Local Volume /app/public/uploads]
        AIModels[Google Gemini / OpenAI Vision APIs]
        GoogleCalendarAPI["Google Calendar API (Shared Team Calendar)"]
        PocketBase["External PocketBase (Feedback & Alerts)"]
    end

    %% Network & Protocol Boundaries
    RSC -->|HTML & RSC Stream| BrowserClient
    LineupUI -->|RSVP & Queue Mutations| Actions
    FormsUI -->|Form Submissions| Actions
    AuthUI -->|PIN Auth & Feedback| Actions
    BrowserClient -->|HTTP GET / POST| RouteHandlers

    %% Internal Server Wiring
    RSC --> ServerCaps
    RSC --> CoreServices
    Actions --> CoreServices
    Actions -.->|Append-Only Intake (ENABLE_FEEDBACK)| PocketBase
    RouteHandlers --> VisionMod
    RouteHandlers --> AddressMod
    RouteHandlers --> CalMod

    %% Event Bus & Decoupled Integrations
    CoreServices -->|Async Domain Events| EventBus
    EventBus -.->|Subscribes to Events| SharedCalMod
    SharedCalMod -->|CalendarEventMapping| PrismaClient
    SharedCalMod -.->|Service Account REST| GoogleCalendarAPI

    VisionMod -.-> AIModels
    AddressMod -.-> AIModels
    VisionMod -.-> StorageTarget
    CoreServices --> CoreLib
    PrismaClient --> Postgres
```

---

## 2. Runtime Execution Boundary: Browser vs. Server

The application cleanly partitions responsibilities between code executing in the **user's browser** and code executing on the **Next.js server runtime** (running in a standalone Docker container on Dokploy):

### 2.1 What Runs in the Browser (Client Side)

- **Interactive React Components (`"use client"`):**
  - **Lineup & RSVP Controls:** `QuizDetailClient`, `TeamLineup`, `MemberRosterClient` handle user taps, instant attendance status toggles, and drag-and-drop roster reordering.
  - **Creation & Edit Wizards:** `QuizEntryForm`, `QuizMetadataFields`, `EditQuizDialog`, `EditQuizClient`, `FlyerUploader` handle drag-and-drop image uploads, clipboard pasting (`Ctrl+V`), collaborative metadata corrections, and local preview rendering before submission.
  - **Authentication:** `LoginPinClient` provides the personal 4-digit PIN keypad and instant validation feedback.
  - **Interactive Overlays:** `FeedbackWidget` (rendered only when `capabilities.feedback` is enabled, with client-side screenshot capture via `html2canvas-pro` submitting via `submitFeedbackAction` per [ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md)), `ConfirmDialog`, and dashboard tabs in `QuizzesDashboard`.
- **State Management & UI Adaptation:**
  - `CapabilitiesContext`: Consumes server-evaluated capabilities and exposes `useCapabilities()` so client components adaptively hide disabled feature buttons without visual layout shifts.
  - Pure state derivations: Attendee counts, waitlist numbers, and button states are derived on the fly from the authoritative single domain state.
- **Deep Links:** Launching native WhatsApp conversations and `mailto:` registration draft emails with pre-populated rosters.

### 2.2 What Runs on the Server Runtime

- **React Server Components (RSC):**
  - `layout.tsx` and `page.tsx` execute exclusively on the server, fetching data directly from PostgreSQL and streaming HTML/RSC payloads to the browser.
- **Server Actions (`src/actions/`):**
  - Acts as the mutation controller layer for form submissions and user actions (e.g., submitting RSVPs, overriding player statuses, updating quiz information).
  - Manages cryptographic session tokens and secure HTTP-only cookies (`auth.ts`, `crypto.ts`).
- **Route Handlers (`src/app/api/` & `src/app/uploads/`):**
  - Dynamic calendar feed generation (`/api/quizzes/[id]/calendar.ics`) streaming standard `.ics` payloads.
  - Flyer image upload endpoint (`/api/quizzes/upload-flyer`), AI flyer OCR extraction endpoint (`/api/quizzes/extract`), and web-grounded Belgian venue/address lookup endpoint (`/api/locations/lookup`).
  - Runtime local upload serving (`/uploads/[...path]`) streaming persisted images from `public/uploads/` in standalone container deployments.
- **Domain Services (`src/services/`):**
  - Contains all business rules, waitlist algorithms, roster limits, payment state transitions, and transactional queries (`rsvpService`, `quizService`, `paymentService`, `registrationService`).
  - Pure Prisma ORM interactions; completely isolated from presentation logic.
- **Protected External Integrations:**
  - Direct communication with Google Gemini or OpenAI Vision APIs using private server environment variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`).
  - Append-only server-to-server forwarding of validated feedback & screenshots to an external PocketBase instance via `submitFeedbackAction` (`src/lib/pocketbaseFeedback.ts`, `POCKETBASE_FEEDBACK_URL`, `POCKETBASE_FEEDBACK_TOKEN`) when `ENABLE_FEEDBACK=true` ([ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md)).
  - File storage writes to persistent local disk volume (`public/uploads/` for quiz flyers).

---

## 3. Technology Stack

- **Framework:** [Next.js](https://nextjs.org/) (App Router, React 19 Server Components, Server Actions)
- **Language:** TypeScript
- **Database & ORM:** PostgreSQL managed with [Prisma ORM](https://www.prisma.io/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) v4
- **Storage:** Persistent local filesystem volume mounted at `/app/public/uploads` (served via `/uploads/[...path]` per [ADR 0017](../adr/0017-decommission-vercel-exclusive-dokploy.md))
- **Testing & Coverage:** [Vitest](https://vitest.dev/) (`environment: "node"`) with `@vitest/coverage-v8` (`npm run test:coverage`, emitting `coverage/lcov.info` with enforced thresholds)
- **Code Quality & Formatting:** ESLint 10 (Flat Config) with `typescript-eslint` (`recommendedTypeChecked`), `eslint-plugin-sonarjs`, `@next/eslint-plugin-next`, Prettier with `prettier-plugin-tailwindcss`, and Knip v6 (`knip`, `knip:prod`) for dead code and unused export detection
- **Security & Quality Verification:** `secretlint` (local pre-commit secret scanning), `audit-ci` (dependency CVE auditing), `husky` + `lint-staged`, and CI-based SonarQube Cloud scanning (`SonarSource/sonarqube-scan-action`)
- **Containerization:** Multi-stage Docker build producing `.next/standalone` runner

---

## 4. Core Architectural Subsystems

### 4.1 Authentication, Roles & Player Dual-Identity

- **Session & PIN Auth:** Passwordless/PIN-based authentication for team members, using salted `scrypt` + `PIN_PEPPER` PIN hashes ([ADR 0018](../adr/0018-salted-scrypt-pin-storage-and-pepper.md)), cryptographically secure session tokens stored in the database (`Session` model), and encrypted HTTP cookies (`auth.ts`, `crypto.ts`). Legacy unsalted SHA-256 sessions are invalidated once on next visit (`validateSession`) to transparently upgrade active members on login.
- **Invite-based Onboarding:** Unique invitation links (`Invite` model) to onboard team members and read-only guests directly with pre-assigned roles (`GUEST`, `USER`, or `ADMIN`).
- **Player Dual-Identity:** In **be-quiz**, there is no detached or abstract "super-admin" persona. Administrators are active teammates who participate in quizzes, RSVP for lineups, and sit at the table alongside everyone else. An admin's personal interaction with an event (RSVPing, viewing lineups, rating) is identical to a regular member, but their session carries elevated permissions to manage team logistics and correct records.
- **Role Enforcement & Permissions:** Server Actions and Admin routes check the active session's role before executing privileged operations (e.g. member management, overrides, settings). For the complete matrix of user versus admin capabilities, start-time lockdowns, and safeguards, see [Roles & Permissions Architecture](./roles-and-permissions.md).

### 4.2 Quiz Lifecycle, Roster Concurrency & Administrative Overrides

- **Event Management:** Quizzes track scheduling, Europe/Brussels time zones, durations, locations, entry fees, and flyer assets.
- **Roster & Queueing:** Each Quiz is linked 1-to-1 with a `Team`. Members RSVP as `ATTENDING` or `DECLINED`.
- **First-Come, First-Served Queue:** When the team limit (`maxTeamSize`) is reached, excess RSVPs enter a reserve queue ordered by `queuedSince`.
- **Administrative Roster Overrides:**
  - **Intent & Real-World Logistics:** In practice, teammates often communicate cancellations, late arrivals, or last-minute substitutes via WhatsApp, phone calls, or verbally at the venue rather than opening the app themselves.
  - **Override Capabilities:** To prevent team rosters from stalling, administrators have explicit authority to act on behalf of any teammate directly from the lineup interface:
    - _Override Decline:_ Mark an attending player as declined, which automatically promotes the next reserve player in FIFO queue order.
    - _Override Attend:_ Enroll an unresponded registered teammate (via `+ Teamlid toevoegen`) or re-enroll a previously declined or reserve player into attendance.
    - _Roster Reordering:_ Drag-and-drop or re-index active attendees when specific lineup composition or table agreements require custom priority.
  - **Self-Override Invariant:** Because admins are also players, an admin can override their own status via admin controls. The client state architecture guarantees that personal RSVP buttons and roster entries stay 100% synchronized in the same render cycle (see [Client RSVP State: Single Source of Truth](./rsvp-state.md)).
- **Concurrency & Reordering:** Strict transactional updates via Prisma ensure that concurrent RSVPs, admin declines, and manual roster reordering maintain roster consistency without race conditions.

### 4.3 Capability Registry & Modular Features

The **Capability Registry (`src/features/capabilities/`)** manages modular auxiliary integrations. Every optional integration defaults to `false` and requires explicit opt-in via environment variables.

| Capability                 | Property (`AppCapabilities`) | Environment Variable                                                                   | Default | UI Impact when Disabled                                                                              | API Route Behavior                                                                                  |
| :------------------------- | :--------------------------- | :------------------------------------------------------------------------------------- | :------ | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| **AI Flyer Vision**        | `vision`                     | `ENABLE_AI_VISION=true` (plus valid `GEMINI_API_KEY` or `OPENAI_API_KEY`)              | `false` | Flyer dropzone, camera upload, and AI extraction prompt omitted; clean manual entry form shown       | `POST /api/quizzes/extract` returns `501 Not Implemented`                                           |
| **iCal / Calendar Export** | `icalExport`                 | `ENABLE_ICAL_EXPORT=true`                                                              | `false` | `.ics` download link and "Add to Google Calendar" button hidden in `ActionToolbar`                   | `GET /api/quizzes/[id]/calendar.ics` returns `501 Not Implemented`                                  |
| **Shared Google Calendar** | `sharedGoogleCalendar`       | `ENABLE_SHARED_GOOGLE_CALENDAR=true` (with valid Google credentials)                   | `false` | No direct button needed; background sync subscriber is not attached                                  | N/A (background push)                                                                               |
| **WhatsApp Lineup Share**  | `whatsappShare`              | `ENABLE_WHATSAPP_SHARE=true`                                                           | `false` | "Deel via WhatsApp" action button hidden in `ActionToolbar`                                          | N/A (client-side deep link)                                                                         |
| **Email Registration**     | `emailRegistration`          | `ENABLE_EMAIL_REGISTRATION=true`                                                       | `false` | "Mail Inschrijving" action button hidden in `ActionToolbar`                                          | N/A (client-side mailto link)                                                                       |
| **External Feedback**      | `feedback`                   | `ENABLE_FEEDBACK=true` (plus `POCKETBASE_FEEDBACK_URL` & `POCKETBASE_FEEDBACK_TOKEN`)  | `false` | Floating `FeedbackWidget` omitted from layout (`ADR 0016`)                                           | `submitFeedbackAction` rejects with `"Feedback is momenteel uitgeschakeld."`                        |
| **Address Lookup**         | `addressLookup`              | `ENABLE_ADDRESS_LOOKUP=true` (plus `GEMINI_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY`) | `false` | `"Zoek adres"` lookup button omitted from `QuizMetadataFields`; manual entry unaffected (`ADR 0019`) | `POST /api/locations/lookup` returns `501 Not Implemented`; `/api/quizzes/extract` skips enrichment |

- **Server Resolution:** Evaluated via `getCapabilities(env?: NodeJS.ProcessEnv)`.
- **Client Resolution:** Hydrated via `useCapabilities()` hook / context provider.
- **Adaptive UI Invariant:** When auxiliary buttons are disabled, the UI layout gracefully contracts to display only the core Payment and Registration controls without empty gaps or placeholder cards.
- **AI Flyer Extraction (`src/features/vision/`):** Optional module analyzing event flyers with multi-modal AI to extract event details.
- **Web-Grounded Address Lookup (`src/features/addressLookup/`):** Optional module (`ADR 0019`) enriching flyer OCR and powering manual `"Zoek adres"` lookups via Gemini `gemini-3.5-flash-lite` + `google_search` grounding without creating any dependency from `src/services/`.
- **Calendar & Sharing Helpers (`src/features/calendar/`, `src/features/sharing/`):** Optional modules for `.ics` calendar generation, WhatsApp lineup formatting, and email registration links.

### 4.4 Domain Event Bus & Asynchronous Decoupled Subscribers (`src/lib/events/`)

To preserve Core Domain Independence (Invariant 2), core domain services never invoke third-party integration APIs directly:

- **Event Bus:** A lightweight, strongly-typed in-process pub/sub event bus emits fine-grained domain events (`team.registered`, `team.registration_cancelled`, `quiz.details_updated`, `team.roster_changed`, `team.payment_changed`, `quiz.cancelled`).
- **Asynchronous Subscribers:** Feature modules (such as `src/features/calendar/shared/`) subscribe to domain events. When a subscriber is triggered, it runs asynchronously and isolates errors: failures in external APIs log structured error diagnostics without ever failing the user's action or rolling back database state.
- **Asynchronous Background Coordination:** Asynchronous promises returned by event listeners are scheduled via Next.js `after()` (`next/server`) dynamically when executed within a server action or route request context, ensuring background Google Calendar API requests and database mappings settle, while gracefully falling back to standard unblocked promises in tests and CLI scripts.
- **Chunk-Safe Singleton Lifecycle:** The in-process event bus is anchored to `globalThis.__domainEvents__` to ensure that listeners registered during server startup (`src/instrumentation.ts`) remain authoritative when Server Actions or API routes emit events from separate webpack closures.
- **Test Isolation:** The event bus provides a `clear()` method enabling pure, deterministic unit and integration testing without leftover cross-test listeners.

---

## 5. Architectural Invariants

1. **Service Layer Isolation:** Server Actions (`src/actions/`) act as controller adaptors. Complex domain rules, state transitions, and database queries live in `src/services/` to keep logic testable in isolation.
2. **Core Domain Independence:** Core domain services (`quizService`, `rsvpService`, `paymentService`, `registrationService`) have zero dependencies on auxiliary third-party APIs. The core app can operate with only PostgreSQL and Next.js.
3. **Deterministic Time Zone Handling:** All event dates are stored in UTC in the database, but formatted and computed with explicit awareness of the event's configured timezone (`Europe/Brussels` by default).
4. **Adaptive UI Contracts:** Disabled integrations are omitted from the user interface entirely, presenting a clean and purpose-built experience for each deployment mode.
5. **Database-enforced Integrity:** Foreign keys use strict constraints (`Cascade` for child sessions/RSVPs, `Restrict` for creators and registrars).
6. **Single Source of Truth for Client State:** Client components that manage or reflect domain entities (e.g. RSVPs, rosters) must maintain a single unified collection or pure reducer as the sole source of truth. Child controls, status pills, and lineup partitions must be purely derived from this single state, never stored in duplicate or parallel state arrays that can drift (see [Client RSVP State: Single Source of Truth](./rsvp-state.md)).
7. **Node-based Deterministic Testing:** The test suite operates in Vitest under `environment: "node"`. Domain rules, transitions, and state reducers must be designed and verified as pure functions or backend service integration tests. Component tests verify markup via `renderToStaticMarkup` without relying on browser DOM emulation (`@testing-library/react`, `jsdom`).
8. **Zero Secret Leakage:** Database connection strings, encryption secrets, `PIN_PEPPER`, third-party AI keys, and `POCKETBASE_FEEDBACK_TOKEN` never pass to the client bundle; all sensitive interactions are guarded by server boundaries, and **be-quiz** stores zero maintenance DB or Resend credentials ([ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md), [ADR 0018](../adr/0018-salted-scrypt-pin-storage-and-pepper.md)).
9. **Cross-Chunk In-Process Singleton Persistence:** In Next.js server runtimes where Webpack/Turbopack code-splits Server Components, Server Actions, Route Handlers, and Instrumentation into isolated module closures, any stateful in-process infrastructure intended to be shared across execution boundaries (such as database connection pools or domain event brokers) must be anchored to `globalThis`. Naive file-level `new Service()` singletons are strictly prohibited for shared runtime infrastructure because chunk isolation causes silent state divergence in serverless deployments.

---

## 6. Developer Tooling & Security Standards

To keep feedback sub-second during development while enforcing deep static analysis in CI, code quality and security verification combine fast Node-native local checks with CI-based SonarQube Cloud scanning ([ADR 0004](../adr/0004-code-quality-and-security-tooling.md), [ADR 0015](../adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md)):

- **Formatting (Single Source of Truth):** Prettier (`.prettierrc.json`) formats TypeScript, TSX, CSS, JSON, and Markdown. The `prettier-plugin-tailwindcss` plugin automatically organizes utility classes into deterministic order across all UI components.
- **Type-Aware Linting & Sonar Rules:** ESLint (`eslint.config.mjs`) uses ESLint 10 flat configuration extending `tseslint.configs.recommendedTypeChecked` (`projectService: true`, strict `no-unsafe-*` across `src/**` and `scripts/**`; relaxed only for `no-unsafe-*` and `unbound-method` in `tests/**`), `eslint-plugin-sonarjs` (`sonarjs.configs.recommended`), and `@next/eslint-plugin-next/core-web-vitals`. `eslint-config-prettier` turns off all conflicting stylistic rules so formatting is solely owned by Prettier.
- **Test Coverage Gates:** Vitest (`vitest.config.ts`) runs under `environment: "node"` with `@vitest/coverage-v8`, emitting `coverage/lcov.info` and enforcing calibrated `lines`, `statements`, `functions`, and `branches` thresholds (`npm run test:coverage`).
- **CI Quality Gate & Duplication Analysis:** GitHub Actions CI (`.github/workflows/ci.yml`) runs `SonarSource/sonarqube-scan-action` against `sonar-project.properties` (`Controlix_be-quiz`) using `SONAR_TOKEN`, ingesting `coverage/lcov.info` and enforcing `sonar.qualitygate.wait=true`.
- **Local Secret Scanning:** `secretlint` (`.secretlintrc.json`) scans for API keys, database connection strings, JWT tokens, and private keys. It is 100% pure Node.js, running natively across Linux, macOS, and Windows with zero binary dependencies.
- **Dependency CVE Auditing:** `audit-ci` (`audit-ci.json`) verifies upstream npm packages against moderate, high, and critical advisories. Transitive vendor advisories are actively patched via `package.json#overrides` to keep the allowlist strictly empty (`[]`). Premature or unmonitored allowlisting is prohibited.
- **Sub-Second Pre-Commit Verification:** Git hooks via `husky` and `lint-staged` execute Secretlint, Prettier, and ESLint strictly on staged files prior to commit creation, ensuring zero developer lag and preventing secret leaks from entering Git history.
- **Verification Commands:**
  - `npm run test:coverage`: Runs the Vitest suite with V8 coverage reporting (`coverage/lcov.info`) and threshold enforcement.
  - `npm run lint`: Runs type-aware ESLint + `sonarjs` across all codebase files.
  - `npm run lint:fix`: Automatically fixes autofixable lint issues.
  - `npm run format:check`: Confirms all files conform to Prettier code style.
  - `npm run format:write`: Formats all repository files and sorts Tailwind classes.
  - `npm run scan:secrets`: Runs Secretlint across all tracked files.
  - `npm run audit:check`: Verifies that no unallowlisted moderate, high, or critical CVEs exist.
  - `npm run knip`: Runs Knip whole-project static dead-code, unused-export, and dependency analysis (default full-repo mode, enforced in `check:all`).
  - `npm run knip:prod`: Runs `knip --production` to surface production-only dead exports and dependencies masked by tests or scripts (enforced in `check:all`).
  - `npm run check:all`: Runs `typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` in a unified blocking pipeline.
