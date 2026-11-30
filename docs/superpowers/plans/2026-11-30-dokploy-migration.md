# Dokploy Container Readiness & Parallel Production Deployment (`#E.2`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking — mark each `- [x]` immediately upon completion before moving to the next step.

**Goal:** Fix all container, Docker Compose, and migration-runbook defects (`B1`, `B2`, `I1`, `I2`, `M1`, `M2`, `M3`), verify locally, and deploy **be-quiz** live on Dokploy at `https://be-quiz.marcbogaerts.be` with an isolated clone of Vercel's production database and assets while keeping Vercel running uninterrupted.

**Architecture:** Refactor `Dockerfile` to separate a pinned offline `migrator` stage (`./node_modules/.bin/prisma migrate deploy`) from a minimal non-root `runner` stage (`CMD ["node", "server.js"]`, `UID 1001`), orchestrate `postgres -> migrate -> app` inside `docker-compose.prod.yml`, add a build-time unreachable-DB fallback in `src/app/layout.tsx`'s `generateMetadata()`, update all migration docs, and deploy the Compose stack to Dokploy (`189.105.39.18`) via the configured GitHub App (`Dokploy-be-quiz`) followed by SSH snapshot restore.

**Tech Stack:** Next.js `16.4.6` (`output: "standalone"`), Prisma `6.19.3`, PostgreSQL `17` (`postgres:17-alpine`), Docker / Docker Compose, Node.js `24` (`node:24-alpine`), Vitest `5.x`, Dokploy + Traefik + Let's Encrypt.

**Spec:** [docs/superpowers/specs/2026-11-30-dokploy-migration-design.md](../specs/2026-11-30-dokploy-migration-design.md)

## Global Constraints

- **Dual-Hosting Compatibility:** Keep `package.json` `"build"` (`VERCEL_ENV !== 'preview'` guard) and Vercel Blob/DB untouched; `Dockerfile` `builder` runs `npx next build` with dummy `DATABASE_URL`.
- **Pinned Prisma `6.19.3` & OpenSSL:** Never run `npx prisma` in containers (`migrator` or `runner`); install `libc6-compat openssl` in `base`, copy `prisma/schema.prisma` before `HUSKY=0 npm ci` in `deps`, and run `./node_modules/.bin/prisma migrate deploy` offline.
- **Non-Root Uploads & Path Prefix:** `runner` runs as `nextjs:nodejs` (`1001:1001`); `/app/public/uploads` must be owned by `1001:1001` with non-nested `feedback/` contents (copy `uploads/.`, never `uploads/uploads/`).
- **No Synthetic Regex Tests:** Never test `Dockerfile`, `.yml`, or `.sql` via `fs.readFileSync`/regex assertions; verify via real Docker builds, isolated Compose boot, real Postgres queries, and `npm run check:all`.
- **Artifact Hygiene:** Never leave temporary `.ts` scripts under `scripts/` (`knip.json` scans `scripts/**/*.ts`) or unignored dumps/envs in the repo; keep temporary migration files/scripts in `/tmp/opencode/` (resolving workspace packages via `createRequire(path.join(process.cwd(), "package.json"))`).
- **Strict Runtime Service Errors:** Never swallow DB errors inside `src/services/quizService.ts#getConfiguredTeamName`; catch unreachable-DB errors only in `src/app/layout.tsx`'s `generateMetadata()`.
- **No Auto-Commits:** Never run `git commit` or `git push` without explicit user consent (`AGENTS.md`).

## Review Focus

1. **Unreachable DB during `next build` (`src/app/layout.tsx`):** `generateMetadata()` runs during `/_not-found` static prerender with `DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"`; verify unit test rejection fallback and real dummy-DB `npx next build` exit `0`.
2. **Offline `migrator` & Pure `runner` (`Dockerfile`):** Verify `deps` succeeds `npm ci`, `runner` runs as `UID 1001` with zero `prisma` CLI/`prisma/migrations/`, and `migrator` completes `prisma migrate deploy` offline without downloading Prisma 7 (`--network none` CLI check + Compose run).
3. **Isolated Compose Defaults & Network Isolation (`docker-compose.prod.yml`):** Under `--env-file /dev/null`, verify zero `0.0.0.0` host ports, all 5 `ENABLE_*` vars default to `"false"`, `app` waits for `migrate` exit `0` (`up -d --wait`), `/app/public/uploads` is writable by `UID 1001`, and restart is idempotent.
4. **Phase 3 SQL Column Rewrite & Runbook Accuracy (`docs/deployment/`):** Execute exact `"Quiz"."flyerImageUrl"` and `"Feedback"."screenshot"` `UPDATE` statements against real PostgreSQL rows containing `public.blob.vercel-storage.com` URLs and verify full `npm run check:all` + `VERCEL_ENV=preview npm run build`.
5. **Live Dokploy Cutover Safety & Vercel Coexistence:** Ensure `app` is stopped during `pg_restore --clean`, `POSTGRES_PASSWORD` uses `[A-Za-z0-9_-]`, `dokploy-network` attaches only to `app`, `/app/public/uploads` is `1001:1001` before `app` starts, `https://be-quiz.marcbogaerts.be/auth/login` + flyers return HTTP `200`, and Vercel remains HTTP `200`.

---

### Task 1: Sync `main` with `origin/main` & Add Build-Time Metadata Fallback

**Files:**

- Modify: `tests/app/layout-metadata.test.ts:1-42`
- Modify: `src/app/layout.tsx:7-10`

**Interfaces:**

- Preserves `generateMetadata(): Promise<Metadata>` in `src/app/layout.tsx` and `getConfiguredTeamName(): Promise<string | null>` in `src/services/quizService.ts` (unchanged).
- Produces build-safe `src/app/layout.tsx` consumed by `Dockerfile` `builder` stage (`npx next build` with dummy `DATABASE_URL`) in Task 2.

- [x] **Step 1: Fast-forward local `main` to `origin/main`**

  Run: `git pull --ff-only origin main`
  Expected: Fast-forwards `main` cleanly to `43f9578` with clean working tree (aside from untracked/planned spec+plan docs).

- [x] **Step 2: Write the failing test in `tests/app/layout-metadata.test.ts`**

  Add a third test case to `describe("RootLayout generateMetadata", ...)` in `tests/app/layout-metadata.test.ts`:

  ```ts
  it("falls back to 'Be-Quiz' when getConfiguredTeamName rejects without a reachable database", async () => {
    vi.mocked(getConfiguredTeamName).mockRejectedValue(
      new Error("Can't reach database server at localhost:5432")
    );

    const metadata = await generateMetadata();

    expect(metadata.title).toBe("Be-Quiz");
    expect(metadata.appleWebApp).toEqual(
      expect.objectContaining({
        title: "Be-Quiz",
        capable: true,
      })
    );
  });
  ```

- [x] **Step 3: Run the new test to verify it fails**

  Run: `npx vitest run tests/app/layout-metadata.test.ts`
  Expected: FAIL on the third test with `Error: Can't reach database server at localhost:5432`.

- [x] **Step 4: Implement fallback `try/catch` in `src/app/layout.tsx`**

  Update `generateMetadata()` in `src/app/layout.tsx` so `getConfiguredTeamName()` is wrapped in `try { teamName = await getConfiguredTeamName(); } catch { teamName = null; }` (no unused catch binding per `tsconfig.json` `noUnusedLocals`), while leaving `src/services/quizService.ts` unmodified.

- [x] **Step 5: Run Vitest and dummy-DB `next build` to verify both pass**

  Run:
  - `npx vitest run tests/app/layout-metadata.test.ts`
  - `DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy" npx next build`
    Expected: All 3 tests in `tests/app/layout-metadata.test.ts` PASS, and `npx next build` completes with exit code `0` despite dummy `DATABASE_URL`.

- [x] **Step 6: Add dynamic runtime `/uploads/[...path]` route handler (`src/app/uploads/[...path]/route.ts`)**

  - Write TDD unit tests in `tests/api/uploads-serve.test.ts` (flyers, nested feedback PNG/WEBP, 404 missing, path-traversal and disallowed-extension blocks).
  - Implement `src/app/uploads/[...path]/route.ts` and document `/uploads/{path}` in `docs/api/openapi.yaml`.
  - Verify `npx vitest run tests/api/uploads-serve.test.ts` passes (`4/4`) and a runtime-written `/app/public/uploads/runtime-smoke.jpg` returns HTTP `200` (`image/jpeg`) in Docker Compose without restarting the container.

---

### Task 2: Refactor `Dockerfile`, `docker-compose.prod.yml`, `.dockerignore`, and `.gitignore`

**Files:**

- Modify: `.dockerignore:1-8`
- Modify: `.gitignore:1-12`
- Modify: `Dockerfile:1-51`
- Modify: `docker-compose.prod.yml:1-64`

**Interfaces:**

- Consumes build-safe `src/app/layout.tsx` from Task 1 and `prisma/migrations/0_init/migration.sql`.
- Produces multi-stage `migrator` and `runner` targets in `Dockerfile` and Pattern A Compose orchestration in `docker-compose.prod.yml` consumed by Task 3 docs and Task 5 Dokploy deployment.

- [x] **Step 1: Update `.dockerignore` and `.gitignore`**

  - Add `.env*`, `*.dump`, `tmp-blobs`, and `public/uploads` to `.dockerignore`.
  - Add `*.dump` to `.gitignore`.

- [x] **Step 2: Refactor `Dockerfile` with `base` OpenSSL, `deps` schema copy, `migrator` target, and pure `runner`**

  Update `Dockerfile`:
  - `base`: `FROM node:24-alpine AS base` followed by `RUN apk add --no-cache libc6-compat openssl`.
  - `deps`: copy `package.json package-lock.json ./` and `prisma/schema.prisma ./prisma/schema.prisma`, then `RUN HUSKY=0 npm ci`.
  - `builder`: `COPY --from=deps /app/node_modules ./node_modules`, `COPY . .`, `ENV DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"`, `RUN npx prisma generate && npx next build`.
  - `migrator`: `FROM base AS migrator`, `WORKDIR /app`, `ENV PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1`, copy `node_modules` from `deps`, `package.json`, and `prisma`, `CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]`.
  - `runner`: `FROM base AS runner`, `WORKDIR /app`, `ENV NODE_ENV=production PORT=3000 HOSTNAME="0.0.0.0"`, create `nodejs`/`nextjs` (`1001:1001`), copy `public`, create `.next` & `/app/public/uploads` owned by `nextjs:nodejs`, copy `.next/standalone` & `.next/static` with `--chown=nextjs:nodejs`, `USER nextjs`, `EXPOSE 3000`, `CMD ["node", "server.js"]`.

- [x] **Step 3: Refactor `docker-compose.prod.yml` for Pattern A + `M2` portability & security fixes**

  Update `docker-compose.prod.yml`:
  - Remove hardcoded `container_name`, `volumes.*.name`, and `networks.*.name`.
  - Define `postgres` (`postgres:17-alpine`, `pg_isready` healthcheck, `be_quiz_net` only, no `ports`).
  - Define `migrate` (`build: { context: ., dockerfile: Dockerfile, target: migrator }`, `restart: "no"`, `DATABASE_URL` pointing to `postgres:5432`, `depends_on: { postgres: { condition: service_healthy } }`, `networks: [be_quiz_net]`).
  - Define `app` (`build: { context: ., dockerfile: Dockerfile, target: runner }`, `restart: unless-stopped`, `expose: ["3000"]` with no default `0.0.0.0` `ports` mapping, `APP_URL: ${APP_URL:-http://localhost:3000}`, all 5 `ENABLE_*` defaults set to `false`, `GEMINI_API_KEY` + `OPENAI_API_KEY` + Google Calendar env vars, volume `${UPLOADS_SOURCE:-uploads_data}:/app/public/uploads`, `depends_on` both `postgres` (`service_healthy`) and `migrate` (`service_completed_successfully`), healthcheck hitting `http://127.0.0.1:3000/auth/login`, `networks: [be_quiz_net]`).

- [x] **Step 4: Build Docker targets and verify `runner` & offline `migrator` isolation**

  Run:
  - `docker build --target migrator -t be-quiz-migrator:test .`
  - `docker build --target runner -t be-quiz-app:test .`
  - `docker run --rm --entrypoint sh be-quiz-app:test -c 'test "$(id -u)" = "1001" && test ! -e prisma/migrations && test ! -e node_modules/.bin/prisma && echo runner-ok'`
  - `docker run --rm --network none --entrypoint sh be-quiz-migrator:test -c './node_modules/.bin/prisma --version | grep -q "6.19.3" && test -f prisma/migrations/0_init/migration.sql && echo migrator-ok'`
    Expected: Both image builds exit `0`, `runner-ok` prints, and `migrator-ok` prints offline.

- [x] **Step 5: Run isolated Compose smoke test (`--env-file /dev/null`) and verify defaults, ordering & idempotency**

  Run:
  - `COMPOSE_PROJECT_NAME=bequizsmoke docker compose --env-file /dev/null -f docker-compose.prod.yml up -d --wait`
  - `docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml ps`
  - `docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml logs migrate`
  - `docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml exec -T app node -e "const flags=['ENABLE_ICAL_EXPORT','ENABLE_WHATSAPP_SHARE','ENABLE_AI_VISION','ENABLE_EMAIL_REGISTRATION','ENABLE_SHARED_GOOGLE_CALENDAR']; console.log(flags.map(k=>k+'='+process.env[k]).join(' ')); if(flags.some(k=>process.env[k]!=='false')) process.exit(1);"`
  - `docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml exec -T app sh -c 'touch /app/public/uploads/.smoke && rm /app/public/uploads/.smoke && node -e "fetch(\"http://127.0.0.1:3000/auth/login\").then(r=>{console.log(r.status);process.exit(r.status===200?0:1)})"'`
  - `COMPOSE_PROJECT_NAME=bequizsmoke docker compose --env-file /dev/null -f docker-compose.prod.yml up -d --wait && docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml logs migrate`
    Expected: Zero published `0.0.0.0` ports in `ps`, `migrate` exits `0` applying `0_init`, all 5 `ENABLE_*` vars equal `"false"`, `/app/public/uploads` is writable by `UID 1001`, `/auth/login` returns `200`, and second `up -d --wait` logs `No pending migrations to apply`.

- [x] **Step 6: Verify Phase 3 SQL rewrite against disposable `bequizsmoke` Postgres, then tear down**

  Run against `bequizsmoke` `postgres` inside a rolled-back transaction (`docker compose --env-file /dev/null -p bequizsmoke -f docker-compose.prod.yml exec -T postgres psql -v ON_ERROR_STOP=1 -U quiz -d be_quiz`):

  ```sql
  BEGIN;
  INSERT INTO "Member" ("id", "name") VALUES ('sql_test_member', 'SQL Test');
  INSERT INTO "Quiz" ("id", "title", "startsAt", "location", "flyerImageUrl", "createdById", "updatedAt")
    VALUES ('sql_test_quiz', 'Test Quiz', NOW(), 'Gent', 'https://xyz.public.blob.vercel-storage.com/uploads/test.jpg', 'sql_test_member', NOW());
  INSERT INTO "Feedback" ("id", "message", "pageUrl", "screenshot", "updatedAt")
    VALUES ('sql_test_fb', 'Test msg', '/quizzes', 'https://xyz.public.blob.vercel-storage.com/uploads/feedback/shot.png', NOW());

  UPDATE "Quiz"
  SET "flyerImageUrl" = regexp_replace("flyerImageUrl", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
  WHERE "flyerImageUrl" LIKE 'https://%.public.blob.vercel-storage.com/%';

  UPDATE "Feedback"
  SET "screenshot" = regexp_replace("screenshot", '^https://[^/]+\.public\.blob\.vercel-storage\.com/', '/')
  WHERE "screenshot" LIKE 'https://%.public.blob.vercel-storage.com/%';

  SELECT "flyerImageUrl" FROM "Quiz" WHERE "id" = 'sql_test_quiz';
  SELECT "screenshot" FROM "Feedback" WHERE "id" = 'sql_test_fb';
  ROLLBACK;
  ```

  Then tear down disposable artifacts:
  - `COMPOSE_PROJECT_NAME=bequizsmoke docker compose --env-file /dev/null -f docker-compose.prod.yml down -v`
  - `docker rmi be-quiz-migrator:test be-quiz-app:test`
    Expected: Outputs `/uploads/test.jpg` and `/uploads/feedback/shot.png` with exit `0`, and disposable containers/volumes/test images are cleanly removed.

---

### Task 3: Fix Migration Runbook, Deployment Overview & Review Status + Run Quality Gates

**Files:**

- Modify: `docs/deployment/migration-vercel-to-dokploy.md:1-278`
- Modify: `docs/deployment/overview.md:62-128`
- Modify: `docs/superpowers/reviews/2026-11-29-vercel-to-dokploy-migration-review.md:151-158`
- Modify: `docs/roadmap.md:248-255`

**Interfaces:**

- Synchronizes documentation with exact `Dockerfile` and `docker-compose.prod.yml` contracts established in Task 2.

- [x] **Step 1: Fix all `B1`, `I1`, `I2`, `M1`, `M2`, `M3` items in `docs/deployment/migration-vercel-to-dokploy.md`**

  Update `docs/deployment/migration-vercel-to-dokploy.md`:
  - Remove the top draft-pending warning banner and reflect Pattern A Compose `migrate` init-service architecture.
  - Update Architecture Summary runtime row (`node:24-alpine` Node.js 24 LTS matching Vercel Node.js 24).
  - Phase 2 (`I2`): add `--environment=production` + `set -a; source .env.production; set +a`, note Sensitive Vercel Dashboard credentials & direct non-pooled URL, recommend running `pg_dump` via `docker run --rm postgres:<major>-alpine` (so no local PostgreSQL client installation or version mismatch occurs), `--no-privileges` on `pg_restore`, Strategy 2 `docker exec -i <postgres_container> pg_restore ...` (stopping `app` first during `--clean`), accurate model list (`Member`, `Invite`, `Session`, `Quiz`, `QuizRating`, `Team`, `Rsvp`, `TeamSetting`, `Feedback`, `CalendarEventMapping`), `docker compose run --rm migrate ./node_modules/.bin/prisma migrate status` + `psql` row counts, and conditional `0_init` baseline note for pre-`v2.8.0` dumps only.
  - Phase 3 (`B1`, `I1`, `M1`): fix `export-blobs.ts` pagination (`res.hasMore ? res.cursor : undefined`), `if (!fileRes.ok) throw ...`, load `@vercel/blob` via `createRequire(path.join(process.cwd(), "package.json"))` when placed outside `scripts/` (e.g., `/tmp/export-blobs.ts`) so ESM resolves cleanly from the repo's `node_modules` without triggering `knip` on `scripts/**/*.ts`, clarify copying _contents_ (`public/uploads/.`) + `chown -R 1001:1001` on the volume `_data` directory before starting `app`, and replace `"flyerUrl"`/`"screenshotUrl"` with **`"flyerImageUrl"`** and **`"screenshot"`**.
  - Phase 4 (`M2`, `B2`): replace dummy `ENABLE_*="true"` placeholders with copying active production flags/keys (`GEMINI_API_KEY` or `OPENAI_API_KEY`), document external `DATABASE_URL="..." npx prisma migrate deploy` (or `migrator` target) for Method A Native UI, and document Pattern A `migrate` init service + `UPLOADS_SOURCE` option for Method B Compose.
  - Phase 5 (`M3`): test Dokploy _before_ production DNS switch (staging domain / `/etc/hosts` / `Host:` header), note parallel staging vs write-freeze cutover, and delete `.env.production` + `*.dump` locally.

- [x] **Step 2: Sync `docs/deployment/overview.md`, review checklist, and `docs/roadmap.md`**

  - Update `docs/deployment/overview.md` (`lines 62-128`, Sections 3.1–3.3): document the `migrator` stage alongside `deps`/`builder`/`runner`, update Section 3.2 Compose snippet to include `migrate` init service, `app` `depends_on` health/completion gates, internal `expose: ["3000"]`, and `uploads_data`, and note running `migrator` before `app` in Section 3.3 manual `docker run`.
  - Check off the resolved checklist items in `docs/superpowers/reviews/2026-11-29-vercel-to-dokploy-migration-review.md` (`lines 151-158`).
  - Update `docs/roadmap.md` `#E.2` status to link `docs/superpowers/specs/2026-11-30-dokploy-migration-design.md` and `docs/superpowers/plans/2026-11-30-dokploy-migration.md`.

- [x] **Step 3: Run full quality gates and Vercel Preview build check**

  Run (with local Postgres `be_quiz` running):
  - `npm run check:all`
  - `VERCEL_ENV=preview DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npm run build`
    Expected: `typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`, and Vercel Preview `npm run build` all exit `0`.

---

### Task 4: Consent Gate (Commit & Push to `main`) & Export Vercel Production Snapshot

**Files / Artifacts:**

- Temporary local workspace outside repo: `/tmp/opencode/.env.vercel-prod`, `/tmp/opencode/be_quiz_prod.dump`, `/tmp/opencode/export-blobs.ts`, `/tmp/opencode/uploads/`

**Interfaces:**

- Consumes verified repo changes from Tasks 1–3.
- Produces pushed `Controlix/be-quiz` `main` (required by Dokploy GitHub Compose) and local production snapshot artifacts in `/tmp/opencode/` consumed by Task 5.

- [x] **Step 1: Request explicit user consent to commit and push changes to `origin/main`**

  Present `git status` and `git diff --stat` to the user and ask for explicit consent before committing and pushing to `origin/main` (required so Dokploy pulls the fixed `Dockerfile`, `docker-compose.prod.yml`, and `src/app/layout.tsx` from GitHub).

- [x] **Step 2: Obtain Sensitive Vercel Production credentials into `/tmp/opencode/.env.vercel-prod`**

  - Ask user to provide Vercel Production `DATABASE_URL` (direct non-pooled URL), `BLOB_READ_WRITE_TOKEN`, and any enabled feature flags (`ENABLE_*`) / API keys from the Vercel Dashboard (without assuming `vercel` CLI auth).
  - Write them into `/tmp/opencode/.env.vercel-prod` (`chmod 600`).

- [x] **Step 3: Dump Vercel Production PostgreSQL database via Docker (`postgres:<major>-alpine`)**

  - Source `/tmp/opencode/.env.vercel-prod` (`set -a; source /tmp/opencode/.env.vercel-prod; set +a`).
  - Detect Vercel PostgreSQL server major version via Docker (no host `psql` needed):
    `PG_MAJOR=$(docker run --rm -e DATABASE_URL="$DATABASE_URL" postgres:17-alpine sh -c 'psql "$DATABASE_URL" -Atc "SHOW server_version_num;"' | awk '{print int($1/10000)}')`
  - Run `pg_dump` inside the matching `postgres:${PG_MAJOR}-alpine` container streaming to `/tmp/opencode/be_quiz_prod.dump` (no host `pg_dump` needed):
    `docker run --rm -v /tmp/opencode:/dump -e DATABASE_URL="$DATABASE_URL" "postgres:${PG_MAJOR}-alpine" pg_dump --format=custom --clean --if-exists --no-owner --no-privileges --dbname="$DATABASE_URL" -f /dump/be_quiz_prod.dump`
    Expected: Non-empty `/tmp/opencode/be_quiz_prod.dump` created with exit `0`; Vercel DB unmodified.

- [x] **Step 4: Export Vercel Blob assets into `/tmp/opencode/uploads/`**

  - Write `/tmp/opencode/export-blobs.ts` using `createRequire(path.join(process.cwd(), "package.json"))("@vercel/blob")` (resolving from the repo's `node_modules` despite `/tmp/opencode/` location and root `"type": "module"`), paginating with `res.hasMore ? res.cursor : undefined`, checking `if (!fileRes.ok) throw ...`, and writing to `/tmp/opencode/${blob.pathname}`.
  - Run from repo root with env sourced: `set -a; source /tmp/opencode/.env.vercel-prod; set +a; npx tsx /tmp/opencode/export-blobs.ts`.
    Expected: All blobs downloaded into `/tmp/opencode/uploads/...` (and `/tmp/opencode/uploads/feedback/...`) with exit `0`.

---

### Task 5: Deploy Compose Stack on Dokploy, Restore Snapshot via SSH, Verify Both Hosts & Release Closeout

**Files / Resources:**

- Dokploy project `be-quiz` + Compose service (`docker-compose.prod.yml`, domain `be-quiz.marcbogaerts.be`)
- Release docs (via `documenting-feature-release`): `docs/roadmap.md`, `CHANGELOG.md`, `docs/superpowers/feedback/archive-...`

**Interfaces:**

- Consumes pushed `origin/main` and `/tmp/opencode/` snapshot artifacts from Task 4.

- [x] **Step 1: Provision Dokploy Project, Compose Service, Env Vars & Domain**

  - Via Dokploy MCP (`tools.dokploy`):
    1. `project-create` (`name: "be-quiz"`).
    2. `compose-create` (`name: "be-quiz"`, `environmentId` from project, `composeType: "docker-compose"`).
    3. `compose-update` (`sourceType: "github"`, `githubId: "ub7oChtZ2S-SbvPkKDd4p"`, `owner: "Controlix"`, `repository: "be-quiz"`, `branch: "main"`, `composePath: "docker-compose.prod.yml"`).
    4. Generate URL-safe `POSTGRES_PASSWORD` (`[A-Za-z0-9_-]`); call `compose-saveEnvironment` with `createEnvFile: true` and newline-delimited `env` string containing `POSTGRES_USER=quiz`, `POSTGRES_DB=be_quiz`, `POSTGRES_PASSWORD`, `APP_URL=https://be-quiz.marcbogaerts.be`, and active capability flags/keys mirrored from Vercel (`BLOB_READ_WRITE_TOKEN` omitted).
    5. `domain-create` (`host: "be-quiz.marcbogaerts.be"`, `serviceName: "app"`, `port: 3000`, `domainType: "compose"`, `https: true`, `certificateType: "letsencrypt"`).
    6. Inspect `compose-getConvertedCompose` to confirm `app` attaches to `dokploy-network` and `postgres` remains on internal `be_quiz_net` only.

- [x] **Step 2: Trigger initial Dokploy Compose build & deploy**

  - Call `compose-deploy` (`composeId`) and monitor deployment logs via `deployment-allByType` / `docker-getContainers` until `postgres` is healthy, `migrate` exits `0`, and `app` is running healthy.
    Expected: Initial Dokploy deployment succeeds (`composeStatus: "done"`).

- [x] **Step 3: Restore cloned database, rewrite Blob URLs & copy `uploads/` via SSH on `189.105.39.18`**

  - Provide exact, copy-pasteable `scp` and `ssh` commands for the user to run against `189.105.39.18` (transferring `/tmp/opencode/be_quiz_prod.dump` and `/tmp/opencode/uploads` to `/tmp/be-quiz-import/` on `189.105.39.18`).
  - On `189.105.39.18` (identifying the Compose project name, `app` container, `postgres` container, and `uploads_data` volume):
    1. **Stop `app` container** (`docker stop <app_container>`) so no active Prisma connections interfere with `--clean`.
    2. Restore dump (filtering out managed `prisma_postgres` extension entries from Vercel Prisma Postgres): `docker cp /tmp/be-quiz-import/be_quiz_prod.dump <postgres_container>:/tmp/restore.dump && docker exec <postgres_container> sh -c 'pg_restore -l /tmp/restore.dump | grep -v "prisma_postgres" > /tmp/restore.list && pg_restore -U quiz -d be_quiz --clean --if-exists --no-owner --no-privileges -L /tmp/restore.list /tmp/restore.dump && rm -f /tmp/restore.dump /tmp/restore.list'`.
    3. Verify migration state inside Compose network: check `docker exec -i <postgres_container> psql -U quiz -d be_quiz -c 'SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations";'` and run `docker compose -p <compose_project> run --rm migrate ./node_modules/.bin/prisma migrate status` (if restoring a pre-`v2.8.0` dump without `_prisma_migrations`, note `pg_restore --clean` won't drop `_prisma_migrations` created in Step 2; verify rows match `0_init` or run `... resolve --applied 0_init`).
    4. Execute Phase 3 SQL `UPDATE` on `"Quiz"."flyerImageUrl"` and `"Feedback"."screenshot"`, then query remaining `public.blob.vercel-storage.com` counts (`SELECT count(*) ...` == `0`) and table row counts (`"Quiz"`, `"Member"`, `"Feedback"`).
    5. While `app` is still stopped, resolve the mounted `uploads_data` host directory (`docker inspect <app_container> --format '{{range .Mounts}}{{if eq .Destination "/app/public/uploads"}}{{.Source}}{{end}}{{end}}'`), copy `/tmp/be-quiz-import/uploads/.` into that directory (preserving `feedback/`, never nesting `uploads/uploads/`), and run `chown -R 1001:1001 <uploads_source_dir>`.
    6. Start `app` container (`docker start <app_container>`) and verify logs show clean boot (`node server.js`).

- [x] **Step 4: Clean up temporary artifacts & verify Dokploy + Vercel live**

  - Delete `/tmp/opencode/` locally and `/tmp/be-quiz-import/` on `189.105.39.18`.
  - Verify `https://be-quiz.marcbogaerts.be/auth/login` returns HTTP `200` with valid Let's Encrypt certificate.
  - Verify existing user login/session, quiz list, and at least one migrated flyer `/uploads/...` URL returns HTTP `200` on `https://be-quiz.marcbogaerts.be`.
  - Verify the live Vercel deployment still returns HTTP `200` cleanly.

- [x] **Step 5: Run `documenting-feature-release` closeout & final fresh-context review**

  - Invoke `documenting-feature-release` to synchronize `docs/roadmap.md` (marking container readiness & parallel Dokploy deployment shipped while tracking optional future Vercel decommission if kept open, or archiving `#E.2` per user preference), `CHANGELOG.md`, and archive files cleanly.
  - Request explicit second user consent (`AGENTS.md`) before committing/tagging/pushing any release closeout documentation updates.
  - Dispatch a fresh-context `general` subagent to verify the final repository state and live deployment checklist before concluding.
