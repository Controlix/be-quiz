# Backing Services, Storage & Egress: be-quiz

This document outlines the backing services, data persistence layers, asset storage models, networking ingress patterns, and outbound egress hosts for **be-quiz**.

For the live production provider and DNS schematic, consult [Infrastructure Overview & Production Topology](./overview.md). For software component boundaries, consult [Architecture Overview](../architecture/overview.md). For compute models and build procedures, consult [Deployment Overview](../deployment/overview.md) and [DEPLOYMENT.md](../../DEPLOYMENT.md).

---

## 1. Database Layer (PostgreSQL)

**be-quiz** requires a single PostgreSQL 17 database instance managed via **Prisma ORM**.

### 1.1 Connection Pooling by Hosting Environment

- **Container Hosting (Dokploy / Docker — Primary):**
  - The single long-running Node process manages a stable, persistent internal Prisma connection pool across incoming HTTP requests.
  - Direct connections to PostgreSQL (`postgresql://...` over `be_quiz_net`) work reliably without requiring an external proxy pooler.
- **Serverless Hosting (Vercel / AWS Lambda — Legacy / PR Previews):**
  - Ephemeral serverless functions can quickly open hundreds of concurrent connections and exhaust database connection limits.
  - **Requirement:** Must use a connection pooling proxy such as **Prisma Postgres**, **Neon Serverless Pooler**, or **PgBouncer** (with transaction or session pooling).

### 1.2 Database Integrity & Rate-Limit Persistence

- All relational rules (cascade on member session deletion, foreign key restrictions on creators/registrars) are enforced at the database level via Prisma schema constraints (`prisma/schema.prisma`). For complete entity definitions and ER diagrams, see [Database Schema](../database/schema.md).
- Application-level rate limiting (`ADR 0013`) stores distributed fixed-window counters in PostgreSQL (`RateLimitBucket`) alongside fast in-memory buckets (`src/lib/rateLimit.ts`), keeping PIN and upload throttling consistent across restarts and serverless invocations.

---

## 2. Storage Layer (Dual-Mode Asset Storage)

The application handles uploaded quiz flyers. The codebase implements an automatic **dual-mode storage strategy** in `src/lib/storage.ts`:

```text
                      ╭─────────────────────────╮
                      │  Incoming Asset Upload  │
                      ╰────────────┬────────────╯
                                   ▼
                  ╭─────────────────────────────────╮
                  │  Is BLOB_READ_WRITE_TOKEN set?  │
                  ╰────────────────┬────────────────╯
                ╭──────────────────┴──────────────────╮
                │ No (Primary)                        │ Yes (Legacy)
                ▼                                     ▼
╭───────────────────────────────╮     ╭───────────────────────────────╮
│       Local Volume Disk       │     │        Vercel Blob CDN        │
│        public/uploads/        │     │  *.blob.vercel-storage.com    │
│     (/uploads/[...path])      │     │        (@vercel/blob)         │
╰───────────────┬───────────────╯     ╰───────────────┬───────────────╯
                │                                     │
                ╰──────────────────┬──────────────────╯
                                   │ asset.uploaded
                                   ▼
                ╭─────────────────────────────────────╮
                │  Opportunistic Orphan GC (ADR 0007) │
                │ Next.js after() · 24h cooldown/TTL  │
                ╰─────────────────────────────────────╯
```

### 2.1 Mode 1: Local Volume Storage (`public/uploads/`, Primary)

- **When Activated:** Active whenever `BLOB_READ_WRITE_TOKEN` is unset or omitted.
- **Environment:** Used in the primary Dokploy / Docker Compose stack and local development.
- **Persistence Requirement:** In Docker deployments, mount a persistent Compose named volume (`uploads_data`) at `/app/public/uploads` owned by `1001:1001` (`nextjs:nodejs`) so uploaded files survive container updates and restarts. Automated daily off-site backups to Backblaze B2 protect both PostgreSQL and `/app/public/uploads` via Dokploy ([ADR 0014](../adr/0014-automated-dokploy-s3-backups.md)).
- **Asset URLs:** Served at runtime via `/uploads/[...path]` (e.g., `/uploads/filename.jpg`). Feedback screenshots are no longer stored on `be-quiz` disk; they are forwarded directly to the external PocketBase service ([ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md)).

### 2.2 Mode 2: Cloud Object Storage (`@vercel/blob`, Legacy / Preview)

- **When Activated:** Triggered automatically when the `BLOB_READ_WRITE_TOKEN` environment variable is defined.
- **Environment:** Required for serverless deployments (such as Vercel PR previews) where the container filesystem is ephemeral and read-only.
- **Asset URLs:** Public URLs generated in the format `https://[id].public.blob.vercel-storage.com/uploads/...`.

### 2.3 Opportunistic Storage Garbage Collection (`ADR 0007`)

To prevent orphaned files from accumulating when users abandon forms or replace upload images:

- **Event-Driven Decoupled Trigger:** Upload functions (`saveUploadedFlyer`) emit `asset.uploaded` on `domainEvents`. A dedicated subscriber (`registerStoragePrunerSubscriber`) runs background garbage collection via Next.js `after()`, returning instant upload responses to the user.
- **24-Hour Cooldown & Safe TTL:** Background pruning is throttled to at most once every 24 hours via `globalThis.__beQuizLastPruneTimestamp`. Only files unreferenced in the database AND older than 24 hours are pruned, guaranteeing that in-flight quiz creations are never interrupted.
- **Dual Engine Execution:** Pruning supports both local filesystem cleanup and `@vercel/blob` cursor pagination (`list({ prefix: "uploads/" })` and `del()`).
- **CLI Maintenance:** Developers and sysadmins can run `npm run prune-uploads` directly, with `--dry-run` to preview candidates or `--force` to bypass the 24-hour TTL for developer environments.

---

## 3. Network & Ingress Layer

### 3.1 Domain, Ingress Routing & Edge Rate Limiting

- **Containerized (Dokploy / Docker — Primary):**
  - Next.js standalone server listens internally on port `3000` (`expose: ["3000"]`, no host port binding).
  - Dokploy's **Traefik** reverse proxy terminates Let's Encrypt HTTPS, enforces edge IP rate limiting (`be-quiz-ratelimit@file` per `DEPLOYMENT.md` and `ADR 0013`), and forwards traffic to `app:3000`.
- **Serverless (Vercel — Legacy / PR Previews):**
  - Vercel's edge network terminates TLS and caches `/_next/static/*` and `/public` assets at the CDN layer.

### 3.2 Canonical URL Requirement

- The `APP_URL` environment variable is strictly required in all production deployments (e.g., `APP_URL="https://be-quiz.marcbogaerts.be"`).
- Used to generate absolute URLs for:
  - Member onboarding and PIN reset links (`/auth/join?token=...`).
  - Webcal / iCalendar event feeds (`webcal://...` / `https://.../api/quizzes/[id]/calendar.ics`).
  - WhatsApp deep-link share text.

---

## 4. External Integrations (Egress)

The application communicates outbound with optional external APIs. Network firewalls/security groups must allow outbound HTTPS traffic to any enabled integration below:

| Integration                             | Destination Host                                                 | Purpose                                                                                                                                 | Required?                                       |
| :-------------------------------------- | :--------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------- |
| **Google Gemini API**                   | `generativelanguage.googleapis.com`                              | AI Vision flyer OCR extraction (`GEMINI_API_KEY`)                                                                                       | Optional                                        |
| **OpenAI API**                          | `api.openai.com`                                                 | Alternative AI Vision flyer OCR (`OPENAI_API_KEY`)                                                                                      | Optional                                        |
| **Google Calendar API**                 | `www.googleapis.com`, `oauth2.googleapis.com`                    | Shared team calendar synchronization via Service Account                                                                                | Optional (`ENABLE_SHARED_GOOGLE_CALENDAR=true`) |
| **PocketBase Feedback Intake**          | `POCKETBASE_FEEDBACK_URL` host (e.g. `feedback.marcbogaerts.be`) | Append-only multipart feedback & screenshot forwarding (`ADR 0016`; Resend alerts are sent by PocketBase, not `be-quiz`)                | Optional (`ENABLE_FEEDBACK=true`)               |
| **Vercel Blob**                         | `*.blob.vercel-storage.com`                                      | Remote image storage upload and deletion                                                                                                | Optional (only if using Blob)                   |
| **Off-Site Backups (Dokploy → S3)**     | `s3.<region>.backblazeb2.com`, `*.r2.cloudflarestorage.com`      | Automated daily DB & uploads backup storage (`ADR 0014`)                                                                                | Optional (Dokploy host backup destination)      |
| **Backup Alerts (Dokploy → Resend)**    | `api.resend.com`                                                 | Automated DB & volume backup failure alerts                                                                                             | Optional (Dokploy host notification provider)   |
| **SonarQube Cloud (GitHub Actions CI)** | `sonarcloud.io`, `api.sonarcloud.io`                             | CI-only SAST, duplication & Vitest `lcov.info` Quality Gate (`Controlix_be-quiz` via `SONAR_TOKEN`, `ADR 0015`; not runtime app egress) | Optional (GitHub Actions CI only)               |

If external keys are omitted, the application uses the **Capability Registry** (`src/features/capabilities/`) to automatically hide disabled features from the UI with zero runtime errors. **SonarQube Cloud** runs strictly inside GitHub Actions CI (`SonarSource/sonarqube-scan-action`) and is never contacted by the Next.js runtime container or Dokploy VPS. For Shared Google Calendar GCP provisioning steps, see [Deployment Overview: Shared Google Calendar Setup](../deployment/overview.md#6-shared-google-calendar-integration-setup-guide).
