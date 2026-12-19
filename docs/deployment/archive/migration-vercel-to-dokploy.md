# Migration Guide: Vercel to Dokploy (Compute, Database & Asset Storage)

> **Historical / Superseded:** This guide is archived for historical reference. The migration from Vercel to Dokploy has been completed, and Vercel has been decommissioned per [ADR 0017](../../adr/0017-decommission-vercel-exclusive-dokploy.md). Dokploy is the exclusive production deployment target (see root [DEPLOYMENT.md](../../DEPLOYMENT.md)).

This guide provides a step-by-step operational procedure for migrating **be-quiz** from **Vercel Serverless PaaS** to a self-hosted **Dokploy** instance, including database records, user-uploaded assets, schema migrations (`prisma migrate deploy`), and runtime environment configuration.

---

## Architecture Summary

| Component               | Current State (Vercel)                                           | Target State (Dokploy)                                                                      |
| :---------------------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| **Compute / Runtime**   | Vercel Serverless Functions (Node.js 24, AWS Lambda in `iad1`)   | Standalone Docker container (`node:24-alpine` Node.js 24 LTS, `node server.js`)             |
| **Reverse Proxy / SSL** | Vercel Edge Network (automated SSL)                              | Dokploy Traefik reverse proxy (automated Let's Encrypt SSL)                                 |
| **Database**            | Managed PostgreSQL (Prisma Postgres / Neon via Vercel Storage)   | Managed PostgreSQL container inside Dokploy with persistent volume                          |
| **Schema Migrations**   | `prisma migrate deploy` on Production build (`package.json`)     | Dedicated Compose `migrate` init service (`migrator` target) or external `prisma migrate`   |
| **Asset Storage**       | Vercel Blob (`@vercel/blob` cloud CDN)                           | Persistent Docker volume mount at `/app/public/uploads` (or optional Vercel Blob retention) |
| **Process Model**       | Ephemeral, scale-to-zero, Next.js `after()` for background tasks | Long-running Node.js process daemon                                                         |

---

## Deployment Strategy Options in Dokploy

You can deploy on Dokploy using either of two official approaches:

- **Strategy 1: Dokploy Native UI Services (Separate Database + Application Services):**
  PostgreSQL and the Next.js application are managed as independent services in the Dokploy web dashboard. Dokploy manages database backups and automatic container restarts separately. Because the `runner` app image stays minimal (`CMD ["node", "server.js"]`), database migrations are applied externally via `npx prisma migrate deploy` (from CI or workstation) or by running the `migrator` target.
- **Strategy 2: Dokploy Compose Stack (`docker-compose.prod.yml` All-in-One — Recommended):**
  The entire multi-container stack (`postgres`, one-shot `migrate` init service, `app`, health checks, network, and persistent volumes) is defined declaratively in Git via `docker-compose.prod.yml` and deployed as a single Dokploy Compose service.

---

## Prerequisites

1. Access to your Dokploy instance web dashboard and SSH access to the Dokploy VPS host.
2. Docker installed on your workstation (used to run `pg_dump` via `postgres:<major>-alpine`, so no local PostgreSQL client installation or version mismatch occurs).
3. Access to Vercel production credentials (via `npx vercel env pull --environment=production`, or directly from the Vercel Dashboard if marked **Sensitive**).
4. DNS access for the target domain (to create or update `A` / `CNAME` records).

---

## Phase 1: Prepare Database on Dokploy

### If Using Strategy 1 (Dokploy Native UI Services):

1. **Create PostgreSQL Instance in Dokploy:**
   - Log into Dokploy → Navigate to your Project (or create `be-quiz`).
   - Click **Add Service** → **Database** → **PostgreSQL**.
   - Configure credentials (use URL-safe password characters `[A-Za-z0-9_-]`):
     - **Database Name:** `be_quiz`
     - **Username:** `quiz`
     - **Password:** Generate a strong password.
   - Configure Storage:
     - Ensure a persistent volume is attached (default `/var/lib/postgresql/data`).
   - Click **Deploy**.
2. **Note Internal Connection URL:**
   ```
   postgresql://quiz:PASSWORD@<postgres-service-name>:5432/be_quiz?schema=public
   ```

### If Using Strategy 2 (Dokploy Compose Stack):

- The PostgreSQL service (`postgres:17-alpine`) and its persistent volume (`postgres_data`) are already defined in `docker-compose.prod.yml` (scoped automatically by Compose project name, with no exposed host port `5432`).
- The internal connection URL is automatically configured as:
  ```
  postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}?schema=public
  ```

---

## Phase 2: Database Data Migration (Dump & Restore)

1. **Extract Vercel Production Database URL:**
   - Always pass `--environment=production` (without it, Vercel CLI pulls Development env vars by default):

     ```bash
     npx vercel env pull --project=be-quiz --environment=production .env.production
     ```

   - **Sensitive Variables Note:** If `DATABASE_URL` or `BLOB_READ_WRITE_TOKEN` are marked **Sensitive** in Vercel, `vercel env pull` leaves them blank/masked. Copy the direct, non-pooled PostgreSQL URL (`postgres://...` or `postgresql://...` — **not** a `prisma+postgres://` Accelerate or PgBouncer transaction-pooler URL, which `pg_dump` cannot dump directly) and `BLOB_READ_WRITE_TOKEN` from the Vercel Dashboard into `.env.production`.
   - Load variables into your shell:

     ```bash
     set -a && source .env.production && set +a
     ```

2. **Create Database Backup Dump (via Docker `postgres:<major>-alpine`):**
   Detect Vercel's PostgreSQL major version and run `pg_dump` in a matching `postgres:<major>-alpine` container so the client version matches the server without needing `pg_dump` installed locally:

   ```bash
   PG_MAJOR=$(docker run --rm -e DATABASE_URL="$DATABASE_URL" postgres:17-alpine \
     sh -c 'psql "$DATABASE_URL" -Atc "SHOW server_version_num;"' | awk '{print int($1/10000)}')

   docker run --rm -v "$PWD":/dump -e DATABASE_URL="$DATABASE_URL" "postgres:${PG_MAJOR}-alpine" \
     pg_dump --format=custom --clean --if-exists --no-owner --no-privileges \
     --dbname="$DATABASE_URL" -f /dump/be_quiz_production_backup.dump
   ```

3. **Restore Dump into Dokploy PostgreSQL:**
   - **If Using Strategy 2 (Compose — port `5432` is intentionally not exposed on the host):**
     Copy `be_quiz_production_backup.dump` to the Dokploy VPS via `scp`, **stop the `app` container** first so no active Prisma connections interfere with `--clean`, and restore via `docker exec` (filtering out any Vercel-managed `prisma_postgres` extension entries that do not exist in standard `postgres:17-alpine`):

     ```bash
     docker stop <compose_app_container>
     docker cp be_quiz_production_backup.dump <compose_postgres_container>:/tmp/restore.dump
     docker exec <compose_postgres_container> sh -c '
       pg_restore -l /tmp/restore.dump | grep -v "prisma_postgres" > /tmp/restore.list &&
       pg_restore -U quiz -d be_quiz --clean --if-exists --no-owner --no-privileges -L /tmp/restore.list /tmp/restore.dump &&
       rm -f /tmp/restore.dump /tmp/restore.list
     '
     ```

   - **If Using Strategy 1 (Native UI with temporary remote access or SSH tunnel):**
     Include `--no-privileges` to match `pg_dump` and avoid role/grant errors:

     ```bash
     pg_restore \
       --clean \
       --if-exists \
       --no-owner \
       --no-privileges \
       --dbname="$DOKPLOY_DATABASE_URL" \
       be_quiz_production_backup.dump
     ```

4. **Verify Migration State & Row Counts:**
   - Check migration history inside the Dokploy Compose network (or via `$DOKPLOY_DATABASE_URL` for Strategy 1):
     ```bash
     docker compose -p <compose_project> run --rm migrate ./node_modules/.bin/prisma migrate status
     ```
     _(Note: Databases exported from `v2.8.0+` already include `_prisma_migrations` with `0_init`. Only if restoring an older pre-`v2.8.0` dump lacking `_prisma_migrations`, run `./node_modules/.bin/prisma migrate resolve --applied 0_init` once before starting `app`.)_
   - Confirm data rows exist across core models (`Member`, `Invite`, `Session`, `Quiz`, `QuizRating`, `Team`, `Rsvp`, `TeamSetting`, `CalendarEventMapping`):
     ```bash
     docker exec -i <compose_postgres_container> psql -U quiz -d be_quiz \
       -c 'SELECT (SELECT count(*) FROM "Quiz") AS quizzes, (SELECT count(*) FROM "Member") AS members, (SELECT count(*) FROM "Rsvp") AS rsvps;'
     ```
     _(Note: The legacy `Feedback` model was externalized to PocketBase in `v2.18.0` per [ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md) and no longer exists in `be-quiz` PostgreSQL.)_

---

## Phase 3: Asset Storage Migration (Quiz Flyer Images)

The application features a built-in **dual-mode storage adapter** (`src/lib/storage.ts`):

- If `BLOB_READ_WRITE_TOKEN` is present: Uses **Vercel Blob**.
- If `BLOB_READ_WRITE_TOKEN` is unset/omitted: Uses **Local Volume Storage (`public/uploads/`)**.

_(Note: User feedback and screenshot uploads were externalized to PocketBase in `v2.18.0` per [ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md), removing `src/lib/feedbackStorage.ts` and the `Feedback` database table.)_

Select one of the two strategies below:

### Option A: Fully Self-Hosted on Dokploy (Recommended)

1. **Export Blobs from Vercel:**
   Create a temporary ad-hoc script outside `scripts/` (e.g., `/tmp/export-blobs.ts`, keeping `scripts/**/*.ts` free of untracked entrypoints for Knip). Because `package.json` uses `"type": "module"`, load `@vercel/blob` from the workspace's `node_modules` via `createRequire`:

   ```ts
   // /tmp/export-blobs.ts
   import { createRequire } from "node:module";
   import fs from "node:fs";
   import path from "node:path";

   const require = createRequire(path.join(process.cwd(), "package.json"));
   const { list } = require("@vercel/blob") as typeof import("@vercel/blob");

   async function downloadBlobs() {
     let cursor: string | undefined;
     do {
       const res = await list({ cursor, limit: 100 });
       for (const blob of res.blobs) {
         const targetPath = path.join("/tmp/exported-blobs", blob.pathname);
         fs.mkdirSync(path.dirname(targetPath), { recursive: true });

         const fileRes = await fetch(blob.downloadUrl);
         if (!fileRes.ok) {
           throw new Error(`Failed to download ${blob.pathname}: HTTP ${fileRes.status}`);
         }
         const buffer = Buffer.from(await fileRes.arrayBuffer());
         fs.writeFileSync(targetPath, buffer);
         console.log(`Downloaded: ${blob.pathname}`);
       }
       cursor = res.hasMore ? res.cursor : undefined;
     } while (cursor);
   }

   downloadBlobs();
   ```

   Run from the repository root with `BLOB_READ_WRITE_TOKEN` loaded in your shell:

   ```bash
   set -a && source .env.production && set +a
   npx tsx /tmp/export-blobs.ts
   ```

2. **Copy Assets into Persistent Volume & Set Non-Root Ownership (`1001:1001`):**
   - **Important Path Nesting Rule:** `blob.pathname` already begins with `uploads/` (`uploads/<file>`), creating `/tmp/exported-blobs/uploads/...`. Copy the **contents** (`uploads/.`) into the volume mount—**never** nest `/app/public/uploads/uploads/`.
   - **Important Permissions Rule:** `Dockerfile` runs Next.js as non-root `nextjs:nodejs` (`UID 1001`, `GID 1001`). Files copied by `root` must be chowned to `1001:1001` so new uploads and ADR 0007 storage pruning do not hit `EACCES`.
   - **For Strategy 2 (Compose, while `app` is stopped):**
     Resolve the host path of the `uploads_data` volume, copy `uploads/.`, and set ownership before starting `app`:

     ```bash
     UPLOADS_DIR=$(docker inspect <compose_app_container> --format '{{range .Mounts}}{{if eq .Destination "/app/public/uploads"}}{{.Source}}{{end}}{{end}}')
     cp -a /tmp/be-quiz-import/uploads/. "$UPLOADS_DIR"/
     chown -R 1001:1001 "$UPLOADS_DIR"
     ```

   - **For Strategy 1 (Native UI Application):**
     Attach a persistent volume mounted at `/app/public/uploads`, copy the contents of `uploads/.` into the volume, and ensure `chown -R 1001:1001 /app/public/uploads`.

3. **Update Database Image URLs (Convert Vercel Blob URLs to Relative Paths):**
   Execute SQL against Dokploy PostgreSQL (using exact schema column name `"flyerImageUrl"`):

   ```sql
   -- Update quiz flyer URLs from Vercel Blob CDN to relative /uploads/ path
   UPDATE "Quiz"
   SET "flyerImageUrl" = regexp_replace("flyerImageUrl", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
   WHERE "flyerImageUrl" LIKE 'https://%.public.blob.vercel-storage.com/%';
   ```

   Verify `0` remaining Vercel Blob URLs, then start `app` (`docker start <compose_app_container>`).

4. **Omit `BLOB_READ_WRITE_TOKEN`** in Dokploy environment variables so future uploads are stored locally on the mounted volume.

### Option B: Retain Vercel Blob as Asset CDN

If you prefer not to manage binary storage on your server:

- Copy `BLOB_READ_WRITE_TOKEN` into your Dokploy environment variables.
- No file downloads or database URL modifications are required; the app will continue reading and writing to Vercel Blob via CDN.

---

## Phase 4: Configure & Deploy on Dokploy

### Method A: Deploy via Dokploy Native UI Services

1. **Create the Application:**
   - In Dokploy: **Add Service** → **Application**.
   - **Source:** GitHub (`Controlix/be-quiz`), **Branch:** `main`.
   - **Build Type:** **Dockerfile** (target `runner`), **Port:** `3000`.
2. **Apply Database Migrations Externally:**
   - Because `runner` runs `CMD ["node", "server.js"]` without bundled `prisma` CLI, run migrations in CI/deploy hooks or from your workstation against the database URL:
     ```bash
     DATABASE_URL="..." npx prisma migrate deploy
     ```
3. **Configure Persistent Volume Mounts (if using Option A for storage):**
   - Volume: `be_quiz_uploads` → `/app/public/uploads` (owned by `1001:1001`).
4. **Configure Environment Variables:**
   - Copy **only** the `ENABLE_*` capability flags and real integration secrets (`GEMINI_API_KEY` or `OPENAI_API_KEY`, `GOOGLE_*`) that are genuinely configured on Vercel. Do **not** set `ENABLE_*="true"` with placeholder strings (`getCapabilities()` treats placeholder keys as enabled and renders broken buttons):

   ```env
   NODE_ENV="production"
   PORT="3000"
   HOSTNAME="0.0.0.0"
   APP_URL="https://quiz.yourdomain.com"
   DATABASE_URL="postgresql://quiz:PASSWORD@<postgres-service-name>:5432/be_quiz?schema=public"
   # Copy only active ENABLE_* flags and credentials from .env.production
   ```

5. **Domains & SSL:**
   - Add domain `quiz.yourdomain.com` on port `3000` and enable **HTTPS / Let's Encrypt**.
6. **Deploy:** Click **Deploy**.

---

### Method B: Deploy via Dokploy Compose (`docker-compose.prod.yml`)

> **Important (Port & Network Isolation):** `docker-compose.prod.yml` uses internal `expose: ["3000"]` (no `0.0.0.0` host ports and no conflict with Dokploy's UI on `3000`). Traefik routes incoming HTTPS traffic across `dokploy-network` directly to `app:3000`. The one-shot `migrate` service (`migrator` target) automatically runs `./node_modules/.bin/prisma migrate deploy` before `app` boots.

1. **Create the Compose Service:**
   - In Dokploy: **Add Service** → **Compose**.
   - **Source:** GitHub (`Controlix/be-quiz`), **Branch:** `main`, **Compose File Path:** `docker-compose.prod.yml`.
2. **Configure Environment Variables:**
   In the Compose **Environment** tab, supply URL-safe `POSTGRES_PASSWORD` (`[A-Za-z0-9_-]`), `APP_URL`, and only the capability flags/secrets actively used in production (all `ENABLE_*` vars default to `false` when omitted; optional `UPLOADS_SOURCE` defaults to the Compose-managed `uploads_data` volume):

   ```env
   POSTGRES_USER="quiz"
   POSTGRES_PASSWORD="your-url-safe-db-password"
   POSTGRES_DB="be_quiz"

   APP_URL="https://quiz.yourdomain.com"
   # Optional: copy only active ENABLE_* flags and credentials (GEMINI_API_KEY or OPENAI_API_KEY, GOOGLE_*)
   ```

3. **Domains & Routing:**
   - In the Compose **Domains** tab, map `quiz.yourdomain.com` to service **`app`** on port **`3000`**.
   - Enable **HTTPS / Let's Encrypt** and automatic HTTPS redirect.
4. **Deploy:** Click **Deploy**. Dokploy builds `migrator` and `runner`, starts `postgres`, runs `migrate`, starts `app`, and exposes the domain via Traefik.

---

## Phase 5: Pre-DNS Verification, Cutover & Cleanup Checklist

- [ ] **Pre-DNS Staging Verification (Before Switching Production DNS):** Verify Dokploy via a staging subdomain (e.g. `be-quiz.yourdomain.com` pointing to your Dokploy host IP) or `/etc/hosts` override before altering production DNS, so you never accidentally test Vercel while thinking you're testing Dokploy.
- [ ] **Health & Navigation:** Visit `https://<dokploy-domain>/auth/login` and verify HTTP `200` and valid Let's Encrypt SSL.
- [ ] **Authentication & Sessions:** Log in with an existing user session to verify database persistence.
- [ ] **Lineups & RSVPs:** Open a pub quiz and toggle an RSVP status to confirm database write transactions.
- [ ] **Asset Display & Uploads:**
  - Verify existing flyer `/uploads/...` images return HTTP `200` and render properly.
  - Upload a new test flyer and confirm saving (and AI OCR if `ENABLE_AI_VISION="true"`).
- [ ] **Google Calendar Sync:** If enabled, verify calendar synchronization works on quiz registration.
- [ ] **Production Cutover (When Retiring Vercel):**
  - Schedule a brief write-freeze window, take a final `pg_dump` + delta Blob sync so writes created during staging aren't lost, restore into Dokploy, and switch the production DNS `A` / `CNAME` record to your Dokploy host IP.
  - _(If running Dokploy as a parallel staging/secondary environment, leave Vercel's existing DNS untouched.)_
- [ ] **Local & Remote Sensitive Artifact Cleanup:** Delete `.env.production`, `be_quiz_production_backup.dump`, `/tmp/export-blobs.ts`, and temporary export folders locally and on the VPS.
- [ ] **Decommission Vercel (Only After Full DNS Cutover):** Once traffic has fully moved and no writes occur on Vercel, pause or delete the Vercel project and database.
