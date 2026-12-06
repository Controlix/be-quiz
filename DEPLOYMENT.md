# Deployment Guide: Be-Quiz on Dokploy / Docker

**Dokploy with Docker Compose (`docker-compose.prod.yml`)** is the primary, preferred production deployment strategy for **be-quiz**.

- **Compute & Storage Deep Dive:** [docs/deployment/overview.md](docs/deployment/overview.md) & [docs/infrastructure/overview.md](docs/infrastructure/overview.md)
- **Software Boundaries:** [docs/architecture/overview.md](docs/architecture/overview.md)
- **Migrating an Existing Vercel Instance:** [docs/deployment/migration-vercel-to-dokploy.md](docs/deployment/migration-vercel-to-dokploy.md)
- **Archived Vercel Hosting Guide:** [docs/deployment/archive/vercel.md](docs/deployment/archive/vercel.md) _(legacy reference; Vercel Preview builds remain active for PR previews)_

---

## Architecture Overview

- **Reverse Proxy / SSL:** Dokploy Traefik reverse proxy with automated Let's Encrypt HTTPS routing to internal container port `3000`.
- **Application Runtime (`app`):** Long-running Next.js standalone server (`node:24-alpine`, `CMD ["node", "server.js"]`, non-root `UID 1001`).
- **Database (`postgres`) & Migrations (`migrate`):** `postgres:17-alpine` with a dedicated one-shot `migrate` init service (`migrator` target, pinned Prisma CLI `6.19.3`) that applies checked-in SQL migrations before `app` boots.
- **Asset Storage:** Persistent Docker volume mounted at `/app/public/uploads` (served at runtime via `/uploads/[...path]`). Omit `BLOB_READ_WRITE_TOKEN` so flyers and feedback screenshots store locally on disk instead of Vercel Blob.

---

## Prerequisites

1. A **Dokploy** instance (VPS with Docker & Traefik configured) connected to your GitHub repository.
2. A domain or subdomain pointing to your Dokploy host (e.g., `quiz.example.com`).
3. Optional external credentials if enabling AI Flyer Vision (`GEMINI_API_KEY` or `OPENAI_API_KEY`) or Shared Google Calendar sync.

---

## Option A: Deploy via Dokploy Compose Stack (`docker-compose.prod.yml` — Recommended)

`docker-compose.prod.yml` defines the complete multi-container stack (`postgres`, one-shot `migrate`, `app`, health checks, isolated network `be_quiz_net`, and persistent volumes `postgres_data` and `uploads_data`). Port `3000` is exposed internally (`expose: ["3000"]`) with no `0.0.0.0` host port bindings.

### Step 1: Create the Compose Service in Dokploy

1. In Dokploy, open your project and click **Add Service** → **Compose**.
2. Configure the source:
   - **Source:** GitHub (`be-quiz`)
   - **Branch:** `main`
   - **Compose File Path:** `docker-compose.prod.yml`

### Step 2: Configure Environment Variables

In the Compose **Environment** tab, provide database credentials (use URL-safe password characters `[A-Za-z0-9_-]`), `APP_URL`, and only the optional capability flags/secrets you actively use:

```env
POSTGRES_USER="quiz"
POSTGRES_PASSWORD="your-url-safe-db-password"
POSTGRES_DB="be_quiz"

APP_URL="https://quiz.example.com"
```

> **Important:** Omit `BLOB_READ_WRITE_TOKEN` on Dokploy/Docker so uploads persist directly to the `/app/public/uploads` volume. Do **not** set `ENABLE_*="true"` with placeholder keys; `getCapabilities()` treats placeholder strings as configured.

### Step 3: Configure Domain & HTTPS

1. In the Compose **Domains** tab, map your domain (e.g., `quiz.example.com`) to service **`app`** on port **`3000`**.
2. Enable **HTTPS / Let's Encrypt** and automatic HTTPS redirection.

### Step 4: Deploy & Seed Initial Admin (Fresh Installs Only)

1. Click **Deploy**. Dokploy builds `migrator` and `runner`, starts `postgres`, runs `migrate` (`./node_modules/.bin/prisma migrate deploy`), starts `app`, and verifies the `/auth/login` healthcheck.
2. **If migrating from an existing database:** Follow [docs/deployment/migration-vercel-to-dokploy.md](docs/deployment/migration-vercel-to-dokploy.md) to restore your dump and copy `/uploads` assets.
3. **If provisioning a brand-new empty database:** Seed the initial administrator (**Marc**, `ADMIN`) once by running `prisma/seed.ts` against your database (for example, using a one-off `deps`-stage container or from a workstation with temporary SSH tunnel access, since the minimal `runner` image intentionally omits `tsx`):

   ```bash
   DATABASE_URL="postgresql://quiz:PASSWORD@<postgres-host>:5432/be_quiz?schema=public" npx tsx prisma/seed.ts
   ```

   Outside `NODE_ENV=development`, `prisma/seed.ts` generates a random one-time onboarding URL (`/auth/join?token=...`) and logs it once to stdout (or uses `SEED_ADMIN_INVITE_TOKEN` if explicitly provided). The convenience `"admin-marc-login"` token is strictly restricted to `NODE_ENV=development`. Open the printed `/auth/join?token=...` link to claim Marc's initial session and set your 4-digit PIN on `/auth/set-pin`.

---

## Option B: Deploy Standalone Containers or Dokploy Native UI Services

If you manage PostgreSQL as a separate Dokploy Database service (or run Docker directly on a VPS):

1. **Build targets:**
   ```bash
   docker build --target migrator -t be-quiz-migrator:latest .
   docker build --target runner -t be-quiz:latest .
   ```
2. **Apply pending database migrations first:**
   ```bash
   docker run --rm \
     -e DATABASE_URL="postgresql://quiz:PASSWORD@<postgres-host>:5432/be_quiz?schema=public" \
     be-quiz-migrator:latest
   ```
3. **Run `app` with a persistent `/app/public/uploads` volume (`UID/GID 1001:1001`):**
   ```bash
   docker run -d \
     --name be-quiz \
     -p 127.0.0.1:3000:3000 \
     -e DATABASE_URL="postgresql://quiz:PASSWORD@<postgres-host>:5432/be_quiz?schema=public" \
     -e APP_URL="https://quiz.example.com" \
     -v be_quiz_uploads:/app/public/uploads \
     be-quiz:latest
   ```

---

## Edge Rate Limiting (Dokploy Traefik / Cloudflare)

In addition to application-level PostgreSQL/in-memory rate limiting (`ADR 0013`), add edge IP rate limiting in Dokploy's **Advanced → Traefik** panel so high-volume HTTP floods are dropped before reaching Node.js. (`docker-compose.prod.yml` intentionally omits Traefik router labels so it never conflicts with Dokploy's **Compose → Domains** routing.)

1. Open your Dokploy Compose service → **Advanced → Traefik** (dynamic file config) and attach the `be-quiz-ratelimit` middleware to your Dokploy-generated `websecure` router:

   ```yaml
   http:
     middlewares:
       be-quiz-ratelimit:
         rateLimit:
           average: 120
           period: 1m
           burst: 60
     routers:
       <dokploy-generated-websecure-router>:
         middlewares:
           - be-quiz-ratelimit
   ```

   > **Note:** `average: 120` / `burst: 60` ensures parallel `/_next/static/*` assets and normal browsing never hit `429`.

2. **Optional stricter `/auth` & `/api` rule:** If you want tighter edge throttling on login, invite redemption, and upload endpoints, configure a separate path-matched router/middleware with `average: 30`, `period: 1m`, and `burst: 15`.
3. **Using Cloudflare in front of Dokploy:** If traffic is proxied through Cloudflare, add `sourceCriterion.ipStrategy.depth: 1` inside the `rateLimit` block so Traefik reads the client IP from `X-Forwarded-For` instead of rate-limiting Cloudflare's edge node IP (and optionally enable a Cloudflare WAF rate-limiting rule).

---

## Environment Variables Reference

### Core Variables by Platform

| Variable                | Docker / Dokploy | Vercel (Preview / Legacy) | Description                                                                                                                 |
| :---------------------- | :--------------- | :------------------------ | :-------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | Auto-built       | Yes                       | PostgreSQL connection string (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` build this in `docker-compose.prod.yml`). |
| `BLOB_READ_WRITE_TOKEN` | **Omit**         | Yes                       | Enables Vercel Blob uploads. Omit on Docker/Dokploy so uploads persist to `/app/public/uploads` on disk.                    |
| `APP_URL`               | Yes              | Yes                       | Canonical public URL (e.g. `https://quiz.example.com`), needed for invite links, `.ics` URLs, and share text.               |
| `UPLOADS_SOURCE`        | Optional         | N/A                       | Overrides the Compose upload volume/bind source (defaults to named volume `uploads_data`).                                  |

### Optional Modular Capabilities (Default: `false` when unset)

The core application functions with zero external API dependencies. Set a flag to `"true"` and supply its required keys (if any) to enable it:

| Capability Flag                 | Extra Key(s) Required                                                                      | Purpose                                                                                                                                                                       |
| :------------------------------ | :----------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENABLE_AI_VISION`              | `GEMINI_API_KEY` **or** `OPENAI_API_KEY`                                                   | AI flyer vision scanning & data extraction.                                                                                                                                   |
| `ENABLE_SHARED_GOOGLE_CALENDAR` | `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Syncs registered quizzes to a shared team Google Calendar (see [Shared Google Calendar Setup](docs/deployment/overview.md#6-shared-google-calendar-integration-setup-guide)). |
| `ENABLE_ICAL_EXPORT`            | _(none)_                                                                                   | Personal `.ics` calendar downloads & "Add to Google Calendar" links.                                                                                                          |
| `ENABLE_WHATSAPP_SHARE`         | _(none)_                                                                                   | 1-tap WhatsApp lineup and RSVP sharing buttons.                                                                                                                               |
| `ENABLE_EMAIL_REGISTRATION`     | _(none)_                                                                                   | Pre-filled email registration mailto actions.                                                                                                                                 |

---

## Routine Operations & Maintenance

### Update Database Schema

When you modify `prisma/schema.prisma`, generate a versioned SQL migration locally and commit `prisma/migrations/` alongside `prisma/schema.prisma`:

```bash
# Author a new migration against your local PostgreSQL database:
npm run db:migrate -- --name describe_your_change
```

On Dokploy Compose deployments, the `migrate` init service runs `./node_modules/.bin/prisma migrate deploy` automatically before `app` starts.

_(Note for active Vercel Preview builds: `npm run build` runs `npx prisma migrate deploy` on `VERCEL_ENV=production` and skips migrations on `VERCEL_ENV=preview` so PR previews do not mutate a shared database. Use `[vercel skip]` in commit messages for docs-only or Docker-only changes that should skip Vercel builds.)_

### Check Migration Status & Backups

```bash
# Check migration history inside the Compose stack
docker compose -p <compose_project> run --rm migrate ./node_modules/.bin/prisma migrate status

# Create a compressed PostgreSQL backup from the running Compose postgres container
docker exec <compose_postgres_container> pg_dump -U quiz -d be_quiz --format=custom > be_quiz_backup.dump
```

### Storage Garbage Collection & Orphan Pruning

The application automatically collects orphaned uploads in the background when assets are uploaded (throttled to once every 24 hours, safely deleting only unreferenced files older than 24 hours; see [ADR 0007](docs/adr/0007-opportunistic-storage-garbage-collection.md)).

To manually inspect or prune storage locally:

```bash
# Preview unreferenced candidates in dry-run mode (safe, no deletion):
npm run prune-uploads -- --dry-run

# Run cleanup with 24-hour retention safety window:
npm run prune-uploads

# Force immediate pruning (developer/testing use only, bypasses 24h retention):
npm run prune-uploads -- --force
```
