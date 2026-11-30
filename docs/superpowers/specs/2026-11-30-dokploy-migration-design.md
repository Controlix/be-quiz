# Design Specification: Dokploy Container Readiness & Parallel Production Deployment (`#E.2`)

**Date:** 2026-11-30  
**Status:** Implemented (`v2.9.0` — Live on Dokploy alongside Vercel)  
**Roadmap Item:** `#E.2` (`docs/roadmap.md`)  
**Related Review & ADR:**

- [Vercel-to-Dokploy Migration Review](../reviews/2026-11-29-vercel-to-dokploy-migration-review.md)
- [ADR 0009: Versioned Prisma Migrate Workflow](../../adr/0009-versioned-prisma-migrate-workflow.md)

---

## 1. Intent & Purpose

Resolve all open container, Docker Compose, and migration-runbook defects (`B1`, `B2`, `I1`, `I2`, `M1`, `M2`, `M3`) identified in the 2026-11-29 review, and deploy **be-quiz** live onto the self-hosted **Dokploy** host (`189.105.39.18`) at **`https://be-quiz.marcbogaerts.be`** while keeping the existing **Vercel** production deployment completely intact and operational.

### Why Now

1. `v2.8.0` (`ADR 0009`) checked in `prisma/migrations/0_init/migration.sql` and transitioned `package.json` `"build"` to `prisma migrate deploy`, unblocking deterministic container schema management.
2. `Dockerfile` currently crashes on boot (`B2`) because `runner` executes `npx prisma db push --skip-generate` without `prisma/schema.prisma` or the pinned Prisma CLI in the image, attempting to download Prisma 7 (`P1012`) as non-root `nextjs`. Furthermore, `Dockerfile`'s `deps` stage fails `npm ci` (`"postinstall": "prisma generate"`) without `prisma/schema.prisma`, and `src/app/layout.tsx` (`generateMetadata()`) queries `prisma.teamSetting` during `next build` static prerendering of `/_not-found` without an unreachable-DB fallback.
3. `docker-compose.prod.yml` and `docs/deployment/migration-vercel-to-dokploy.md` contain unresolved configuration, SQL column, permissions, and cutover-ordering errors (`B1`, `I1`, `I2`, `M1`, `M2`, `M3`) that must be corrected and verified in real Docker/Dokploy execution.
4. Running Dokploy in parallel with an isolated clone of Vercel's production database and uploaded assets lets us prove end-to-end production behavior on `be-quiz.marcbogaerts.be` with zero risk to live Vercel traffic.

---

## 2. Goals, Non-Goals, & Anti-Goals

### Goals

- **Container & Compose Architecture (`Approach 1 / Pattern A`):**
  - Fix `Dockerfile` `deps` (`COPY prisma/schema.prisma` before `npm ci`), install `libc6-compat openssl` in `base`, add a dedicated `migrator` stage (with `prisma/schema.prisma`, `prisma/migrations/`, pinned `prisma` `6.19.3` CLI, and offline env flags executing `./node_modules/.bin/prisma migrate deploy`), and restore `runner` to `CMD ["node", "server.js"]` as non-root `nextjs:nodejs` (`1001:1001`).
  - Add a minimal unreachable-DB fallback inside `src/app/layout.tsx`'s `generateMetadata()` so `next build` (`/_not-found` static prerender) succeeds with a dummy build-time `DATABASE_URL` inside `Dockerfile` while runtime pages continue resolving `TeamSetting` dynamically from the database.
  - Add a runtime dynamic Route Handler (`src/app/uploads/[...path]/route.ts`, documented in `docs/api/openapi.yaml`) so `/uploads/...` and `/uploads/feedback/...` files written to `/app/public/uploads` at runtime are served immediately with HTTP `200` (avoiding Next.js standalone's startup-only `public/` scan `404`).
  - Refactor `docker-compose.prod.yml` to run a one-shot `migrate` init service (`restart: "no"`) before starting `app`, remove hardcoded static container/volume/network names, remove default public `0.0.0.0:3001` port binding in favor of Traefik internal port `3000`, align capability defaults (`false`) with `.env.example`, default `APP_URL` safely for local smoke tests, and pass `OPENAI_API_KEY` alongside `GEMINI_API_KEY`.
- **Build Context & Ignore Hygiene:**
  - Update `.dockerignore` to exclude `.env*`, `*.dump`, `tmp-blobs`, and `public/uploads` so local env files, DB dumps, or locally tested uploads are never baked into Docker images (e.g., into `.next/standalone/.env`).
  - Update `.gitignore` to exclude `*.dump`.
- **Runbook & Documentation Accuracy (`B1`, `I1`, `I2`, `M1`, `M2`, `M3`):**
  - Fix every finding in `docs/deployment/migration-vercel-to-dokploy.md` (including Method A external `npx prisma migrate deploy` documentation since `runner` is kept pure) and sync `docs/deployment/overview.md` (Section 3.2 Compose snippet) with the updated `docker-compose.prod.yml`.
- **Live Parallel Dokploy Deployment (`be-quiz.marcbogaerts.be`):**
  - Provision a `be-quiz` project and Compose service in Dokploy (using the pre-configured `Dokploy-be-quiz` GitHub App `ub7oChtZ2S-SbvPkKDd4p` on `Controlix/be-quiz` `main`).
  - Clone Vercel's production PostgreSQL database (using operator-supplied Sensitive production credentials from the Vercel Dashboard) into Dokploy's PostgreSQL container via SSH (`189.105.39.18`), verify `_prisma_migrations` (`0_init`), export Vercel Blob assets into Dokploy's `/app/public/uploads` volume with `1001:1001` ownership, rewrite `"flyerImageUrl"` and `"screenshot"` Blob URLs in Dokploy's cloned database to `/uploads/...`, configure Dokploy environment variables (omitting `BLOB_READ_WRITE_TOKEN`, mirroring Vercel's enabled capability flags/secrets, setting `APP_URL="https://be-quiz.marcbogaerts.be"`), and bind `be-quiz.marcbogaerts.be` via Traefik + Let's Encrypt.
  - Verify the running Dokploy app end-to-end while confirming Vercel remains healthy and unmodified.

### Non-Goals

- Decommissioning Vercel, changing Vercel DNS, or altering Vercel's live database or Vercel Blob bucket.
- Setting up two-way database or upload synchronization between Vercel and Dokploy (Dokploy starts from an isolated production snapshot).
- Modifying Prisma models (`prisma/schema.prisma`), runtime business services (`src/services/*`), or upgrading Prisma to v7 (`#E.1`).
- Writing unit tests that parse `Dockerfile`, `.yml`, or `.sql` text via regex.

### Anti-Goals

- Never execute `npx prisma` inside `migrator` or `runner` containers (prevents accidental runtime fetch of Prisma `7.x`); always invoke `./node_modules/.bin/prisma`.
- Never reintroduce `prisma db push` in `Dockerfile`, `docker-compose.prod.yml`, or `package.json`.
- Never expose PostgreSQL port `5432` or Next.js HTTP port `3000` directly on `0.0.0.0` in `docker-compose.prod.yml`.
- Never swallow database errors inside `src/services/quizService.ts#getConfiguredTeamName` itself (runtime callers like `getDefaultTeamName()` must still surface real DB failures; only `src/app/layout.tsx`'s `generateMetadata()` catches unreachable-DB errors for build-time prerendering).
- Never leave temporary `.ts` scripts under `scripts/` (`knip.json` treats `scripts/**/*.ts` as project entrypoints); keep ad-hoc migration scripts in `/tmp/opencode/`.
- Never run `git commit` or `git push` without explicit user consent.

---

## 3. Constraints & Invariants

1. **Dual-Hosting Compatibility (Vercel + Dokploy):**
   - `package.json` `"build"` retains its `VERCEL_ENV !== 'preview'` guard (`prisma migrate deploy && next build`) so Vercel builds continue functioning identically.
   - `Dockerfile` invokes `npx next build` in the `builder` stage with a dummy `DATABASE_URL`, decoupling image build from database reachability.
2. **Pinned Prisma `6.19.3` & Alpine OpenSSL:**
   - `prisma/schema.prisma` targets `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]`. Installing `libc6-compat` and `openssl` in `base` (`node:24-alpine`) ensures `builder`, `migrator`, and `runner` all have OpenSSL 3.0 libraries consistently.
   - Because `package.json` defines `"postinstall": "prisma generate"` and `@prisma/engines` downloads its binary in `postinstall`, `deps` must copy `prisma/schema.prisma` before `RUN npm ci` (without `--ignore-scripts`).
3. **Non-Root Upload Volume Ownership (`1001:1001`):**
   - `runner` executes as `nextjs:nodejs` (`UID 1001`, `GID 1001`). Any files copied into `/app/public/uploads` must be `chown -R 1001:1001` so new uploads (`src/lib/storage.ts`, `src/lib/feedbackStorage.ts`) and ADR 0007 opportunistic storage pruning succeed.
4. **Blob Path Prefix Invariant:**
   - `@vercel/blob` `blob.pathname` already begins with `uploads/` (`uploads/<file>` and `uploads/feedback/<file>`). Exporting into `./public/${blob.pathname}` creates `./public/uploads/...`; copying into `/app/public/uploads` must copy the _contents_ (`./public/uploads/.`), never nesting `/app/public/uploads/uploads/`.
5. **Dokploy Compose Git Source Dependency & SSH Boundary:**
   - Dokploy's GitHub Compose deployment builds directly from `Controlix/be-quiz` `main`, so committing and pushing repository changes to `main` (with explicit user consent) is required before triggering the Dokploy Compose build.
   - Dokploy API/MCP has no `exec` or binary volume upload endpoint, so `pg_restore`, Phase 3 SQL `UPDATE`, copying binary `uploads/` assets, and `chown -R 1001:1001` execute over SSH on `189.105.39.18` (with `app` stopped during `pg_restore --clean` so no open Prisma connections conflict).
6. **URL-Safe `POSTGRES_PASSWORD` & Sensitive Vercel Credentials:**
   - `docker-compose.prod.yml` interpolates `${POSTGRES_PASSWORD}` directly into the `DATABASE_URL` URI; `POSTGRES_PASSWORD` must contain only URL-safe characters (`[A-Za-z0-9_-]`).
   - Vercel Production `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN` are marked Sensitive in Vercel (masked by `vercel env pull`); they must be supplied from the Vercel Dashboard into `/tmp/opencode/` (never inside the repository) and deleted after cloning. Match `pg_dump` container version to Vercel's PostgreSQL major version if newer than PG 16.
7. **DNS & Git Branch Sync:**
   - DNS `A` record `be-quiz.marcbogaerts.be -> 189.105.39.18` is being configured manually by the operator, enabling Let's Encrypt TLS verification once propagated.
   - Local `main` (`0969e70`) is behind `origin/main` (`43f9578`, Dependabot devDependency updates) and must be fast-forwarded (`git pull --ff-only origin main`) before editing files.

---

## 4. Approaches Considered

### Approach 1: Compose Stack with Dedicated `migrate` Init Service _(Selected)_

- Add a `migrator` build target in `Dockerfile` and keep `runner` minimal (`CMD ["node", "server.js"]`).
- Orchestrate `postgres` -> one-shot `migrate` (`restart: "no"`) -> `app` (`depends_on: migrate: condition: service_completed_successfully`) inside `docker-compose.prod.yml`.
- Deploy as a single Dokploy **Compose** service connected to `Controlix/be-quiz` (`main`).
- **Why selected:** Separates release-time DDL from app process restarts and multi-replica scaling, keeps the production runtime image lean, keeps the entire stack reproducible in Git, and eliminates `npx` Prisma 7 runtime drift.

### Approach 2: Dokploy Native UI Services + Single-Container Entrypoint _(Rejected)_

- Bundle `prisma` CLI and `prisma/migrations/` inside `runner` and execute `./node_modules/.bin/prisma migrate deploy && exec node server.js` on every container start, paired with a separate Dokploy Native PostgreSQL service.
- **Why rejected:** Couples schema migration into app process startup/restarts and bloats the production app container image with the Prisma CLI (~40 MB).

_(Retaining `npx prisma db push` in `Dockerfile` is ruled out by `B2` and `ADR 0009`; sharing Vercel's live database or Blob bucket is ruled out to keep Vercel completely isolated and untouched during Dokploy verification.)_

---

## 5. Detailed Specification

### 5.1 `Dockerfile` Multi-Stage Targets (`B2`)

Update `Dockerfile` with five stages:

1. **`base`:**
   ```dockerfile
   FROM node:24-alpine AS base
   RUN apk add --no-cache libc6-compat openssl
   ```
   _(Design call: installing `libc6-compat openssl` in `base` guarantees Prisma's `linux-musl-openssl-3.0.x` engines work consistently across `deps`, `builder`, `migrator`, and `runner`.)_
2. **`deps`:**
   - `WORKDIR /app`
   - `COPY package.json package-lock.json ./`
   - `COPY prisma/schema.prisma ./prisma/schema.prisma` _(Required so `package.json` `"postinstall": "prisma generate"` succeeds during `npm ci` without disabling `@prisma/engines` postinstall.)_
   - `RUN HUSKY=0 npm ci`
3. **`builder`:**
   - Copies `node_modules` from `deps`, copies source (`COPY . .`), sets `ENV DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"`, runs `npx prisma generate` and `npx next build`.
4. **`migrator` (new target):**
   - `FROM base AS migrator`
   - `WORKDIR /app`
   - `ENV PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1` _(Design call: disables noisy CLI update/checkpoint pings in offline runs.)_
   - `COPY --from=deps /app/node_modules ./node_modules`
   - `COPY package.json ./`
   - `COPY prisma ./prisma`
   - `CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]`
5. **`runner`:**
   - `FROM base AS runner`
   - `WORKDIR /app`
   - `ENV NODE_ENV=production PORT=3000 HOSTNAME="0.0.0.0"`
   - Creates `nodejs` (`1001`) / `nextjs` (`1001`), copies `public`, creates `.next` and `/app/public/uploads` owned by `nextjs:nodejs`, copies `.next/standalone` and `.next/static` with `--chown=nextjs:nodejs`.
   - Switches to `USER nextjs`, exposes `3000`, and sets pure runtime command:
     ```dockerfile
     CMD ["node", "server.js"]
     ```

### 5.2 Build-Time Metadata Fallback (`src/app/layout.tsx`)

Update `src/app/layout.tsx` `generateMetadata()`:

```ts
export async function generateMetadata(): Promise<Metadata> {
  let teamName: string | null = null;
  try {
    teamName = await getConfiguredTeamName();
  } catch {
    // Allow static prerender (/ _not-found) during Docker image builds without a live DB
    teamName = null;
  }
  const title = teamName ? `Be-Quiz - ${teamName}` : "Be-Quiz";
  ...
}
```

- Preserves dynamic per-request `TeamSetting` titles on all app pages (which already export `dynamic = "force-dynamic"`).
- Keeps `getConfiguredTeamName()` and `getDefaultTeamName()` in `src/services/quizService.ts` strict at runtime.

### 5.3 `docker-compose.prod.yml` (`Pattern A` + `M2` Fixes)

Update `docker-compose.prod.yml`:

- **Remove hardcoded names (`M2.3`):** Remove `container_name` (`be_quiz_postgres`, `be_quiz_app`), `volumes.*.name` (`be_quiz_postgres_data`, `be_quiz_uploads_data`), and `networks.*.name` (`be_quiz_network`).
- **Services:**
  1. `postgres` (`image: postgres:17-alpine`, `restart: unless-stopped`, persistent `postgres_data:/var/lib/postgresql/data`, `pg_isready` healthcheck, `be_quiz_net` only — no published host port `5432`).
  2. `migrate`:
     - `build: { context: ., dockerfile: Dockerfile, target: migrator }`
     - `restart: "no"`
     - `environment: { DATABASE_URL: "postgresql://${POSTGRES_USER:-quiz}:${POSTGRES_PASSWORD:-quiz}@postgres:5432/${POSTGRES_DB:-be_quiz}?schema=public" }`
     - `depends_on: { postgres: { condition: service_healthy } }`
     - `networks: [be_quiz_net]`
  3. `app`:
     - `build: { context: ., dockerfile: Dockerfile, target: runner }`
     - `restart: unless-stopped`
     - `expose: ["3000"]` (remove default `0.0.0.0:3001:3000` host exposure `M2.3`; document optional `127.0.0.1:3001:3000` override comment for local loopback debugging only).
     - `APP_URL: ${APP_URL:-http://localhost:3000}` _(Design call: clean local Compose smoke-test fallback while Dokploy supplies `APP_URL=https://be-quiz.marcbogaerts.be`.)_
     - **Capability & env alignment (`M2.2`):** All 5 `ENABLE_*` vars default to `false`; pass both `GEMINI_API_KEY: ${GEMINI_API_KEY:-}` and `OPENAI_API_KEY: ${OPENAI_API_KEY:-}`, plus Google Calendar vars (`GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`).
     - **Uploads persistence:** Mount `${UPLOADS_SOURCE:-uploads_data}:/app/public/uploads` (defaults to Compose-managed `uploads_data`, while allowing an explicit host path via `UPLOADS_SOURCE` if desired).
     - `depends_on`: `postgres: { condition: service_healthy }` and `migrate: { condition: service_completed_successfully }`.
     - `healthcheck`: `["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/auth/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]` (`interval: 15s`, `timeout: 5s`, `retries: 5`, `start_period: 20s`).
     - `networks: [be_quiz_net]`

### 5.4 `.dockerignore` & `.gitignore`

- `.dockerignore`: Add `.env*`, `*.dump`, `tmp-blobs`, and `public/uploads`.
- `.gitignore`: Add `*.dump`.

### 5.5 Runbook & Documentation Fixes

1. **`docs/deployment/migration-vercel-to-dokploy.md`:**
   - Remove the top draft-pending warning banner and reflect the Pattern A Compose `migrate` init-service architecture.
   - **Architecture Summary (`M2.4`):** Update compute row to note `node:24-alpine` (`Node.js 24 LTS`) matching Vercel `Node.js 24`.
   - **Phase 2 (`I2`):**
     - Add `--environment=production` to `npx vercel env pull` plus explicit note on Sensitive Vercel env vars (copying direct non-pooled PostgreSQL URL & `BLOB_READ_WRITE_TOKEN` from Vercel Dashboard when masked).
     - Note `pg_dump` direct non-pooled URL requirement, PostgreSQL major version matching (`postgres:<ver>-alpine` container if newer than local PG), `--no-privileges` on `pg_restore`, and Strategy 2 `docker exec -i <postgres_container> pg_restore ...` over SSH (stopping `app` first during `--clean`).
     - Fix model list (`Member`, `Invite`, `Session`, `Quiz`, `QuizRating`, `Team`, `Rsvp`, `TeamSetting`, `Feedback`, `CalendarEventMapping`) and verify via `prisma migrate status` + `psql` row counts (`"Quiz"`, `"Member"`), plus conditional `0_init` baseline note only for pre-`v2.8.0` dumps lacking `_prisma_migrations`.
   - **Phase 3 (`B1`, `I1`, `M1`):**
     - Fix `M1` in the `export-blobs.ts` snippet (`res.hasMore ? res.cursor : undefined`, `if (!fileRes.ok) throw ...`, keep ad-hoc script outside `scripts/` e.g. `/tmp/export-blobs.ts`, run with `BLOB_READ_WRITE_TOKEN=... npx tsx`).
     - Fix `I1`: copy the _contents_ of `public/uploads/.` into `/app/public/uploads` (preserving `feedback/`, avoiding `/app/public/uploads/uploads/`), and run `chown -R 1001:1001 /app/public/uploads`.
     - Fix `B1`: replace `"flyerUrl"` / `"screenshotUrl"` with exact Prisma columns **`"flyerImageUrl"`** on `"Quiz"` and **`"screenshot"`** on `"Feedback"`.
   - **Phase 4 (`M2`, `B2`):**
     - Instruct mirroring only actually configured production flags/keys from Vercel (no dummy `ENABLE_*="true"` placeholders), mention `OPENAI_API_KEY` alongside `GEMINI_API_KEY`, explain Pattern A (`migrate` init service) for Strategy 2, and document external `DATABASE_URL="..." npx prisma migrate deploy` (or running the `migrator` target) for Strategy 1 / Native UI Method A since `runner` stays pure (`CMD ["node", "server.js"]`).
   - **Phase 5 (`M3`):**
     - Verify Dokploy _before_ switching production DNS (using staging domain or `/etc/hosts` / `Host:` header), clarify optional write-freeze / delta sync for full cutovers vs parallel staging mode, and document deleting temporary `.env.production` / `.dump` files.
2. **`docs/deployment/overview.md`:**
   - Update Section 3.2 Compose snippet to include `migrate` init service, `app` health/completion gates, internal `expose: ["3000"]`, and `prisma migrate deploy` (no stale `db push` or host `3000:3000` conflict notes).
3. **`docs/superpowers/reviews/2026-11-29-vercel-to-dokploy-migration-review.md` & `docs/roadmap.md`:**
   - Mark resolved review checklist items and complete `#E.2` tracking/archival via `documenting-feature-release` on completion.

### 5.6 Live Dokploy Provisioning, Data Cloning & Verification Sequence

Once repository fixes pass local verification and are committed/pushed to `Controlix/be-quiz` `main` (with explicit user consent):

1. **Create Project & Compose Service in Dokploy:**
   - Create Dokploy project `be-quiz` (uses default `production` environment).
   - Create Compose service (`composeType: "docker-compose"`, `composePath: "docker-compose.prod.yml"`) linked to GitHub provider `Dokploy-be-quiz` (`githubId: "ub7oChtZ2S-SbvPkKDd4p"`, repo `Controlix/be-quiz`, branch `main`).
2. **Export Vercel Snapshot (Read-Only on Vercel, Artifacts in `/tmp/opencode/`):**
   - Place operator-provided Sensitive Vercel Production `DATABASE_URL` (direct non-pooled) and `BLOB_READ_WRITE_TOKEN` (plus active capability flags/keys) in `/tmp/opencode/.env.vercel-prod` (`chmod 600`).
   - Check Vercel Postgres major version and run `pg_dump --format=custom --clean --if-exists --no-owner --no-privileges` into `/tmp/opencode/be_quiz_prod.dump`.
   - Run ad-hoc `/tmp/opencode/export-blobs.ts` with `BLOB_READ_WRITE_TOKEN` to download all Blob assets into `/tmp/opencode/uploads/...`.
3. **Configure Dokploy Compose Env, Domain & Initial Deploy:**
   - Generate URL-safe `POSTGRES_PASSWORD` (`[A-Za-z0-9_-]`); set `POSTGRES_USER=quiz`, `POSTGRES_DB=be_quiz`, `APP_URL="https://be-quiz.marcbogaerts.be"`, and mirror active capability flags & secrets from Vercel (explicitly **omitting** `BLOB_READ_WRITE_TOKEN`).
   - Attach domain `be-quiz.marcbogaerts.be` (`serviceName: "app"`, `port: 3000`, `domainType: "compose"`, `https: true`, `certificateType: "letsencrypt"`).
   - Inspect `compose-getConvertedCompose` to confirm `app` attaches to `dokploy-network` while `postgres` remains isolated on `be_quiz_net`.
   - Deploy Compose stack: `postgres` starts healthy -> `migrate` runs `0_init` cleanly -> `app` boots on port `3000`.
4. **Restore Cloned Database & Assets via SSH on `189.105.39.18`:**
   - Transfer `/tmp/opencode/be_quiz_prod.dump` and `/tmp/opencode/uploads` to a temporary directory on `189.105.39.18`.
   - **Stop `app` container** so no Prisma connections hold locks during `pg_restore --clean`.
   - Run `pg_restore --clean --if-exists --no-owner --no-privileges` into the Dokploy Postgres container (`be_quiz`), verify `prisma migrate status` (`Database schema is up to date!`; if restoring a pre-`v2.8.0` schema without `_prisma_migrations`, run `migrate resolve --applied 0_init`).
   - Run the Phase 3 SQL `UPDATE` on `"Quiz"."flyerImageUrl"` and `"Feedback"."screenshot"` to rewrite `https://*.public.blob.vercel-storage.com/...` URLs to `/uploads/...`, and confirm `0` remaining Vercel Blob URLs.
   - Copy exported `uploads/` contents into Dokploy's `/app/public/uploads` volume (avoiding nested `uploads/uploads/`), run `chown -R 1001:1001 /app/public/uploads`, and start `app` again.
5. **Cleanup & Verification:**
   - Delete temporary files in `/tmp/opencode/` locally and on `189.105.39.18`.
   - Verify Dokploy live (`https://be-quiz.marcbogaerts.be/auth/login` HTTP 200 + valid TLS, DB row counts, login/session, flyer `/uploads/...` rendering) and verify Vercel live URL still returns HTTP 200 cleanly.

---

## 6. Review Focus & Testing Strategy

### Review Focus

1. **Container Build, Boot & Prisma Runtime (`B2`):** `Dockerfile` `deps` succeeds `npm ci`, `builder` completes `npx next build` with dummy `DATABASE_URL` (via `src/app/layout.tsx` fallback), `migrator` runs `./node_modules/.bin/prisma migrate deploy` offline without `npx`, and `runner` executes `CMD ["node", "server.js"]` as `UID 1001` without `prisma` CLI or `prisma/migrations`.
2. **Compose Portability, Security & Ordering (`M2`):** `docker-compose.prod.yml` has zero hardcoded container/volume/network names, zero `0.0.0.0` published host ports, all 5 `ENABLE_*` vars defaulting to `false`, and `app` strictly gated on `postgres` health + `migrate` completion.
3. **Runbook Completeness & SQL Accuracy (`B1`, `I1`, `I2`, `M1`, `M2`, `M3`):** `docs/deployment/migration-vercel-to-dokploy.md` and `docs/deployment/overview.md` match actual Prisma schema columns (`"flyerImageUrl"`, `"screenshot"`), model names, `1001:1001` permissions, Method A external migrate, and Pattern A Compose behavior, and the Phase 3 SQL `UPDATE` runs cleanly against real PostgreSQL rows.
4. **Repository Quality Gates & Vercel Preservation:** Full `npm run check:all`, `VERCEL_ENV=preview npm run build`, and dummy-DB `npx next build` pass, proving Vercel workflows remain unbroken.
5. **Live Dokploy & Vercel Coexistence:** `be-quiz` runs live on Dokploy (`https://be-quiz.marcbogaerts.be`: DB cloned, `_prisma_migrations` up to date, assets in `/app/public/uploads` owned by `1001:1001`, zero Blob URLs left, `/auth/login` + `/uploads/...` HTTP 200) while Vercel continues serving live traffic without modification.

### Testing Strategy (1:1 Traceable to Review Focus)

All verification relies on real builds, real container execution, real PostgreSQL queries, and existing project gates (zero mocked Prisma calls and zero source-scraping regex tests):

1. **Docker Targets & Build-Time Dummy DB Verification _(Covers Focus #1, #4)_:**
   - Run `DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy" npx next build` locally to confirm `src/app/layout.tsx` prerenders `/_not-found` cleanly without a live DB.
   - Build both stages (`docker build --target migrator -t be-quiz-migrator:test .` and `docker build --target runner -t be-quiz-app:test .`).
   - Inspect `runner` (`docker run --rm --entrypoint sh be-quiz-app:test -c 'id -u && test ! -e prisma/migrations && test ! -e node_modules/.bin/prisma'`) to prove `UID == 1001` and no Prisma CLI/migrations exist in `runner`.
   - Verify `migrator` has `./node_modules/.bin/prisma` and `prisma/migrations/0_init/migration.sql` and runs offline without network npm resolution.
2. **Isolated Local Compose Smoke Test & Phase 3 SQL Verification _(Covers Focus #1, #2, #3)_:**
   - Boot a clean disposable stack isolated from workspace `.env`:
     `COMPOSE_PROJECT_NAME=bequizsmoke docker compose --env-file /dev/null -f docker-compose.prod.yml up -d`
   - Verify `docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml ps` shows zero `0.0.0.0` published host ports, `migrate` exited `0`, and `app` healthy.
   - Verify inside `app` container (`docker compose -p bequizsmoke exec -T app node -e "console.log(process.env.ENABLE_ICAL_EXPORT, process.env.ENABLE_WHATSAPP_SHARE, process.env.ENABLE_AI_VISION, process.env.ENABLE_EMAIL_REGISTRATION, process.env.ENABLE_SHARED_GOOGLE_CALENDAR)"`) that all 5 `ENABLE_*` vars default to `"false"`, and test `/app/public/uploads` writeability as `UID 1001`.
   - Verify HTTP `200` on `http://127.0.0.1:3000/auth/login` from inside the Compose network.
   - Execute an idempotent second `up -d` to verify `migrate` exits `0` (`No pending migrations to apply`).
   - Inside the disposable `bequizsmoke` Postgres container (inside a rolled-back transaction `BEGIN; ... ROLLBACK;` or disposable test rows), insert dummy `"Quiz"` (`flyerImageUrl = 'https://abc.public.blob.vercel-storage.com/uploads/test.jpg'`) and `"Feedback"` (`screenshot = 'https://abc.public.blob.vercel-storage.com/uploads/feedback/shot.png'`) rows, execute the exact Phase 3 SQL `UPDATE` statements from `docs/deployment/migration-vercel-to-dokploy.md`, and assert both rewrite to `/uploads/test.jpg` and `/uploads/feedback/shot.png`.
   - Tear down disposable stack & volumes (`COMPOSE_PROJECT_NAME=bequizsmoke docker compose --env-file /dev/null -f docker-compose.prod.yml down -v`).
3. **Static & Suite Gates + Vercel Preview Build _(Covers Focus #4)_:**
   - Run `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
   - Run `VERCEL_ENV=preview DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npm run build` to verify Vercel preview builds remain unaffected.
4. **Live Dokploy & Vercel Coexistence Verification _(Covers Focus #5)_:**
   - Verify Dokploy `compose-getConvertedCompose` attaches `dokploy-network` to `app` only.
   - Verify Dokploy Postgres row counts (`"Quiz"`, `"Member"`, `"Feedback"`), `prisma migrate status` (`Database schema is up to date!`), and `0` rows matching `https://%.public.blob.vercel-storage.com/%`.
   - Verify `/app/public/uploads` inside Dokploy `app` container is owned by `1001:1001` with non-nested `feedback/` structure.
   - Verify `https://be-quiz.marcbogaerts.be/auth/login` returns HTTP `200` with valid TLS, login works, an existing uploaded flyer `/uploads/...` returns HTTP `200`, and Vercel's live URL continues returning HTTP `200`.

---

## 7. What's Left for the Builder

- Fast-forward local `main` to `origin/main` (`git pull --ff-only origin main`).
- Update `Dockerfile`, `src/app/layout.tsx`, `docker-compose.prod.yml`, `.dockerignore`, `.gitignore`, `docs/deployment/migration-vercel-to-dokploy.md`, `docs/deployment/overview.md`, and `docs/superpowers/reviews/2026-11-29-vercel-to-dokploy-migration-review.md`.
- Run all local Docker builds, isolated `--env-file /dev/null` Compose smoke test + Phase 3 SQL check, `npm run check:all`, dummy-DB `npx next build`, and `VERCEL_ENV=preview npm run build`.
- Request explicit user consent to commit and push changes to `main` (required for Dokploy GitHub Compose build) and obtain Sensitive Vercel Production credentials (`DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, and active integration keys) into `/tmp/opencode/`.
- Provision Dokploy project + Compose service, clone Vercel production DB + Blob assets into Dokploy via SSH on `189.105.39.18` (with `app` stopped during `pg_restore --clean`), rewrite Blob URLs, verify both Dokploy (`https://be-quiz.marcbogaerts.be`) and Vercel live, clean up `/tmp/opencode/` artifacts locally and remotely, and close out release docs via `documenting-feature-release`.
