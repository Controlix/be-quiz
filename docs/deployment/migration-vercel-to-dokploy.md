# Migration Guide: Vercel to Dokploy (Compute, Database & Asset Storage)

> **Draft Status — Pending Review Fixes:** Before executing this guide in production, apply the open blockers and operational fixes documented in [Vercel-to-Dokploy Migration Review](../superpowers/reviews/2026-11-29-vercel-to-dokploy-migration-review.md) (specifically Phase 3 SQL column names `"flyerImageUrl"` / `"screenshot"`, `Dockerfile` startup schema handling / `prisma migrate` adoption, `--environment=production`, and `/app/public/uploads` `1001:1001` ownership).

This guide provides a comprehensive, step-by-step operational procedure for migrating **be-quiz** from **Vercel Serverless PaaS** to a self-hosted **Dokploy** instance, including database records, user-uploaded assets, and runtime environment configuration.

---

## Architecture Summary

| Component               | Current State (Vercel)                                           | Target State (Dokploy)                                                                      |
| :---------------------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| **Compute / Runtime**   | Vercel Serverless Functions (Node.js 24, AWS Lambda in `iad1`)   | Standalone Docker container (`node server.js`, Next.js standalone)                          |
| **Reverse Proxy / SSL** | Vercel Edge Network (automated SSL)                              | Dokploy Traefik reverse proxy (automated Let's Encrypt SSL)                                 |
| **Database**            | Managed PostgreSQL (Prisma Postgres / Neon via Vercel Storage)   | Managed PostgreSQL container inside Dokploy with persistent volume                          |
| **Asset Storage**       | Vercel Blob (`@vercel/blob` cloud CDN)                           | Persistent Docker volume mount at `/app/public/uploads` (or optional Vercel Blob retention) |
| **Process Model**       | Ephemeral, scale-to-zero, Next.js `after()` for background tasks | Long-running Node.js process daemon                                                         |

---

## Deployment Strategy Options in Dokploy

You can deploy on Dokploy using either of two official approaches:

- **Strategy 1: Dokploy Native UI Services (Separate Database + Application Services):**
  PostgreSQL and the Next.js application are managed as independent services in the Dokploy web dashboard. Dokploy manages database backups and automatic container restarts separately.
- **Strategy 2: Dokploy Compose Stack (`docker-compose.prod.yml` All-in-One):**
  The entire multi-container stack (database, application, health checks, network, and persistent volumes) is defined declaratively in Git via `docker-compose.prod.yml` and deployed as a single Dokploy Compose service.

---

## Prerequisites

1. Access to your Dokploy instance web dashboard and server.
2. PostgreSQL client tools (`pg_dump`, `pg_restore`, `psql`) installed on your workstation.
3. Access to Vercel production credentials (via `npx vercel env pull` or Vercel Dashboard).
4. DNS access for the target domain (to switch A / CNAME records during cutover).

---

## Phase 1: Prepare Database on Dokploy

### If Using Strategy 1 (Dokploy Native UI Services):

1. **Create PostgreSQL Instance in Dokploy:**
   - Log into Dokploy → Navigate to your Project (or create `be-quiz`).
   - Click **Add Service** → **Database** → **PostgreSQL**.
   - Configure credentials:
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

- The PostgreSQL service and its persistent volume (`be_quiz_postgres_data`) are already defined in `docker-compose.prod.yml`.
- The internal connection URL is automatically configured as:
  ```
  postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}?schema=public
  ```

---

## Phase 2: Database Data Migration (Dump & Restore)

1. **Extract Vercel Production Database URL:**

   ```bash
   npx vercel env pull --project=be-quiz .env.production
   # Locate the DATABASE_URL variable in .env.production
   ```

2. **Create Database Backup Dump:**
   Export all schemas, tables, constraints, and data using `pg_dump`:

   ```bash
   pg_dump \
     --format=custom \
     --clean \
     --if-exists \
     --no-owner \
     --no-privileges \
     --dbname="$DATABASE_URL" \
     -f be_quiz_production_backup.dump
   ```

3. **Restore Dump into Dokploy PostgreSQL:**
   - If restoring remotely, temporarily expose port `5432` or use an SSH tunnel to the Dokploy host:

   ```bash
   pg_restore \
     --clean \
     --if-exists \
     --no-owner \
     --dbname="$DOKPLOY_DATABASE_URL" \
     be_quiz_production_backup.dump
   ```

4. **Verify Database Integrity:**
   Run Prisma schema validation or check row counts to confirm all models (`User`, `Member`, `Session`, `Quiz`, `Lineup`, `Registration`, `CalendarEventMapping`, etc.) migrated successfully:
   ```bash
   DATABASE_URL="$DOKPLOY_DATABASE_URL" npx prisma db push --skip-generate
   ```

---

## Phase 3: Asset Storage Migration (Flyer & Feedback Images)

The application features a built-in **dual-mode storage adapter** (`src/lib/storage.ts` and `src/lib/feedbackStorage.ts`):

- If `BLOB_READ_WRITE_TOKEN` is present: Uses **Vercel Blob**.
- If `BLOB_READ_WRITE_TOKEN` is unset/omitted: Uses **Local Volume Storage (`public/uploads/`)**.

Select one of the two strategies below:

### Option A: Fully Self-Hosted on Dokploy (Recommended)

1. **Export Blobs from Vercel:**
   Run a script to download all public assets using `@vercel/blob`:

   ```ts
   // scripts/export-blobs.ts
   import { list } from "@vercel/blob";
   import fs from "node:fs";
   import path from "node:path";

   async function downloadBlobs() {
     let cursor: string | undefined;
     do {
       const res = await list({ cursor, limit: 100 });
       for (const blob of res.blobs) {
         const targetPath = path.join(process.cwd(), "public", blob.pathname);
         fs.mkdirSync(path.dirname(targetPath), { recursive: true });

         const fileRes = await fetch(blob.downloadUrl);
         const buffer = Buffer.from(await fileRes.arrayBuffer());
         fs.writeFileSync(targetPath, buffer);
         console.log(`Downloaded: ${blob.pathname}`);
       }
       cursor = res.cursor;
     } while (cursor);
   }

   downloadBlobs();
   ```

2. **Mount Persistent Volume in Dokploy:**
   - **For Strategy 1 (UI Application):** In application settings, add a volume mount:
     `be_quiz_uploads` → `/app/public/uploads`.
   - **For Strategy 2 (Compose):** Already pre-configured in `docker-compose.prod.yml` under `uploads_data:/app/public/uploads`.
   - Copy the downloaded files into `/app/public/uploads` on the Dokploy volume.

3. **Update Database Image URLs (Convert Vercel Blob URLs to Relative Paths):**
   Execute SQL against the Dokploy PostgreSQL database to point to the local paths:

   ```sql
   -- Update quiz flyer URLs from Vercel Blob CDN to relative /uploads/ path
   UPDATE "Quiz"
   SET "flyerUrl" = regexp_replace("flyerUrl", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
   WHERE "flyerUrl" LIKE 'https://%.public.blob.vercel-storage.com/%';

   -- Update feedback screenshot URLs
   UPDATE "Feedback"
   SET "screenshotUrl" = regexp_replace("screenshotUrl", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
   WHERE "screenshotUrl" LIKE 'https://%.public.blob.vercel-storage.com/%';
   ```

4. **Omit `BLOB_READ_WRITE_TOKEN`** in Dokploy environment variables so future uploads are stored locally on the mounted volume.

### Option B: Retain Vercel Blob as Asset CDN

If you prefer not to manage binary storage on your server:

- Simply copy `BLOB_READ_WRITE_TOKEN` into your Dokploy environment variables.
- No file downloads or database URL modifications are required; the app will continue reading and writing to Vercel Blob via CDN.

---

## Phase 4: Configure & Deploy on Dokploy

### Method A: Deploy via Dokploy Native UI Services

1. **Create the Application:**
   - In Dokploy: **Add Service** → **Application**.
   - **Source:** GitHub (`Controlix/be-quiz`).
   - **Branch:** `main`.
   - **Build Type:** **Dockerfile**.
   - **Port:** `3000`.

2. **Configure Persistent Volume Mounts (if using Option A for storage):**
   - Volume: `be_quiz_uploads` → `/app/public/uploads`.

3. **Configure Environment Variables:**
   Add environment variables in the **Environment** tab:

   ```env
   NODE_ENV="production"
   PORT="3000"
   HOSTNAME="0.0.0.0"
   APP_URL="https://quiz.yourdomain.com"
   DATABASE_URL="postgresql://quiz:PASSWORD@<postgres-service-name>:5432/be_quiz?schema=public"

   ENABLE_SHARED_GOOGLE_CALENDAR="true"
   ENABLE_AI_VISION="true"
   ENABLE_EMAIL_REGISTRATION="true"
   ENABLE_ICAL_EXPORT="true"
   ENABLE_WHATSAPP_SHARE="true"
   GEMINI_API_KEY="your-gemini-api-key"
   GOOGLE_CALENDAR_ID="your-team-calendar-id@group.calendar.google.com"
   GOOGLE_SERVICE_ACCOUNT_EMAIL="your-service-account@project.iam.gserviceaccount.com"
   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   ```

4. **Domains & SSL:**
   - Add domain `quiz.yourdomain.com`.
   - Enable **HTTPS / Let's Encrypt** with port `3000`.

5. **Deploy:** Click **Deploy**.

---

### Method B: Deploy via Dokploy Compose (`docker-compose.prod.yml`)

> **Important (Port 3000 Conflict Prevention):** Dokploy's own web UI runs on host port `3000` by default. Do not bind `3000:3000` to the host. In `docker-compose.prod.yml`, the application uses `expose: ["3000"]` (internal container port) and maps an optional fallback host port `3001` (`${APP_HOST_PORT:-3001}:3000`). Traefik routes incoming domain traffic on ports 80/443 directly to the container's internal port `3000` across the Docker network.

1. **Create the Compose Service:**
   - In Dokploy: **Add Service** → **Compose**.
   - **Source:** GitHub (`Controlix/be-quiz`).
   - **Branch:** `main`.
   - **Compose File Path:** `docker-compose.prod.yml`.

2. **Configure Environment Variables:**
   In the Compose **Environment** tab, supply the production variables:

   ```env
   POSTGRES_USER="quiz"
   POSTGRES_PASSWORD="your-secure-db-password"
   POSTGRES_DB="be_quiz"

   APP_URL="https://quiz.yourdomain.com"
   ENABLE_SHARED_GOOGLE_CALENDAR="true"
   ENABLE_AI_VISION="true"
   ENABLE_EMAIL_REGISTRATION="true"
   ENABLE_ICAL_EXPORT="true"
   ENABLE_WHATSAPP_SHARE="true"
   GEMINI_API_KEY="your-gemini-api-key"
   GOOGLE_CALENDAR_ID="your-team-calendar-id@group.calendar.google.com"
   GOOGLE_SERVICE_ACCOUNT_EMAIL="your-service-account@project.iam.gserviceaccount.com"
   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   ```

3. **Domains & Routing:**
   - In the Compose **Domains** tab, map `quiz.yourdomain.com` to the `app` container service on port `3000`.
   - Enable **HTTPS / Let's Encrypt** and automatic HTTPS redirect.

4. **Deploy:** Click **Deploy**. Dokploy will pull the repo, build the Next.js standalone container, launch PostgreSQL, run health checks, and expose the domain via Traefik.

---

## Phase 5: Verification & Cutover Checklist

- [ ] **Health & Navigation:** Visit `https://quiz.yourdomain.com/auth/login` and verify HTTP 200 response and SSL validity.
- [ ] **Authentication & Sessions:** Log in with an existing user session to verify database user persistence.
- [ ] **Lineups & RSVPs:** Open a pub quiz and toggle an RSVP status to confirm database write transactions.
- [ ] **Asset Display & Uploads:**
  - Verify existing flyer images render properly.
  - Upload a new test flyer and confirm image saving and AI OCR extraction.
- [ ] **Google Calendar Sync:** If enabled, register for a quiz and check that the team Google Calendar receives the calendar event update.
- [ ] **DNS Switch:**
  - Update the domain's DNS `A` or `CNAME` records to point to your Dokploy host IP.
- [ ] **Decommission Vercel:**
  - After verifying that DNS traffic has fully switched over and no new writes are occurring on Vercel, pause or delete the Vercel project and database to prevent orphaned operations.
