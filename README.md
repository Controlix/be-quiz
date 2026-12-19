# BE-Quiz 🏆

[![CI](https://github.com/Controlix/be-quiz/actions/workflows/ci.yml/badge.svg)](https://github.com/Controlix/be-quiz/actions/workflows/ci.yml)
[![Quality gate status](https://sonarcloud.io/api/project_badges/measure?project=Controlix_be-quiz&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=Controlix_be-quiz)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=Controlix_be-quiz&metric=coverage)](https://sonarcloud.io/summary/new_code?id=Controlix_be-quiz)

A modern, mobile-first pub quiz coordination web application built for Belgian quiz teams.

BE-Quiz replaces messy WhatsApp threads, forgotten calendar invites, and scattered emails with a single integrated flow: scan flyers with AI, gather RSVPs, manage active lineups, reserves, and guest players, coordinate multi-channel registration, rate concluded quizzes, and sync calendars.

---

## 🌟 Key Features

- **📱 Mobile-First Player Experience:**
  - Clean, thumb-friendly dashboard organized into **In Beraad** (unregistered), **Gepland** (registered), and **Archief** (past, cancelled, or archived) tabs.
  - 1-tap RSVP: _"Ik doe mee"_ or _"Ik pas"_.
  - Automatic active lineup vs. FIFO reserve queue tracking based on maximum team capacity, with guest player support (`+ Gastspeler toevoegen`) and quiz start-time lockdown.
  - Drag-and-drop participant reordering for admins with touch support and admin roster overrides.
  - Post-quiz 1–5 star team ratings on concluded quizzes and a full-screen flyer lightbox viewer.

- **🤖 AI Flyer Scanning (Vision OCR — Opt-In Capability):**
  - Upload, drag-and-drop, paste from clipboard (`Ctrl+V` / `Cmd+V`), or snap a photo of a quiz poster.
  - Automatically extracts title, date, time (European 24-hour format), venue/location, team capacity, structured entry fee, organizer email, external registration URL, and registration notes via Google Gemini or OpenAI Vision (`ENABLE_AI_VISION=true`).

- **💬 Multi-Channel Registration, WhatsApp & Email (Opt-In Capabilities):**
  - Supports external registration links (e.g., Google Forms, Facebook), pre-filled organizer `mailto:` drafts (`ENABLE_EMAIL_REGISTRATION=true`), and inline registration instructions.
  - One-tap WhatsApp sharing with formatted quiz details, lineup, and deep links (`ENABLE_WHATSAPP_SHARE=true`).
  - Direct registration and prepayment tracking (`betaald door`).

- **📅 Calendar Integration (Opt-In Capabilities):**
  - 1-click `.ics` calendar feed download and personal "Add to Google Calendar" links (`ENABLE_ICAL_EXPORT=true`).
  - Automated **Shared Team Google Calendar** synchronization driven by an asynchronous domain event bus (`ENABLE_SHARED_GOOGLE_CALENDAR=true`).

- **🔐 Frictionless PIN Auth, Rate Limiting & Admin Back-Office:**
  - Name picker + 4-digit personal PIN authentication with rolling 90-day sessions and distributed PostgreSQL/in-memory rate limiting.
  - One-time invite and PIN-reset links, role management (`GUEST` read-only explorer, `USER` member, and `ADMIN` coordinator in `/admin/members`), and configurable team name (`/admin/settings`).

- **💡 In-App Feedback & Bug Reporting (Opt-In Capability):**
  - Built-in mobile widget (`ENABLE_FEEDBACK=true`) to submit bugs, ideas, or questions with optional screenshot capture (via `html2canvas-pro`), enforced by server-side rate limits and magic-byte image checks before forwarding append-only to an external PocketBase instance with Resend maintainer alerts ([ADR 0016](docs/adr/0016-external-pocketbase-feedback-backend.md)).

---

## 🛠 Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router, React Server Components, Server Actions, standalone build)
- **Frontend:** [React 19](https://react.dev/), [Tailwind CSS v4](https://tailwindcss.com/), [Lucide React](https://lucide.dev/)
- **Database & ORM:** PostgreSQL 17, [Prisma ORM 6](https://www.prisma.io/)
- **AI Vision OCR:** Google Generative AI (Gemini) / OpenAI API (optional)
- **File Storage:** Persistent local volume disk (`/app/public/uploads`, mounted from `uploads_data`)
- **Testing & Quality:** [Vitest 5](https://vitest.dev/) (`environment: "node"`, `@vitest/coverage-v8`), [Playwright](https://playwright.dev/) + `@axe-core/playwright` (`schema=e2e`), ESLint 10 (`recommendedTypeChecked` + `eslint-plugin-sonarjs`), Knip, and SonarQube Cloud CI

---

## 🚀 Getting Started

### Prerequisites

- **Node.js**: v24 or higher (matching Docker & CI)
- **npm**: v10 or higher
- **Docker**: (for running local PostgreSQL 17)

### 1. Clone & Install Dependencies

```bash
git clone <repository-url>
cd be-quiz
npm install
```

### 2. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

All optional integrations default to `false` in the Capability Registry (`src/features/capabilities/`). Enable only the capabilities you want locally:

```env
# Database
DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=public"

# App URL (used for invites, calendar URLs, and WhatsApp deep links)
APP_URL="http://localhost:3000"

# Optional Capability Flags (all default to false when unset)
ENABLE_AI_VISION=false
ENABLE_ICAL_EXPORT=false
ENABLE_WHATSAPP_SHARE=false
ENABLE_EMAIL_REGISTRATION=false
ENABLE_SHARED_GOOGLE_CALENDAR=false

# Required when ENABLE_AI_VISION=true (choose Gemini or OpenAI)
GEMINI_API_KEY=""
OPENAI_API_KEY=""

# Optional: extra dev origins (e.g. LAN IP) for `next dev`
# DEV_ALLOWED_ORIGINS="192.168.0.10"
```

### 3. Start Local Database

Start PostgreSQL locally using Docker Compose:

```bash
docker compose up -d
```

### 4. Apply Database Migrations & Seed Database

```bash
npx prisma migrate deploy
npx prisma db seed
```

> **Note on Seeding & Existing Local Databases:** The seed sets up the initial admin account for **Marc** (Admin) with the default team name **Onze Quizploeg** (configurable in `/admin/settings`). When authoring future changes to `prisma/schema.prisma`, generate a new SQL migration with `npm run db:migrate -- --name <change_name>`. If your local database was previously created with `db push` and you want to preserve its data, baseline it once with `npx prisma migrate resolve --applied 0_init`.

### 5. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Running Tests

The test suite runs with **Vitest** (`environment: "node"`, using PostgreSQL from `docker compose up -d` for integration tests):

```bash
npm test
```

To run tests with V8 coverage reporting and threshold enforcement (emitting `coverage/lcov.info`):

```bash
npm run test:coverage
```

To run tests in watch mode:

```bash
npx vitest
```

To run the Playwright browser E2E, `@axe-core/playwright` WCAG A/AA, and 4-viewport (`390×844`, `844×390`, `768×1024`, `1280×800`) layout geometry & horizontal overflow checks locally (against an isolated `schema=e2e` PostgreSQL schema on port `3100`):

```bash
DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/prisma migrate deploy
DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/next build
npm run test:e2e
```

---

## 🔍 Code Quality & Security Verification

All quality, linting, formatting, vulnerability, dead-code, and secret scanning checks run locally via npm scripts:

| Command                 | Tool         | Purpose                                                                                                                                    |
| :---------------------- | :----------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check:all`     | _All Tools_  | **Run all checks in sequence** (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`). |
| `npm run test:coverage` | Vitest + V8  | Run all unit/integration tests with V8 coverage thresholds and emit `coverage/lcov.info`.                                                  |
| `npm run test:e2e`      | Playwright   | Run browser E2E, `@axe-core/playwright` WCAG A/AA, and mobile/tablet overflow checks against `next start -p 3100` (`schema=e2e`).          |
| `npm run lint`          | ESLint 10    | Type-aware TypeScript (`recommendedTypeChecked`), `eslint-plugin-sonarjs`, and Next.js App Router rules.                                   |
| `npm run lint:fix`      | ESLint 10    | Automatically fix autofixable linting and import issues.                                                                                   |
| `npm run format:check`  | Prettier     | Check that all files conform to Prettier formatting and Tailwind CSS class order rules.                                                    |
| `npm run format:write`  | Prettier     | Automatically reformat all repository files and sort Tailwind CSS classes.                                                                 |
| `npm run scan:secrets`  | Secretlint   | Scan repository files for accidental secret, API key, token, or password leaks.                                                            |
| `npm run audit:check`   | audit-ci     | Audit dependencies for moderate/high/critical CVEs (`allowlist: []`).                                                                      |
| `npm run knip`          | Knip         | Detect unused files, exports, and dependencies (`knip:prod` checks production-only entrypoints).                                           |
| `npm run typecheck`     | TypeScript 6 | Verify TypeScript types without emitting build files (`tsc --noEmit`).                                                                     |

> **Automatic Pre-Commit Guard:** Thanks to `husky` and `lint-staged`, whenever you run `git commit`, `secretlint`, `prettier`, and `eslint` automatically run in under a second strictly on the files you staged.

---

## 🚢 Deployment & Architecture Documentation

Production runs on **Dokploy / Docker Compose** (`docker-compose.prod.yml` on a Hostinger VPS in Paris, behind Traefik HTTPS and Backblaze B2 backups). Pushes to GitHub run automated verification (`CI` + `SonarQube Cloud` + `docker-smoke` + `Security Scanning`) on ephemeral `ubuntu-latest` runners; production builds and deploys run on the VPS when manually triggered in Dokploy.

- **Architecture & Runtime Boundaries:** [docs/architecture/overview.md](docs/architecture/overview.md)
- **Production Setup (Dokploy / Docker):** [DEPLOYMENT.md](./DEPLOYMENT.md)
- **Compute, CI & Release Lifecycle:** [docs/deployment/overview.md](docs/deployment/overview.md)
- **Infrastructure & Backing Services:** [docs/infrastructure/overview.md](docs/infrastructure/overview.md) & [docs/infrastructure/backing-services.md](docs/infrastructure/backing-services.md)
- **Architecture Decision Records:** [docs/adr/](docs/adr/)
- **Database Schema & ERD:** [docs/database/schema.md](docs/database/schema.md)
- **API Specification (OpenAPI):** [docs/api/openapi.yaml](docs/api/openapi.yaml)
- **Changelog & Roadmap:** [CHANGELOG.md](./CHANGELOG.md) & [docs/roadmap.md](docs/roadmap.md)

---

## 📄 License

ISC License.
