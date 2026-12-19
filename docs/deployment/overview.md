# Deployment Guide & Compute Models: be-quiz

This document outlines the deployment models, compute execution environments, build pipelines, and operational procedures for **be-quiz**.

For the logical application architecture and service boundaries, consult [Architecture Overview](../architecture/overview.md). For physical/cloud topology, consult [Infrastructure Overview](../infrastructure/overview.md); for backing services, database pooling, and storage tiers, consult [Backing Services, Storage & Egress](../infrastructure/backing-services.md). For step-by-step production setup on Dokploy, see root [DEPLOYMENT.md](../../DEPLOYMENT.md). For provisioning the external PocketBase feedback backend on Dokploy, see [External PocketBase Feedback Setup](pocketbase-feedback.md). For migrating an existing Vercel deployment to Dokploy, see [Vercel to Dokploy Migration Guide](migration-vercel-to-dokploy.md). For the archived Vercel setup guide, see [Archived Vercel Guide](archive/vercel.md).

---

## 1. Deployment Models Summary

**be-quiz** uses **Docker / Dokploy** as its primary production deployment model, while retaining Vercel compatibility (currently used for PR previews):

| Aspect                | Model A: Docker / Dokploy (Primary / Preferred)                   | Model B: Vercel Serverless (Archived / PR Previews) |
| :-------------------- | :---------------------------------------------------------------- | :-------------------------------------------------- |
| **Primary Target**    | Dokploy Compose (`docker-compose.prod.yml`), self-hosted VPS      | Managed serverless hosting / PR previews            |
| **Compute Engine**    | Long-running Node.js process (`node server.js`, `node:24-alpine`) | AWS Lambda / Vercel Serverless Functions            |
| **Process Lifecycle** | Persistent long-running daemon                                    | Ephemeral (spin-up on demand, scales to zero)       |
| **Build Artifact**    | Next.js Standalone Build (`.next/standalone`)                     | Vercel Serverless Output (`.vercel/output`)         |
| **Port / Binding**    | Binds to `0.0.0.0:3000` (exposed internally to Traefik proxy)     | Handled automatically by Vercel edge router         |
| **Asset Storage**     | Persistent volume at `/app/public/uploads` (`/uploads/[...path]`) | Vercel Blob (`@vercel/blob`)                        |

### 1.1 Release & Deployment Lifecycle (GitHub CI vs. Dokploy VPS)

Code verification and production deployment run in two separate environments:

1. **Automated Verification on GitHub (`ubuntu-latest`, on every push/PR):**
   - `.github/workflows/ci.yml` (`validate`) boots a disposable `postgres:17-alpine` container (`schema=test`), runs `npm run check:all` (including `vitest run --coverage`) without `SONAR_TOKEN` in its environment, and uploads `coverage/lcov.info` (`coverage-lcov`).
   - `.github/workflows/ci.yml` (`sonar`, `needs: validate`) checks `SONAR_TOKEN` availability via `check-token`, installs dependencies with `npm ci --ignore-scripts` and `./node_modules/.bin/prisma generate` for full TypeScript type resolution, downloads `coverage-lcov` into `coverage/lcov.info`, and passes `SONAR_TOKEN` solely to `SonarSource/sonarqube-scan-action` (**SonarQube Cloud**, `Controlix_be-quiz`, enforcing `sonar.qualitygate.wait=true`).
   - `.github/workflows/ci.yml` (`e2e`, `needs: validate`) boots a disposable `postgres:17-alpine` container (`schema=e2e`), migrates the E2E schema, restores cached Playwright Chromium binaries (installing OS shared dependencies unconditionally via `./node_modules/.bin/playwright install-deps chromium`), builds the production app (`./node_modules/.bin/next build`), runs `npm run test:e2e` (Playwright browser journeys + `@axe-core/playwright` WCAG 2.0/2.1 A/AA & 3-viewport overflow checks), and uploads `playwright-report/` on failure.
   - `.github/workflows/ci.yml` (`docker-smoke`, `needs: validate`) runs `./scripts/docker-smoke.sh` on the GitHub runner to build and smoke-test `docker-compose.prod.yml` end-to-end.
   - `.github/workflows/security.yml` runs **CodeQL** and **Gitleaks**.
   - `.github/workflows/dependabot-auto-merge.yml` (`pull_request_target` on `main`, zero PR code checkout) arms `gh pr merge --auto --squash` for `dependabot[bot]` `npm_and_yarn` `patch` and `minor` updates once all required checks pass (`semver-major` and `github-actions` updates remain manual review).
   - GitHub Actions **never connects to or deploys onto** the Hostinger VPS.
2. **Manual Production Build & Deploy on Dokploy (Hostinger VPS, Paris):**
   - The Dokploy Compose stack (`be-quiz-8c0dsm`) tracks `Controlix/be-quiz` (`main`) with a **manual** deploy trigger (`autoDeploy` disabled) so pushes to `main` never interrupt live users before CI passes.
   - When you click **Deploy** in Dokploy (`dokploy.marcbogaerts.be`), Dokploy pulls `main` onto the Hostinger VPS, builds `Dockerfile` (`migrator` and `runner`) locally on the VPS, runs `migrate` (`prisma migrate deploy`) against the persistent `postgres` service, starts `app` (`node server.js`), and routes `be-quiz.marcbogaerts.be` via Traefik HTTPS once the `/auth/login` healthcheck passes.

---

## 2. Model A: Docker Standalone Container & Dokploy (Primary)

The application includes a production-grade multi-stage `Dockerfile` leveraging Next.js `output: "standalone"`.

### 2.1 Multi-Stage Build Architecture

The `Dockerfile` is structured in five stages:

1. **`base` stage:** Alpine Linux (`node:24-alpine`) with `libc6-compat` and `openssl` for Prisma's `linux-musl-openssl-3.0.x` engines.
2. **`deps` stage:** Copies `package.json`, `package-lock.json`, and `prisma/schema.prisma`, runs `HUSKY=0 npm ci --ignore-scripts`, and explicitly executes `node node_modules/@prisma/engines/scripts/postinstall.js` so the offline `migrator` stage retains Prisma's `schema-engine` without running arbitrary third-party postinstall scripts.
3. **`builder` stage:** Generates the Prisma Client (`./node_modules/.bin/prisma generate`) and compiles the standalone Next.js bundle (`./node_modules/.bin/next build`).
4. **`migrator` stage:** Dedicated offline migration runner (`./node_modules/.bin/prisma migrate deploy`) containing `prisma/schema.prisma`, `prisma/migrations/`, and pinned Prisma `6.19.3` CLI.
5. **`runner` stage:** Minimal Alpine runtime containing only the non-root `nextjs` system user (`UID 1001`), `.next/standalone`, static assets (`.next/static`), and public folder (`CMD ["node", "server.js"]`).

### 2.2 Running with Docker Compose (`docker-compose.prod.yml`)

While the repository's root `docker-compose.yml` is configured for local PostgreSQL development, the preferred production stack is defined in `docker-compose.prod.yml` (`postgres` -> one-shot `migrate` init service -> `app`):

```yaml
services:
  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-quiz}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-quiz}
      POSTGRES_DB: ${POSTGRES_DB:-be_quiz}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-quiz} -d ${POSTGRES_DB:-be_quiz}"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - be_quiz_net

  migrate:
    build:
      context: .
      dockerfile: Dockerfile
      target: migrator
    restart: "no"
    environment:
      DATABASE_URL: "postgresql://${POSTGRES_USER:-quiz}:${POSTGRES_PASSWORD:-quiz}@postgres:5432/${POSTGRES_DB:-be_quiz}?schema=public"
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - be_quiz_net

  app:
    build:
      context: .
      dockerfile: Dockerfile
      target: runner
    restart: unless-stopped
    expose:
      - "3000"
    environment:
      NODE_ENV: production
      PORT: 3000
      HOSTNAME: "0.0.0.0"
      APP_URL: ${APP_URL:-http://localhost:3000}
      DATABASE_URL: "postgresql://${POSTGRES_USER:-quiz}:${POSTGRES_PASSWORD:-quiz}@postgres:5432/${POSTGRES_DB:-be_quiz}?schema=public"
      ENABLE_SHARED_GOOGLE_CALENDAR: ${ENABLE_SHARED_GOOGLE_CALENDAR:-false}
      ENABLE_AI_VISION: ${ENABLE_AI_VISION:-false}
      ENABLE_EMAIL_REGISTRATION: ${ENABLE_EMAIL_REGISTRATION:-false}
      ENABLE_ICAL_EXPORT: ${ENABLE_ICAL_EXPORT:-false}
      ENABLE_WHATSAPP_SHARE: ${ENABLE_WHATSAPP_SHARE:-false}
      ENABLE_FEEDBACK: ${ENABLE_FEEDBACK:-false}
      GEMINI_API_KEY: ${GEMINI_API_KEY:-}
      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
      GOOGLE_CALENDAR_ID: ${GOOGLE_CALENDAR_ID:-}
      GOOGLE_SERVICE_ACCOUNT_EMAIL: ${GOOGLE_SERVICE_ACCOUNT_EMAIL:-}
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: ${GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY:-}
      POCKETBASE_FEEDBACK_URL: ${POCKETBASE_FEEDBACK_URL:-}
      POCKETBASE_FEEDBACK_TOKEN: ${POCKETBASE_FEEDBACK_TOKEN:-}
    volumes:
      # Persistent local storage for quiz flyers
      - ${UPLOADS_SOURCE:-uploads_data}:/app/public/uploads
    depends_on:
      postgres:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    healthcheck:
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:3000/auth/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
        ]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 20s
    networks:
      - be_quiz_net

volumes:
  postgres_data:
  uploads_data:

networks:
  be_quiz_net:
```

### 2.3 Container Build & Execution Commands

To build and run the migration and app containers manually:

```bash
# Build migrator and runner targets
docker build --target migrator -t be-quiz-migrator:latest .
docker build --target runner -t be-quiz:latest .

# Apply pending database migrations first
docker run --rm \
  -e DATABASE_URL="postgresql://user:password@host:5432/db" \
  be-quiz-migrator:latest

# Run app container with volume mount for uploads (owned by 1001:1001)
docker run -d \
  --name be-quiz \
  -p 127.0.0.1:3000:3000 \
  -e DATABASE_URL="postgresql://user:password@host:5432/db" \
  -e APP_URL="https://quiz.example.com" \
  -v be_quiz_uploads:/app/public/uploads \
  be-quiz:latest
```

To run the same isolated Compose production smoke check used in GitHub Actions CI (`.github/workflows/ci.yml` `docker-smoke` job — builds `docker-compose.prod.yml` with `--env-file /dev/null`, verifies `migrator`, `app` healthcheck, `GET /auth/login`, and `UID 1001` runtime `/uploads/` serving):

```bash
./scripts/docker-smoke.sh
```

### 2.4 Automated Off-Site Backups & Disaster Recovery

Production PostgreSQL (`postgres_data`) and uploads (`uploads_data`) are backed up daily to **Backblaze B2** via Dokploy's built-in Compose backup and volume-backup schedules (`03:00` DB keeping `30`, `03:15` uploads keeping `14`, `turnOff: false`; see [ADR 0014](../adr/0014-automated-dokploy-s3-backups.md)).

- **Operational Invariants:** `uploads_data` must remain a Compose named volume (never a host bind mount), Dokploy failure notifications must enable **both** `Database Backup` and `Volume Backup` toggles, and volume restores must pre-create Compose-labeled volumes (`up --no-start`) and enforce `chown -R 1001:1001`.
- **Full Setup & Restore Runbook:** Follow [DEPLOYMENT.md — Check Migration Status, Automated Backups & Disaster Recovery](../../DEPLOYMENT.md#check-migration-status-automated-backups--disaster-recovery) for S3 destination settings, notification setup, `gunzip | pg_restore`, and `tar` volume recovery commands.

---

## 3. Model B: Vercel Serverless PaaS (Archived / PR Previews)

> **Note:** Dokploy / Docker is the preferred production hosting model. See [Archived Vercel Guide](archive/vercel.md) for full legacy Vercel setup instructions (Vercel GitHub integration is disconnected; `npm run build` retains a `VERCEL_ENV !== 'preview'` guard for compatibility).

### 3.1 How Serverless Mode Operates

- **React Server Components & Server Actions:** Compiled into serverless Lambda functions routed automatically by the Vercel edge network.
- **Cold Starts & Scaling:** Invocations scale instantaneously with incoming traffic and terminate when idle.
- **Static Assets & Uploads:** Static files (`/_next/static/*`) are served via Vercel's CDN; uploaded assets use Vercel Blob (`BLOB_READ_WRITE_TOKEN`).
- **Background Tasks & Event Bus (Serverless Safety):** Domain events dispatched asynchronously by core services (e.g. shared Google Calendar updates on team registrations, RSVP changes, or payment updates) are dynamically scheduled via Next.js `after()` (`next/server`). This instructs the serverless platform to keep the lambda execution context alive until background network calls and database mappings resolve, preventing premature function freezing when user responses complete. Outside of active request scopes (such as Vitest tests, database seeds, or standalone scripts), tasks run safely in standard unblocked background promises.

---

## 4. Database Migrations in Release Pipelines

Regardless of the deployment model, database schema changes are managed with versioned SQL migrations under `prisma/migrations/` (see [ADR 0009](../adr/0009-versioned-prisma-migrate-workflow.md)):

- **Authoring Migrations (Local Development):**
  ```bash
  npm run db:migrate -- --name <change_name>
  ```
- **Applying Pending Migrations (CI & Production Rollout):**
  ```bash
  DATABASE_URL="..." npx prisma migrate deploy
  ```
  _(Note: On Vercel Production and local builds, `npm run build` runs `npx prisma migrate deploy` automatically before `next build`, while Vercel Preview builds skip migrations when sharing Production's database. Pre-existing databases provisioned before `prisma migrate` adoption must be baselined once with `npx prisma migrate resolve --applied 0_init`.)_
- **Initial Admin Seed Data:**
  ```bash
  DATABASE_URL="..." npx tsx prisma/seed.ts
  ```

---

## 5. Capability Flags & Optional Integrations

The application core operates independently without third-party services. Optional features are controlled explicitly via capability environment variables (defaulting to `false` when unset):

| Variable                        | Values                | Purpose                                                                  | External Dependencies                                                                          |
| :------------------------------ | :-------------------- | :----------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| `ENABLE_AI_VISION`              | `"true"` \| `"false"` | AI flyer vision scanning & information extraction                        | `GEMINI_API_KEY` or `OPENAI_API_KEY`                                                           |
| `ENABLE_ICAL_EXPORT`            | `"true"` \| `"false"` | `.ics` calendar file downloads & personal Google Calendar template links | None                                                                                           |
| `ENABLE_SHARED_GOOGLE_CALENDAR` | `"true"` \| `"false"` | Automated shared team Google Calendar push and sync                      | `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`     |
| `ENABLE_WHATSAPP_SHARE`         | `"true"` \| `"false"` | 1-tap WhatsApp lineup and RSVP sharing                                   | None                                                                                           |
| `ENABLE_EMAIL_REGISTRATION`     | `"true"` \| `"false"` | Pre-filled email registration mailto buttons                             | None                                                                                           |
| `ENABLE_FEEDBACK`               | `"true"` \| `"false"` | Append-only forwarding of feedback & screenshots to external PocketBase  | `POCKETBASE_FEEDBACK_URL`, `POCKETBASE_FEEDBACK_TOKEN` ([setup guide](pocketbase-feedback.md)) |

When disabled, corresponding UI buttons and endpoints adapt gracefully (omitted from UI; API endpoints return `501 Not Implemented` and disabled Server Actions reject cleanly). See [Architecture Overview & Capability Registry](../architecture/overview.md#43-capability-registry--modular-features).

### 5.1 Local Development & CI-Only Environment Variables

- **`DEV_ALLOWED_ORIGINS` (Optional, Local Dev Only):** Comma-separated extra hostnames or LAN IPs merged with `["tinyx.local", "*.local", "localhost"]` via `parseAllowedDevOrigins()` (`src/lib/devOrigins.ts`, `next.config.ts`) when testing `next dev` from another device on a local network. Omit in production.
- **`SONAR_TOKEN` (CI Secret Only — Never Set on Dokploy):** GitHub repository secret authenticating `SonarSource/sonarqube-scan-action` in `.github/workflows/ci.yml`'s isolated `sonar` job (`Controlix_be-quiz`, `sonar-project.properties`). Configure it in **both** **Actions secrets** (regular pushes/PRs) and **Dependabot secrets** (`Settings → Secrets and variables → Dependabot`) so Dependabot PRs run `SonarQube Cloud Scan` before auto-merge. When `SONAR_TOKEN` is absent (such as on external fork PRs), `check-token` skips the scan steps cleanly and completes `sonar` as `success`. **Prerequisite:** Disable **Automatic Analysis** in SonarCloud (`Administration → Analysis Method`) because CI-based scanning is mutually exclusive with Automatic Analysis.

---

## 6. Shared Google Calendar Integration Setup Guide

When `ENABLE_SHARED_GOOGLE_CALENDAR="true"` is enabled, the application communicates directly with Google Calendar API v3 using server-side service account credentials.

### 6.1 Google Cloud Platform (GCP) Configuration

1. **Create or Select a GCP Project:** In the [Google Cloud Console](https://console.cloud.google.com/), create a project (e.g., `be-quiz-sync`).
2. **Enable Google Calendar API:** Navigate to **APIs & Services > Library**, search for **Google Calendar API**, and click **Enable**.
3. **Create Service Account:**
   - Go to **IAM & Admin > Service Accounts** and click **Create Service Account**.
   - Name: `be-quiz-calendar-sync` (email will be `be-quiz-calendar-sync@<project-id>.iam.gserviceaccount.com`).
   - No specific GCP project roles are required (calendar permissions are granted in Google Calendar itself).
4. **Generate Service Account Private Key:**
   - Click on the created service account, go to the **Keys** tab, and select **Add Key > Create new key > JSON**.
   - Download the JSON key file securely. You will need `client_email` and `private_key`.

### 6.2 Google Calendar Sharing & Permissions

1. Open [Google Calendar](https://calendar.google.com/) as the owner or manager of the team's shared calendar.
2. In the left sidebar, hover over the calendar, click the three dots (`⋮`), and select **Settings and sharing**.
3. Scroll down to **Share with specific people or groups** and click **Add people and groups**.
4. Paste the Service Account email address (`be-quiz-calendar-sync@<project-id>.iam.gserviceaccount.com`).
5. Set **Permissions** to **"Make changes to events"** (in Dutch: _"Wijzigingen aanbrengen in afspraken"_).
6. Under **Integrate calendar**, copy the **Calendar ID** (e.g., `xyz...@group.calendar.google.com`).

### 6.3 Environment Variables Configuration

Set the following variables in Vercel or your `.env` / container environment:

```env
ENABLE_SHARED_GOOGLE_CALENDAR="true"
GOOGLE_CALENDAR_ID="your-team-calendar-id@group.calendar.google.com"
GOOGLE_SERVICE_ACCOUNT_EMAIL="be-quiz-calendar-sync@<project-id>.iam.gserviceaccount.com"
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC...\n-----END PRIVATE KEY-----\n"
```

- **Multiline Private Key Formatting:** The application's native OAuth2 JWT client automatically normalizes literal `\n` character sequences into standard PEM linebreaks. You can safely paste the private key either with literal `\n` in `.env` or as multiline PEM directly into the Vercel Dashboard secret value editor.
- **Database Mapping:** Ensure `npx prisma migrate deploy` has run during deployment to provision the `CalendarEventMapping` model in PostgreSQL.
