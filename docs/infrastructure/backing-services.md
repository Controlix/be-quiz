# Backing Services, Storage & Egress: be-quiz

This document outlines the backing services, data persistence layers, asset storage models, networking ingress patterns, and outbound egress hosts for **be-quiz**.

For the live production provider and DNS schematic, consult [Infrastructure Overview & Production Topology](./overview.md). For software component boundaries, consult [Architecture Overview](../architecture/overview.md). For compute models and build procedures, consult [Deployment Overview](../deployment/overview.md) and [DEPLOYMENT.md](../../DEPLOYMENT.md).

---

## 1. Database Layer (PostgreSQL)

**be-quiz** requires a single PostgreSQL 17 database instance managed via **Prisma ORM**.

### 1.1 Connection Pooling

The standalone Next.js Node.js process manages a stable, persistent internal Prisma connection pool across incoming HTTP requests. Direct connections to PostgreSQL (`postgresql://...` over Docker network `be_quiz_net`) work reliably without requiring an external proxy pooler.

### 1.2 Database Integrity & Rate-Limit Persistence

- All relational rules (cascade on member session deletion, foreign key restrictions on creators/registrars) are enforced at the database level via Prisma schema constraints (`prisma/schema.prisma`). For complete entity definitions and ER diagrams, see [Database Schema](../database/schema.md).
- Application-level rate limiting (`ADR 0013`) stores distributed fixed-window counters in PostgreSQL (`RateLimitBucket`) alongside fast in-memory buckets (`src/lib/rateLimit.ts`), keeping PIN and upload throttling consistent across restarts and serverless invocations.
- **Offline Backup & Dump Credential Protection (`ADR 0018`):** `Member.pinHash` stores salted `scrypt` digests derived over `HMAC-SHA256(PIN_PEPPER, pin)`. Because `PIN_PEPPER` lives exclusively in runtime environment variables (never inside PostgreSQL or off-site Backblaze B2 backups per `ADR 0014`), leaked database dumps cannot be precomputed or brute-forced offline across 4-digit PINs. Production fails closed if `PIN_PEPPER` is absent or shorter than 16 characters; `PIN_PEPPER_PREVIOUS` supports zero-downtime secret rotation.

---

## 2. Storage Layer (Persistent Local Volume Storage)

The application handles uploaded quiz flyers via persistent local volume storage (`public/uploads/` on disk, mounted at `/app/public/uploads` in production per [ADR 0010](../adr/0010-dokploy-docker-primary-hosting.md), [ADR 0017](../adr/0017-decommission-vercel-exclusive-dokploy.md)):

```text
                      ╭─────────────────────────╮
                      │  Incoming Asset Upload  │
                      ╰────────────┬────────────╯
                                   ▼
                      ╭─────────────────────────╮
                      │    Local Volume Disk    │
                      │     public/uploads/     │
                      │  (/uploads/[...path])   │
                      ╰────────────┬────────────╯
                                   │ asset.uploaded
                                   ▼
                 ╭─────────────────────────────────────╮
                 │  Opportunistic Orphan GC (ADR 0007) │
                 │ Next.js after() · 24h cooldown/TTL  │
                 ╰─────────────────────────────────────╯
```

### 2.1 Storage Configuration & Persistence

- **Environment:** Used in production Dokploy / Docker Compose and local development.
- **Persistence Requirement:** In Docker deployments, mount a persistent Compose named volume (`uploads_data`) at `/app/public/uploads` owned by `1001:1001` (`nextjs:nodejs`) so uploaded files survive container updates and restarts. Automated daily off-site backups to Backblaze B2 protect both PostgreSQL and `/app/public/uploads` via Dokploy ([ADR 0014](../adr/0014-automated-dokploy-s3-backups.md)).
- **Asset URLs:** Served at runtime via `/uploads/[...path]` (e.g., `/uploads/filename.jpg`). Feedback screenshots are not stored on `be-quiz` disk; they are forwarded directly to the external PocketBase service ([ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md)).

### 2.2 Opportunistic Storage Garbage Collection (`ADR 0007`)

To prevent orphaned files from accumulating when users abandon forms or replace upload images:

- **Event-Driven Decoupled Trigger:** Upload functions (`saveUploadedFlyer`) emit `asset.uploaded` on `domainEvents`. A dedicated subscriber (`registerStoragePrunerSubscriber`) runs background garbage collection via Next.js `after()`, returning instant upload responses to the user.
- **24-Hour Cooldown & Safe TTL:** Background pruning is throttled to at most once every 24 hours via `globalThis.__beQuizLastPruneTimestamp`. Only files unreferenced in the database AND older than 24 hours are pruned, guaranteeing that in-flight quiz creations are never interrupted.
- **Local Filesystem Scanner:** Scans the `public/uploads/` directory, checks timestamps, and removes unreferenced orphan files.
- **CLI Maintenance:** Developers and sysadmins can run `npm run prune-uploads` directly, with `--dry-run` to preview candidates or `--force` to bypass the 24-hour TTL for developer environments.

---

## 3. Network & Ingress Layer

### 3.1 Domain, Ingress Routing & Edge Rate Limiting

- Next.js standalone server listens internally on port `3000` (`expose: ["3000"]`, no host port binding).
- Dokploy's **Traefik** reverse proxy terminates Let's Encrypt HTTPS, enforces edge IP rate limiting (`be-quiz-ratelimit@file` per `DEPLOYMENT.md` and `ADR 0013`), and forwards traffic to `app:3000`.

### 3.2 Canonical URL Requirement

- The `APP_URL` environment variable is strictly required in all production deployments (e.g., `APP_URL="https://be-quiz.marcbogaerts.be"`).
- Used to generate absolute URLs for:
  - Member onboarding and PIN reset links (`/auth/join?token=...`).
  - Webcal / iCalendar event feeds (`webcal://...` / `https://.../api/quizzes/[id]/calendar.ics`).
  - WhatsApp deep-link share text.

---

## 4. External Integrations (Egress)

The application communicates outbound with optional external APIs. Network firewalls/security groups must allow outbound HTTPS traffic to any enabled integration below:

| Integration                             | Destination Host                                                 | Purpose                                                                                                                                                                 | Required?                                       |
| :-------------------------------------- | :--------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------- |
| **Google Gemini API**                   | `generativelanguage.googleapis.com`                              | AI Vision flyer OCR extraction (`GEMINI_API_KEY`) and optional Search Grounding address lookup (`ENABLE_ADDRESS_LOOKUP=true`, Paid Tier 1 `GEMINI_API_KEY`, `ADR 0019`) | Optional                                        |
| **OpenAI API**                          | `api.openai.com`                                                 | Alternative AI Vision flyer OCR (`OPENAI_API_KEY`)                                                                                                                      | Optional                                        |
| **Google Calendar API**                 | `www.googleapis.com`, `oauth2.googleapis.com`                    | Shared team calendar synchronization via Service Account                                                                                                                | Optional (`ENABLE_SHARED_GOOGLE_CALENDAR=true`) |
| **PocketBase Feedback Intake**          | `POCKETBASE_FEEDBACK_URL` host (e.g. `feedback.marcbogaerts.be`) | Append-only multipart feedback & screenshot forwarding (`ADR 0016`; Resend alerts are sent by PocketBase, not `be-quiz`)                                                | Optional (`ENABLE_FEEDBACK=true`)               |
| **Off-Site Backups (Dokploy → S3)**     | `s3.<region>.backblazeb2.com`, `*.r2.cloudflarestorage.com`      | Automated daily DB & uploads backup storage (`ADR 0014`)                                                                                                                | Optional (Dokploy host backup destination)      |
| **Backup Alerts (Dokploy → Resend)**    | `api.resend.com`                                                 | Automated DB & volume backup failure alerts                                                                                                                             | Optional (Dokploy host notification provider)   |
| **SonarQube Cloud (GitHub Actions CI)** | `sonarcloud.io`, `api.sonarcloud.io`                             | CI-only SAST, duplication & Vitest `lcov.info` Quality Gate (`Controlix_be-quiz` via `SONAR_TOKEN`, `ADR 0015`; not runtime app egress)                                 | Optional (GitHub Actions CI only)               |

If external keys are omitted, the application uses the **Capability Registry** (`src/features/capabilities/`) to automatically hide disabled features from the UI with zero runtime errors. **SonarQube Cloud** runs strictly inside GitHub Actions CI (`SonarSource/sonarqube-scan-action`) and is never contacted by the Next.js runtime container or Dokploy VPS. For Shared Google Calendar GCP provisioning steps, see [Deployment Overview: Shared Google Calendar Setup](../deployment/overview.md#6-shared-google-calendar-integration-setup-guide).
