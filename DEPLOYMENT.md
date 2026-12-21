# Deployment Guide: Be-Quiz on Dokploy / Docker

**Dokploy with Docker Compose (`docker-compose.prod.yml`)** is the primary, preferred production deployment strategy for **be-quiz**.

- **Compute & Storage Deep Dive:** [docs/deployment/overview.md](docs/deployment/overview.md), [docs/infrastructure/overview.md](docs/infrastructure/overview.md) & [docs/infrastructure/backing-services.md](docs/infrastructure/backing-services.md)
- **Software Boundaries:** [docs/architecture/overview.md](docs/architecture/overview.md)
- **Historical Migration Reference:** [docs/deployment/archive/migration-vercel-to-dokploy.md](docs/deployment/archive/migration-vercel-to-dokploy.md)
- **Archived Vercel Hosting Guide:** [docs/deployment/archive/vercel.md](docs/deployment/archive/vercel.md) _(legacy reference)_

---

## Architecture Overview

- **Reverse Proxy / SSL:** Dokploy Traefik reverse proxy with automated Let's Encrypt HTTPS routing to internal container port `3000`.
- **Application Runtime (`app`):** Long-running Next.js standalone server (`node:24-alpine`, `CMD ["node", "server.js"]`, non-root `UID 1001`).
- **Database (`postgres`) & Migrations (`migrate`):** `postgres:17-alpine` with a dedicated one-shot `migrate` init service (`migrator` target, pinned Prisma CLI `6.19.3`) that applies checked-in SQL migrations before `app` boots.
- **Asset Storage:** Persistent Docker volume mounted at `/app/public/uploads` (served at runtime via `/uploads/[...path]`). Quiz flyers store locally on disk with automated daily off-site S3 backups.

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

In the Compose **Environment** tab, provide database credentials (use URL-safe password characters `[A-Za-z0-9_-]`), `APP_URL`, a strong `PIN_PEPPER` (at least 16 characters, e.g. generated via `openssl rand -hex 32`), and only the optional capability flags/secrets you actively use:

```env
POSTGRES_USER="quiz"
POSTGRES_PASSWORD="your-url-safe-db-password"
POSTGRES_DB="be_quiz"

APP_URL="https://quiz.example.com"
PIN_PEPPER="replace-with-openssl-rand-hex-32-secret"
```

> **Important:**
>
> - Do **not** set `ENABLE_*="true"` with placeholder keys; `getCapabilities()` treats placeholder strings as configured.
> - Production PIN verification and setup **fail closed** if `PIN_PEPPER` is unset or shorter than 16 characters (`ADR 0018`). To rotate `PIN_PEPPER` without locking out teammates, set the old value in `PIN_PEPPER_PREVIOUS` until active members have logged in once under the new secret. If `PIN_PEPPER` is ever lost, issue fresh reset links via `/admin/members` (`Reset PIN`).

### Step 3: Configure Domain & HTTPS

1. In the Compose **Domains** tab, map your domain (e.g., `quiz.example.com`) to service **`app`** on port **`3000`**.
2. Enable **HTTPS / Let's Encrypt** and automatic HTTPS redirection.

### Step 4: Deploy & Seed Initial Admin (Fresh Installs Only)

1. Click **Deploy**. Dokploy builds `migrator` and `runner`, starts `postgres`, runs `migrate` (`./node_modules/.bin/prisma migrate deploy`), starts `app`, and verifies the `/auth/login` healthcheck.
2. **If migrating from an existing database:** Follow [docs/deployment/archive/migration-vercel-to-dokploy.md](docs/deployment/archive/migration-vercel-to-dokploy.md) to restore your dump and copy `/uploads` assets.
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
     -e PIN_PEPPER="replace-with-openssl-rand-hex-32-secret" \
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

### Core Variables

| Variable              | Required   | Description                                                                                                                                      |
| :-------------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | Auto-built | PostgreSQL connection string (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` build this in `docker-compose.prod.yml`).                      |
| `APP_URL`             | Yes        | Canonical public URL (e.g. `https://quiz.example.com`), needed for invite links, `.ics` URLs, and share text.                                    |
| `PIN_PEPPER`          | Yes        | Secret key (`>= 16` chars, e.g. `openssl rand -hex 32`) mixed into `scrypt` PIN hashes via `HMAC-SHA256` (`ADR 0018`). Fails closed when absent. |
| `PIN_PEPPER_PREVIOUS` | Optional   | Previous `PIN_PEPPER` retained temporarily during zero-downtime secret rotation so existing logins transparently re-hash under `PIN_PEPPER`.     |
| `UPLOADS_SOURCE`      | Optional   | Overrides the Compose upload volume/bind source (defaults to named volume `uploads_data`).                                                       |

### Optional Modular Capabilities (Default: `false` when unset)

The core application functions with zero external API dependencies. Set a flag to `"true"` and supply its required keys (if any) to enable it:

| Capability Flag                 | Extra Key(s) Required                                                                      | Purpose                                                                                                                                                                       |
| :------------------------------ | :----------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENABLE_AI_VISION`              | `GEMINI_API_KEY` **or** `OPENAI_API_KEY`                                                   | AI flyer vision scanning & data extraction.                                                                                                                                   |
| `ENABLE_ADDRESS_LOOKUP`         | `GEMINI_API_KEY` _(Paid Tier 1)_                                                           | Web-grounded Belgian venue & address lookup (`POST /api/locations/lookup` and post-OCR enrichment; `ADR 0019`).                                                               |
| `ENABLE_SHARED_GOOGLE_CALENDAR` | `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Syncs registered quizzes to a shared team Google Calendar (see [Shared Google Calendar Setup](docs/deployment/overview.md#6-shared-google-calendar-integration-setup-guide)). |
| `ENABLE_ICAL_EXPORT`            | _(none)_                                                                                   | Personal `.ics` calendar downloads & "Add to Google Calendar" links.                                                                                                          |
| `ENABLE_WHATSAPP_SHARE`         | _(none)_                                                                                   | 1-tap WhatsApp lineup and RSVP sharing buttons.                                                                                                                               |
| `ENABLE_EMAIL_REGISTRATION`     | _(none)_                                                                                   | Pre-filled email registration mailto actions.                                                                                                                                 |
| `ENABLE_FEEDBACK`               | `POCKETBASE_FEEDBACK_URL`, `POCKETBASE_FEEDBACK_TOKEN`                                     | Forwards in-app bug reports & screenshots to an external PocketBase instance (see [External PocketBase Feedback Setup](docs/deployment/pocketbase-feedback.md)).              |

### Local Development & CI-Only Variables (Not Needed in Production)

| Variable              | Scope                                   | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :-------------------- | :-------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEV_ALLOWED_ORIGINS` | Local `next dev` (Optional)             | Comma-separated extra origins (e.g. local LAN IP) merged with `tinyx.local`, `*.local`, and `localhost` in `next.config.ts` (`src/lib/devOrigins.ts`).                                                                                                                                                                                                                                                                                       |
| `SONAR_TOKEN`         | GitHub Actions & Dependabot Secret Only | Authenticates `SonarSource/sonarqube-scan-action` in `.github/workflows/ci.yml` (`sonar` job, `Controlix_be-quiz`). Configure in both Actions secrets and Dependabot secrets (`Settings → Secrets and variables → Dependabot`) so Dependabot PRs run `SonarQube Cloud Scan` before auto-merge. Requires disabling SonarCloud **Automatic Analysis** in `Administration → Analysis Method` so CI-based scanning uploads `coverage/lcov.info`. |

---

## Routine Operations & Maintenance

### Update Database Schema

When you modify `prisma/schema.prisma`, generate a versioned SQL migration locally and commit `prisma/migrations/` alongside `prisma/schema.prisma`:

```bash
# Author a new migration against your local PostgreSQL database:
npm run db:migrate -- --name describe_your_change
```

On Dokploy Compose deployments, the `migrate` init service runs `./node_modules/.bin/prisma migrate deploy` automatically before `app` starts.

### Check Migration Status, Automated Backups & Disaster Recovery

#### Migration Status & Manual Dump

```bash
# Check migration history inside the Compose stack
docker compose -p <compose_project> -f docker-compose.prod.yml run --rm migrate ./node_modules/.bin/prisma migrate status

# Create an ad-hoc custom-format PostgreSQL backup from the running Compose postgres container
docker exec <compose_postgres_container> pg_dump -U quiz -d be_quiz --format=custom > be_quiz_backup.dump
```

#### Automated Off-Site Backups (Dokploy → Backblaze B2 / Cloudflare R2)

Both persistent volumes (`postgres_data` and `uploads_data`) are backed up daily off-site via **Dokploy** (`ADR 0014`) without modifying `docker-compose.prod.yml`:

1. **Provision S3 Bucket (Backblaze B2 — Selected Primary):**
   - Create a **Private** bucket (e.g. `be-quiz-backups-mb`) in `eu-central` with **Default Encryption (`SSE-B2`) enabled** and **Object Lock disabled**.
   - In the bucket's **Lifecycle Settings**, select **"Keep only the last version of the file"** so Dokploy's retention cleanup permanently frees space instead of retaining hidden prior versions.
   - Create a scoped **Application Key** restricted to that bucket with **Read and Write** access (includes delete permission required by `keepLatestCount`).
   - _(Drop-in alternative: **Cloudflare R2** with a private bucket, **Object Read & Write** scoped token, `Region: auto`, and endpoint `<account-id>.r2.cloudflarestorage.com`.)_
2. **Add S3 Destination in Dokploy (`Settings → S3 Destinations`):**
   - **Name:** `backblaze-b2-be-quiz`
   - **Provider:** `Other` _(S3-compatible mode)_
   - **Bucket:** `<your-b2-bucket-name>`
   - **Region:** `eu-central` _(matching your B2 cluster)_
   - **Endpoint:** `s3.eu-central-003.backblazeb2.com` _(bare hostname without `https://`)_
   - **Access Key / Secret Access Key:** B2 `keyID` / `applicationKey`
   - Click **Test Connection** before saving.
3. **Configure Daily Schedules (`be-quiz` Compose Service → Backups):**
   - **PostgreSQL (`postgres`):** Schedule `0 3 * * *` (daily `03:00`), database `be_quiz`, **Database User:** `quiz` _(required on Compose PostgreSQL backups in Dokploy)_, prefix `dokploy/postgres`, keep latest `30`, enabled.
   - **Uploads Volume (`app`):** Volume `be-quiz-8c0dsm_uploads_data` (`uploads_data` must remain a Compose named volume), cron `15 3 * * *` (daily `03:15`), prefix `dokploy/uploads`, keep latest `14`, **Turn off container:** `No` (`turnOff: false`), enabled.
   - Dokploy automatically nests each service under `<appName>_<serviceName>/` (e.g. `be-quiz-8c0dsm_postgres/dokploy/postgres/...sql.gz` and `be-quiz-8c0dsm_app/dokploy/uploads/be-quiz-8c0dsm_uploads_data-...tar`).
4. **Configure Backup Failure Notifications (`Settings → Notifications`):**
   - Dokploy has no built-in alert inbox banner, so attach at least one notification provider (**Resend**, **Email/SMTP**, **Discord**, **Slack**, **Telegram**, or **Ntfy**) to surface S3 credential expirations or failed runs immediately.
   - If using **Resend** with a custom domain, verify a dedicated subdomain (e.g., `notify.marcbogaerts.be` with Resend's DKIM `TXT` and SPF `CNAME` records in OVHcloud DNS so root-domain email/SPF records stay untouched), create a Sending-scoped API key, and configure `alerts@notify.marcbogaerts.be` as the sender.
   - Ensure **both** **Database Backup** (`databaseBackup`) and **Volume Backup** (`volumeBackup`) toggles are enabled so neither backup job fails silently.

#### Disaster Recovery & Restore Runbook

> **Important:** Dokploy PostgreSQL backups use `pg_dump -Fc --no-acl --no-owner | gzip` (`.sql.gz` custom archive), which requires `gunzip | pg_restore`—never `psql`.

1. **Pre-Condition (Stop `app` or Pre-Create Volumes):**
   - **Existing stack:** Stop `app` first (`docker stop <compose_app_container>`) so active Prisma connections do not conflict with `pg_restore --clean`.
   - **Brand-new VPS / fresh volumes:** Pre-create Compose-labeled volumes first (`docker compose -p <compose_project> -f docker-compose.prod.yml up --no-start`), then start and wait for healthy PostgreSQL:
     ```bash
     docker compose -p <compose_project> -f docker-compose.prod.yml up --no-start
     docker compose -p <compose_project> -f docker-compose.prod.yml up -d postgres
     ```
2. **Restore PostgreSQL (`be_quiz`):**
   Substitute custom `POSTGRES_USER` / `POSTGRES_DB` values if overridden in Dokploy:
   ```bash
   gunzip -c be_quiz-backup.sql.gz | docker exec -i <compose_postgres_container> \
     pg_restore -U quiz -d be_quiz --clean --if-exists --no-owner --no-privileges
   ```
3. **Restore Uploads Volume (`/app/public/uploads`):**
   - Inspect archive root paths first (`tar -tf uploads-backup.tar | head`) so files extract directly into `/target/` rather than a nested `/target/uploads/` folder (add `--strip-components=N` only if wrapped in a parent folder).
   - Clear hidden dotfiles cleanly, extract, and enforce non-root `1001:1001` (`nextjs:nodejs`) ownership so uploads and `ADR 0007` orphan pruning do not hit `EACCES`:
     ```bash
     docker run --rm \
       -v <compose_project>_uploads_data:/target \
       -v "$PWD":/backup:ro \
       alpine:3.21 sh -c 'find /target -mindepth 1 -delete && tar -xf /backup/uploads-backup.tar -C /target && chown -R 1001:1001 /target'
     ```
4. **Verify Migrations, Start `app` & Smoke Check:**
   ```bash
   # Always check migration status (and apply pending migrations if restoring an older dump)
   docker compose -p <compose_project> -f docker-compose.prod.yml run --rm migrate ./node_modules/.bin/prisma migrate status
   # If pending migrations are reported, run:
   # docker compose -p <compose_project> -f docker-compose.prod.yml run --rm migrate

   docker compose -p <compose_project> -f docker-compose.prod.yml up -d --wait

   # Verify core table row counts, /auth/login, restored /uploads/<file> serving & UID 1001 writability
   docker exec -i <compose_postgres_container> psql -U quiz -d be_quiz \
     -c 'SELECT (SELECT count(*) FROM "Member") AS members, (SELECT count(*) FROM "Quiz") AS quizzes;'
   docker compose -p <compose_project> -f docker-compose.prod.yml exec -T app \
     node -e "Promise.all(['/auth/login','/uploads/<existing-file>'].map(p=>fetch('http://127.0.0.1:3000'+p).then(r=>r.ok))).then(ok=>process.exit(ok.every(Boolean)?0:1))"
   docker compose -p <compose_project> -f docker-compose.prod.yml exec -T app \
     sh -c 'id -u && touch /app/public/uploads/.restore-check && rm /app/public/uploads/.restore-check'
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
