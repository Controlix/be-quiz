# BE-Quiz 🏆

A modern, mobile-first pub quiz coordination web application built for Belgian quiz teams.

BE-Quiz replaces messy WhatsApp threads, forgotten calendar invites, and scattered emails with a single integrated flow: scan flyers with AI, gather RSVPs, manage active lineups and reserves, coordinate registration, and export to calendars.

---

## 🌟 Key Features

- **📱 Mobile-First Player Experience:**
  - Clean, thumb-friendly dashboard showing upcoming, pending, and past quizzes.
  - 1-tap RSVP: _"Ik doe mee"_ or _"Ik pas"_.
  - Automatic active lineup vs. reserve list tracking based on maximum team capacity.
  - Drag-and-drop participant reordering for admins with touch support.

- **🤖 AI Flyer Scanning (Vision OCR):**
  - Upload, drag-and-drop, paste from clipboard (`Ctrl+V` / `Cmd+V`), or snap a photo of a quiz poster.
  - Automatically extracts title, date, time (European 24-hour format), venue/location, team capacity, and structured entry fee via Google Gemini or OpenAI Vision.

- **💬 WhatsApp & Email Integration:**
  - One-tap WhatsApp sharing with formatted quiz details, location, and deep links.
  - One-tap registration email generator (`mailto:`) pre-filled with the configured team name, roster lineup, and organizer contact details.
  - Direct payment tracking to record who prepaid the registration fee.

- **📅 Native Calendar Integration:**
  - 1-click `.ics` calendar event export compatible with Apple Calendar, Google Calendar, and Outlook.

- **🔐 Frictionless PIN Authentication:**
  - Name picker + 4-digit personal PIN authentication with rolling 90-day sessions.
  - One-click invite links for onboarding new team members.
  - Admin PIN reset capability from the member roster.

- **💡 In-App Feedback & Bug Reporting:**
  - Built-in mobile widget to submit bugs, ideas, or remarks with optional screenshot capture (via `html2canvas-pro`).
  - Dedicated desktop admin back-office view (`/admin/feedback`) to inspect feedback, device metadata, and attached images.

---

## 🛠 Tech Stack

- **Framework:** [Next.js](https://nextjs.org/) (App Router, Server Components, Server Actions)
- **Frontend:** [React 19](https://react.dev/), [Tailwind CSS v4](https://tailwindcss.com/), [Lucide React](https://lucide.dev/)
- **Database & ORM:** PostgreSQL, [Prisma ORM](https://www.prisma.io/)
- **AI Vision OCR:** Google Generative AI (Gemini) / OpenAI API
- **File Storage:** Local volume disk (`public/uploads/`, primary on Docker/Dokploy) with optional `@vercel/blob` fallback
- **Testing & Quality:** [Vitest](https://vitest.dev/) (`@vitest/coverage-v8`), ESLint 10 (`recommendedTypeChecked` + `eslint-plugin-sonarjs`), Knip, and SonarQube Cloud CI

---

## 🚀 Getting Started

### Prerequisites

- **Node.js**: v24 or higher (matching Docker & CI)
- **npm**: v10 or higher
- **Docker**: (optional, for running local PostgreSQL)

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

Configure your `.env` variables:

```env
# Database
DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=public"

# App URL (used for invites, calendar URLs, and WhatsApp deep links)
APP_URL="http://localhost:3000"

# Optional: AI Flyer Extraction (choose Gemini or OpenAI)
GEMINI_API_KEY="your-gemini-api-key"
# or
OPENAI_API_KEY="your-openai-api-key"

# Optional: Cloud Image Storage (if omitted, falls back to public/uploads locally)
# BLOB_READ_WRITE_TOKEN="vercel_blob_rw_..."
```

### 3. Start Local Database

You can run PostgreSQL locally using Docker Compose:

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

The test suite runs with **Vitest**:

```bash
npm test
```

To run tests in watch mode:

```bash
npx vitest
```

---

## 🔍 Code Quality & Security Verification

All quality, linting, formatting, vulnerability, and secret scanning checks can be run locally via standard npm scripts:

| Command                 | Tool         | Purpose                                                                                                                                    |
| :---------------------- | :----------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check:all`     | _All Tools_  | **Run all checks in sequence** (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`). |
| `npm run test:coverage` | Vitest + V8  | Run all unit/integration tests with V8 coverage thresholds and emit `coverage/lcov.info`.                                                  |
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

BE-Quiz supports deployment on **Vercel** (Serverless PaaS) as well as self-hosted **Docker standalone containers**.

- **Architecture & Runtime Boundaries:** [docs/architecture/overview.md](docs/architecture/overview.md)
- **Compute & Deployment Models:** [docs/deployment/overview.md](docs/deployment/overview.md) (step-by-step Dokploy / Docker Compose guide in [DEPLOYMENT.md](./DEPLOYMENT.md); archived Vercel hosting guide in [docs/deployment/archive/vercel.md](docs/deployment/archive/vercel.md))
- **Infrastructure & Backing Services:** [docs/infrastructure/overview.md](docs/infrastructure/overview.md) & [docs/infrastructure/backing-services.md](docs/infrastructure/backing-services.md)
- **Database Schema & ERD:** [docs/database/schema.md](docs/database/schema.md)
- **API Specification (OpenAPI):** [docs/api/openapi.yaml](docs/api/openapi.yaml)

---

## 📄 License

ISC License.
