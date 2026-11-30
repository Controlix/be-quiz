# Migration Doc Review: Vercel to Dokploy (`docs/deployment/migration-vercel-to-dokploy.md`)

**Date:** 2026-11-29  
**Branch:** `main`  
**Reviewed Document:** `docs/deployment/migration-vercel-to-dokploy.md`  
**Related Files Checked:** `Dockerfile`, `docker-compose.prod.yml`, `prisma/schema.prisma`, `package.json`, `next.config.ts`, `.env.example`, `.gitignore`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/database/schema.md`, `docs/roadmap.md`, `src/lib/storage.ts`, `src/lib/feedbackStorage.ts`, `src/lib/storagePruner.ts`, `src/lib/auth.ts`, `src/features/capabilities/capabilities.ts`, `src/services/visionService.ts`  
**Status:** Open (2 blockers, 2 important findings, 3 minor findings)  
**Purpose:** Verify operational accuracy, schema/code alignment, and container readiness of the Vercel-to-Dokploy migration guide before executing or publishing it, and capture the follow-up design notes for automated database migrations (`prisma migrate`).

---

## 1. Overall Assessment

The guide is well-structured, clearly separates Dokploy Native UI vs. Compose strategies, and accurately documents the dual-mode storage switch (`BLOB_READ_WRITE_TOKEN` present vs. omitted), port `3000` avoidance with Dokploy's own UI, and session continuity across the domain cutover.

However, the procedure **cannot be executed cleanly as written** due to two deployment-blocking defects:

1. Phase 3's SQL migration queries reference non-existent Prisma columns (`"flyerUrl"` and `"screenshotUrl"` instead of `"flyerImageUrl"` and `"screenshot"`).
2. `Dockerfile`'s startup command (`npx prisma db push --skip-generate && node server.js`) will fail inside the `runner` stage because neither `prisma/schema.prisma` nor the `prisma` CLI is present in the final image.

---

## 2. What Holds Up

- **Dual-Mode Storage Switch:** Accurately reflects `src/lib/storage.ts` and `src/lib/feedbackStorage.ts` (`BLOB_READ_WRITE_TOKEN` set = Vercel Blob; unset = `/app/public/uploads/`).
- **Session Continuity:** `src/lib/auth.ts` validates opaque SHA-256 `tokenHash` values against PostgreSQL's `Session` table with no external signing secret env var, so existing user sessions survive the database migration intact once the same domain points to Dokploy.
- **Port `3000` Conflict Avoidance:** Correctly warns against binding host port `3000` because Dokploy's own dashboard listens on `3000`, and matches `docker-compose.prod.yml` (`expose: ["3000"]` and `${APP_HOST_PORT:-3001}:3000`).
- **Health/Login Verification Route:** `/auth/login` (`src/app/auth/login/page.tsx`) exists and is a valid target for smoke testing.

---

## 3. Findings & Recommended Fixes

### B1 — Wrong SQL column names in Phase 3 URL rewrite (`Blocking`)

- **Where:** `docs/deployment/migration-vercel-to-dokploy.md:154-162` vs. `prisma/schema.prisma:76,178` & `docs/database/schema.md:63,118`
- **Detail:** Phase 3 Step 3 runs:
  - `UPDATE "Quiz" SET "flyerUrl" = ...`
  - `UPDATE "Feedback" SET "screenshotUrl" = ...`
    Neither column exists. In `prisma/schema.prisma`, the actual columns are **`"flyerImageUrl"`** on `"Quiz"` and **`"screenshot"`** on `"Feedback"`. Running the documented SQL fails with `column "..." does not exist`.
- **Recommended Action:** Replace the SQL block with the exact column names:

  ```sql
  UPDATE "Quiz"
  SET "flyerImageUrl" = regexp_replace("flyerImageUrl", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
  WHERE "flyerImageUrl" LIKE 'https://%.public.blob.vercel-storage.com/%';

  UPDATE "Feedback"
  SET "screenshot" = regexp_replace("screenshot", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
  WHERE "screenshot" LIKE 'https://%.public.blob.vercel-storage.com/%';
  ```

### B2 — `Dockerfile` startup `CMD` fails in the `runner` stage (`Blocking`)

- **Where:** `Dockerfile:26-51` (referenced by Phase 4 Method A & Method B in `docs/deployment/migration-vercel-to-dokploy.md:182,216-249`)
- **Detail:** The `runner` stage in `Dockerfile` only copies `public`, `.next/standalone`, and `.next/static` (`lines 36-44`), then switches to `USER nextjs` and executes:
  ```dockerfile
  CMD ["sh", "-c", "npx prisma db push --skip-generate && node server.js"]
  ```
  Because `prisma` is a `devDependency` (`package.json:72`) and `prisma/schema.prisma` is never copied into `runner`, `npx prisma db push --skip-generate` will attempt to download `prisma@latest` (Prisma 7, which rejects `datasource db { url = ... }` with `P1012` per `docs/roadmap.md:232`) as non-root `nextjs` and fail because `prisma/schema.prisma` is missing—preventing `node server.js` from starting.
- **Recommended Action:** Either:
  1. Fix `Dockerfile` (copy `prisma/schema.prisma` plus the pinned `prisma` CLI, or run schema sync outside container startup via a dedicated release/CI step and use `CMD ["node", "server.js"]`), and
  2. Ensure the migration guide reflects whichever mechanism runs `prisma db push` in Dokploy.

### I1 — Phase 3 Option A volume copy nesting & non-root `nextjs` permissions (`Important`)

- **Where:** `docs/deployment/migration-vercel-to-dokploy.md:129,144-148`, `Dockerfile:33-46`, `src/lib/storage.ts:22`, `src/lib/feedbackStorage.ts:25`
- **Detail:**
  1. `blob.pathname` already includes the `uploads/` prefix (`uploads/<file>` and `uploads/feedback/<file>`). The export snippet writes to `./public/${blob.pathname}` (creating `./public/uploads/...`). Instructing the user to copy the downloaded files into `/app/public/uploads` risks nesting `/app/public/uploads/uploads/...` if the `uploads` folder itself is copied rather than its contents (`public/uploads/.`).
  2. `Dockerfile` runs the Next.js server as non-root `nextjs:nodejs` (UID `1001`, GID `1001`). A newly mounted volume or files copied in as `root` will be owned by `root:root`, causing `EACCES: permission denied` when the app attempts to write new flyers/screenshots or prune orphaned files.
- **Recommended Action:** Clarify copying the _contents_ of `public/uploads/` into `/app/public/uploads` (preserving `feedback/`), and add an explicit ownership step (`chown -R 1001:1001 /app/public/uploads` or `docker exec -u root ... chown -R nextjs:nodejs /app/public/uploads`).

### I2 — Phase 2 `vercel env pull`, pooled URLs, Strategy 2 access, & verification gaps (`Important`)

- **Where:** `docs/deployment/migration-vercel-to-dokploy.md:68-103`, `DEPLOYMENT.md:177`, `docker-compose.prod.yml:1-19`, `prisma/schema.prisma`
- **Detail:**
  1. **Missing `--environment=production` (line 70):** `npx vercel env pull --project=be-quiz .env.production` omits `--environment=production`, so Vercel CLI pulls Development env vars by default. Also remind the operator to source `.env.production` (`set -a; source .env.production; set +a`) before using `"$DATABASE_URL"`.
  2. **Pooled vs. direct DB URL:** `pg_dump` fails or hangs against `prisma+postgres://` (Prisma Accelerate) or PgBouncer/Neon transaction poolers; note that the direct non-pooled PostgreSQL URL is required.
  3. **Strategy 2 has no exposed host port `5432`:** `docker-compose.prod.yml` attaches `postgres` only to `be_quiz_net` without publishing port `5432`. A remote `$DOKPLOY_DATABASE_URL` command from a workstation will not connect unless the user restores via `docker exec -i be_quiz_postgres pg_restore ...` over SSH (or creates an SSH tunnel).
  4. **Privileges & PG version matching:** Add `--no-privileges` to `pg_restore` (matching `pg_dump`) to prevent role/grant errors when restoring into `quiz`, and note that local `pg_dump`/`pg_restore` versions should match `postgres:16-alpine`.
  5. **Non-existent model names (line 99):** Lists `User`, `Lineup`, and `Registration`. Actual models in `prisma/schema.prisma` are `Member`, `Invite`, `Session`, `Quiz`, `QuizRating`, `Team`, `Rsvp`, `TeamSetting`, `Feedback`, and `CalendarEventMapping`.
  6. **Verification only checks DDL (line 101):** `prisma db push --skip-generate` does not verify that data was restored. Add a `psql` row-count query (e.g., `SELECT count(*) FROM "Quiz"; SELECT count(*) FROM "Member";`).

### M1 — Phase 3 Blob export script completeness (`Minor`)

- **Where:** `docs/deployment/migration-vercel-to-dokploy.md:116-142`, `src/lib/storagePruner.ts:145-146`
- **Detail:**
  - Clarify that `scripts/export-blobs.ts` is an ad-hoc script (not checked into `scripts/`), requires `BLOB_READ_WRITE_TOKEN` in the shell, and runs via `npx tsx`.
  - Check `res.hasMore` in the pagination loop (`cursor = res.hasMore ? res.cursor : undefined`, matching `src/lib/storagePruner.ts:145-146`) and check `if (!fileRes.ok)` before calling `writeFileSync` so failed downloads do not write error pages as image files.

### M2 — Phase 4 environment placeholders, Compose defaults, & host binding (`Minor`)

- **Where:** `docs/deployment/migration-vercel-to-dokploy.md:11,188-249`, `docker-compose.prod.yml:27-46,56-64`, `src/features/capabilities/capabilities.ts:6-22`, `src/services/visionService.ts:108`
- **Detail:**
  1. **Placeholder secrets enable broken capabilities:** Both Method A and Method B env examples set all 5 `ENABLE_*` flags to `"true"` with placeholder strings (`"your-gemini-api-key"`, etc.). Because `getCapabilities()` treats any non-empty string as truthy, leaving placeholder values activates broken UI buttons. Advise copying only the flags/keys actually enabled on Vercel (and mention `OPENAI_API_KEY` as a supported alternative to `GEMINI_API_KEY`).
  2. **Capability default drift in `docker-compose.prod.yml`:** `docker-compose.prod.yml:41-42` defaults `ENABLE_ICAL_EXPORT` and `ENABLE_WHATSAPP_SHARE` to `true`, whereas `.env.example` and `docs/deployment/overview.md` default all capability flags to `false`.
  3. **Compose port exposure & static names:** `docker-compose.prod.yml:31` binds `${APP_HOST_PORT:-3001}:3000` on `0.0.0.0:3001` (exposing the app directly over HTTP bypassing Traefik unless firewalled or bound to `127.0.0.1`), and hardcodes `container_name` / volume / network names (`be_quiz_postgres`, `be_quiz_app`, etc.), preventing multiple environments or teams on the same Dokploy host.
  4. **Node runtime version:** Architecture Summary (`line 11`) states Vercel runs Node.js 24, whereas `Dockerfile:2` builds on `node:22-alpine`.

### M3 — Phase 5 verification ordering, write-freeze window, & cleanup (`Minor`)

- **Where:** `docs/deployment/migration-vercel-to-dokploy.md:253-265`, `.gitignore`
- **Detail:**
  1. **Pre-DNS testing order:** Step 1 checks `https://quiz.yourdomain.com/auth/login` _before_ Step 6 switches DNS—meaning Step 1 tests Vercel rather than Dokploy. Recommend verifying Dokploy first via a temporary staging domain or `/etc/hosts` override (updating `APP_URL` to match the final production domain before cutover).
  2. **Zero-data-loss cutover:** Between Phase 2 (`pg_dump`) and Phase 5 (DNS switch), users on Vercel can still create RSVPs, quizzes, or uploads. Add a short maintenance/write-freeze window with a final `pg_dump` + delta blob sync before flipping DNS.
  3. **Sensitive file cleanup:** Remind the operator to delete `.env.production` and `be_quiz_production_backup.dump` locally after migration (`*.dump` is not in `.gitignore`).

---

## 4. Follow-Up Architecture Notes: Automated DB Migrations (`prisma migrate`)

### Why `Dockerfile` Should Not Run `prisma db push` in App `CMD`

- **Original Intent:** `package.json:11` defines `"build": "prisma db push && next build"`, which works on Vercel because `DATABASE_URL` points to an already-running managed DB during build. During `docker build`, no database container is running yet (`Dockerfile:22`), so `prisma db push` was moved to container startup (`CMD` at `Dockerfile:51`) for zero-touch Dokploy deploys.
- **Why It Is Problematic:**
  1. Conflates release/deploy-time DDL with process startup (restarts and multi-replica scaling re-run schema sync).
  2. Breaks Next.js `output: "standalone"` minimalism (excludes `prisma` devDependency and `prisma/schema.prisma`, causing the current `B2` boot failure).
  3. `prisma db push` is state-diffing with no history table and refuses or risks data loss on breaking column changes.

### Flyway / Liquibase Equivalent in Prisma

| Concept                    | Flyway / Liquibase                            | Prisma (`prisma migrate`)                                   |
| :------------------------- | :-------------------------------------------- | :---------------------------------------------------------- |
| **Migration files**        | `V1__init.sql` / changelogs in Git            | `prisma/migrations/<timestamp>_<name>/migration.sql` in Git |
| **History table**          | `flyway_schema_history` / `DATABASECHANGELOG` | `_prisma_migrations` (checksums, timestamps, status)        |
| **Create migration (dev)** | Author SQL / diff changelog                   | `npx prisma migrate dev --name <change>`                    |
| **Apply pending (prod)**   | `flyway migrate` on deploy                    | `npx prisma migrate deploy` (idempotent, advisory-locked)   |
| **Baseline existing DB**   | `flyway baseline`                             | `npx prisma migrate resolve --applied <baseline_name>`      |

### One-Time Baseline Procedure (Existing Production DB)

Because the existing Vercel database was created with `prisma db push` and has no `_prisma_migrations` table yet:

1. Generate an initial SQL baseline matching `prisma/schema.prisma` into `prisma/migrations/0_init/migration.sql` using `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`.
2. After restoring the production dump to Dokploy PostgreSQL, mark the baseline as applied without re-executing it:
   ```bash
   npx prisma migrate resolve --applied 0_init
   ```
3. Commit future `prisma/migrations/*` folders generated by `npx prisma migrate dev` whenever `prisma/schema.prisma` changes.

### Recommended Dokploy Execution Patterns (To Choose When Resuming)

- **Pattern A — Dedicated `migrate` Init Service in `docker-compose.prod.yml` (Recommended for Compose):**
  - Keep the Next.js `app` container pure (`CMD ["node", "server.js"]`).
  - Add a lightweight `migrator` target in `Dockerfile` (containing `prisma/schema.prisma`, `prisma/migrations/`, and pinned `./node_modules/.bin/prisma`) and run it as a one-shot `migrate` service with `restart: "no"`.
  - Gate `app` with `depends_on: { postgres: { condition: service_healthy }, migrate: { condition: service_completed_successfully } }`.
- **Pattern B — Single-Container Startup Entrypoint (For Dokploy Native UI Application without Compose):**
  - Copy `prisma/schema.prisma`, `prisma/migrations/`, and the pinned local `node_modules/prisma` + `node_modules/.bin/prisma` from `deps` into `runner`.
  - Run `./node_modules/.bin/prisma migrate deploy && exec node server.js` (never `npx`, so it runs offline with pinned Prisma `6.19.3` instead of fetching Prisma 7 at runtime).

### Repo Alignment Checklist When Implementing

- [x] Initialize `prisma/migrations/0_init/migration.sql` and decide between Pattern A (Compose `migrate` service) and Pattern B (pinned single-container entrypoint). _(Pattern A selected; `0_init` shipped in `v2.8.0`.)_
- [x] Update `Dockerfile` (remove broken `npx prisma db push --skip-generate` in `runner`).
- [x] Update `docker-compose.prod.yml` (Pattern A `migrate` init service) and fix host port / static container-name / capability-default caveats (`M2`).
- [x] Align `package.json:11` (`VERCEL_ENV !== 'preview'` `prisma migrate deploy && next build` shipped in `v2.8.0`; `Dockerfile` `builder` runs `npx next build`).
- [x] Update `docs/deployment/overview.md` (`Sections 3.1-3.3` & `Section 4` `prisma migrate` workflow).
- [x] Resolve `B1`, `I1`, `I2`, `M1`, `M2`, and `M3` in `docs/deployment/migration-vercel-to-dokploy.md`.
