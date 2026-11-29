# Automated Prisma Migrate Rollout (`#E.2`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking — mark each `- [x]` immediately upon completion before moving to the next step.

**Goal:** Transition **be-quiz** from ad-hoc `prisma db push` to versioned, Flyway-style SQL migrations (`prisma/migrations/`) with `prisma migrate deploy` in CI and non-preview builds, without breaking existing non-empty databases or `#E.3` Docker scope.

**Architecture:** Derive a `0_init` SQL baseline directly from `prisma/schema.prisma` (`prisma migrate diff`), protect SQL checksums in `.prettierignore`, wire `prisma migrate deploy` into `.github/workflows/ci.yml` and `package.json` `"build"` (guarded against `VERCEL_ENV === "preview"` because Vercel Preview and Production currently share `DATABASE_URL`), and synchronize all deployment docs and ADRs. Existing non-empty databases (local dev and Vercel Production) are baselined once via `prisma migrate resolve --applied 0_init` before merging `#E.2` to `main`.

**Tech Stack:** Prisma CLI `6.19.3`, PostgreSQL 16 (`postgres:16-alpine`), Next.js `16.4.6`, Node.js `22`, GitHub Actions, Prettier, Knip, Vitest.

**Spec:** [docs/superpowers/specs/2026-11-29-automated-prisma-migrate-design.md](../specs/2026-11-29-automated-prisma-migrate-design.md)

## Global Constraints

- **Pinned Prisma Version:** Keep `prisma` and `@prisma/client` pinned to `^6.19.3`; do NOT migrate `prisma/schema.prisma` to Prisma 7 (`datasource db { url = env("DATABASE_URL") }` remains unchanged).
- **No Schema or Runtime Code Changes:** Do NOT modify models/enums in `prisma/schema.prisma` or application runtime code under `src/`.
- **Strict `#E.2` vs. `#E.3` Boundary:** Do NOT modify `Dockerfile`, `docker-compose.prod.yml`, or `docs/deployment/migration-vercel-to-dokploy.md`.
- **Preview Safety Guard:** `package.json` `"build"` must skip `prisma migrate deploy` when `VERCEL_ENV === "preview"` (so PR Preview builds do not mutate or fail on the shared Production DB), while running `prisma migrate deploy && next build` in Production and local builds.
- **No Synthetic Regex Tests:** Do NOT write source-scraping `fs.readFileSync`/regex tests for `package.json`, `.yml`, or `.sql`; verify via real PostgreSQL CLI checks and `npm run check:all`.
- **No Auto-Commits:** Never run `git commit` without explicit human partner consent (`AGENTS.md`).
- **Pre-Merge Production Gate:** Before merging `#E.2` to `main`, the live Vercel Production database MUST be baselined once via `npx prisma migrate resolve --applied 0_init` (otherwise Vercel's first build after merge fails with `P3005`).

## Review Focus

1. **Migration SQL Completeness & Drift Parity (`prisma/migrations/0_init/migration.sql`):** Verify the generated baseline SQL captures all 4 enums, 10 tables, indexes, unique constraints, and `ON DELETE` rules in `prisma/schema.prisma` with zero diff against a cleanly migrated `?schema=test` PostgreSQL schema.
2. **Idempotency & Status Exit Codes:** Verify repeated `npx prisma migrate deploy` runs succeed cleanly (`No pending migrations to apply`) and `npx prisma migrate status` exits `0`.
3. **Pre-Existing `db push` Database Transition (`P3005` & Baseline Safety):** Rehearse the `P3005` failure and `prisma migrate resolve --applied 0_init` recovery against a disposable PostgreSQL schema provisioned via `db push` before touching production.
4. **CI & Build Script Behavior (`VERCEL_ENV=preview` vs. non-preview):** Verify `npm run build` runs `prisma migrate deploy && next build` when `VERCEL_ENV` is unset, skips `prisma migrate deploy` cleanly when `VERCEL_ENV=preview`, and passes `npm run check:all` against a cleanly migrated `?schema=test` database.
5. **Scope Boundary & Documentation Consistency:** Confirm `Dockerfile` and `docker-compose.prod.yml` remain untouched (`git diff --stat`), and confirm all live `prisma db push` references in `README.md`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, and ADRs are updated consistently.

---

### Task 1: Generate `0_init` Baseline Migration & Protect SQL Checksums

**Files:**

- Create: `prisma/migrations/migration_lock.toml`
- Create: `prisma/migrations/0_init/migration.sql`
- Modify: `.prettierignore:1-5`

**Interfaces:**

- Produces: `prisma/migrations/0_init/migration.sql` and `prisma/migrations/migration_lock.toml` consumed by Task 2 (`package.json`, `.github/workflows/ci.yml`) and Task 3 docs.

- [x] **Step 1: Verify local PostgreSQL (`docker-compose.yml`) is running**

  Run: `docker compose ps` (or `docker compose up -d` if stopped)
  Expected: `be_quiz_postgres` (`postgres:16-alpine`) is running and healthy on port `5432`.

- [x] **Step 2: Create `prisma/migrations/migration_lock.toml`**

  Create `prisma/migrations/migration_lock.toml` with Prisma's PostgreSQL provider lock content:

  ```toml
  # Please do not edit this file manually
  # It should be added in your version-control system (i.e. Git)
  provider = "postgresql"
  ```

- [x] **Step 3: Generate `prisma/migrations/0_init/migration.sql` from `prisma/schema.prisma`**

  Run:

  ```bash
  mkdir -p prisma/migrations/0_init
  npx prisma migrate diff \
    --from-empty \
    --to-schema-datamodel prisma/schema.prisma \
    --script > prisma/migrations/0_init/migration.sql
  ```

  Verify `prisma/migrations/0_init/migration.sql` starts with pure SQL (`-- CreateEnum` / `CREATE SCHEMA` / `CREATE TYPE`, with no Prisma CLI update banner mixed into `stdout`) and contains all 4 enums (`Role`, `QuizStatus`, `RsvpStatus`, `FeedbackCategory`) and all 10 tables (`Member`, `Invite`, `Session`, `Quiz`, `QuizRating`, `Team`, `Rsvp`, `TeamSetting`, `Feedback`, `CalendarEventMapping`).

- [x] **Step 4: Add `prisma/migrations/` to `.prettierignore`**

  Append `prisma/migrations/` to `.prettierignore` so formatting tools can never modify migration SQL checksums tracked by `_prisma_migrations`.

- [x] **Step 5: Verify clean schema provisioning, drift parity, and idempotency on `?schema=test`**

  Run all commands with `DATABASE_URL` explicitly targeting `?schema=test` (note: local dev `?schema=public` data is untouched):

  ```bash
  export DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test"
  npx prisma db execute --stdin --url="$DATABASE_URL" <<'SQL'
  DROP SCHEMA IF EXISTS test CASCADE;
  CREATE SCHEMA test;
  SQL
  npx prisma migrate deploy
  npx prisma migrate status
  npx prisma migrate diff \
    --from-schema-datasource prisma/schema.prisma \
    --to-schema-datamodel prisma/schema.prisma \
    --exit-code
  npx prisma migrate deploy
  unset DATABASE_URL
  ```

  Expected:
  - First `migrate deploy`: applies `0_init` and exits `0`.
  - `migrate status`: prints `Database schema is up to date!` and exits `0`.
  - `migrate diff --exit-code`: prints `No difference detected.` and exits `0` (**Review Focus #1**).
  - Second `migrate deploy`: prints `No pending migrations to apply.` and exits `0` (**Review Focus #2**).

- [x] **Step 6: Rehearse the `P3005` -> `0_init` baseline transition on a disposable schema (`test_baseline`)**

  Simulate an existing `db push` database without `_prisma_migrations` and verify baseline recovery:

  ```bash
  export DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test_baseline"
  npx prisma db execute --stdin --url="$DATABASE_URL" <<'SQL'
  DROP SCHEMA IF EXISTS test_baseline CASCADE;
  CREATE SCHEMA test_baseline;
  SQL
  npx prisma db push --skip-generate
  ! npx prisma migrate deploy
  npx prisma migrate resolve --applied 0_init
  npx prisma migrate status
  npx prisma migrate deploy
  npx prisma db execute --stdin --url="$DATABASE_URL" <<'SQL'
  DROP SCHEMA IF EXISTS test_baseline CASCADE;
  SQL
  unset DATABASE_URL
  ```

  Expected:
  - `prisma migrate deploy` prior to `resolve` fails with `P3005` (inverted `!` exits `0`).
  - `prisma migrate resolve --applied 0_init` succeeds, `migrate status` reports `Database schema is up to date!`, subsequent `migrate deploy` reports `No pending migrations to apply.`, and disposable `test_baseline` schema is dropped (**Review Focus #3**).

---

### Task 2: Update `package.json` Build/Migration Scripts & GitHub Actions CI

**Files:**

- Modify: `package.json:8-29`
- Modify: `.github/workflows/ci.yml:45-52`

**Interfaces:**

- Consumes: `prisma/migrations/0_init/migration.sql` and `prisma/migrations/migration_lock.toml` from Task 1.
- Produces: `npm run build` (preview-guarded `prisma migrate deploy && next build`), `db:migrate*` scripts, and CI migration step in `.github/workflows/ci.yml`.

- [x] **Step 1: Update `package.json` scripts**

  In `package.json`:
  - Update `"build"`:
    ```json
    "build": "node -e \"if (process.env.VERCEL_ENV !== 'preview') { require('node:child_process').execSync('npx prisma migrate deploy', { stdio: 'inherit' }); }\" && next build"
    ```
  - Add helper scripts alongside existing scripts (leaving `check:all`, `knip`, and `knip:prod` intact so `tests/unit/knipConfig.test.ts` continues passing):
    ```json
    "db:migrate": "prisma migrate dev",
    "db:migrate:deploy": "prisma migrate deploy",
    "db:migrate:status": "prisma migrate status",
    "db:migrate:resolve-init": "prisma migrate resolve --applied 0_init"
    ```

- [x] **Step 2: Update `.github/workflows/ci.yml` to run `npx prisma migrate deploy`**

  Replace lines 45–46 in `.github/workflows/ci.yml`:

  ```yaml
  - name: Apply Prisma migrations to test database
    run: npx prisma migrate deploy
  ```

  (Keeping `env.DATABASE_URL: "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test"`, `npx prisma db seed`, and `npm run check:all` unchanged.)

- [x] **Step 3: Verify CI-equivalent test DB provisioning & full quality suite (`npm run check:all`)**

  Run:

  ```bash
  export DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test"
  npx prisma migrate reset --force --skip-seed
  npx prisma migrate deploy
  npx prisma db seed
  unset DATABASE_URL
  npm run check:all
  ```

  Expected: `typecheck`, `test` (including `tests/unit/knipConfig.test.ts` and DB integration tests), `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` all exit `0` (**Review Focus #4**).

- [x] **Step 4: Verify non-preview and preview `npm run build` paths + `#E.3` boundary**

  Run:

  ```bash
  DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npm run build
  VERCEL_ENV=preview DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test_preview_check" npm run build
  git diff --stat
  ```

  _(Ruling: `src/app/layout.tsx` queries `TeamSetting` during Next.js static prerendering, so `VERCEL_ENV=preview` must still receive a reachable DB; verified against a disposable `db push`-seeded `test_preview_check` schema without `_prisma_migrations`, confirming `prisma migrate deploy` was skipped and `P3005` did not trigger.)_

  Expected:
  - First `npm run build`: runs `npx prisma migrate deploy` (`No pending migrations to apply.`) and completes `next build` cleanly.
  - Second `VERCEL_ENV=preview npm run build`: skips `prisma migrate deploy` (does not fail on unreachable `DATABASE_URL`) and completes `next build` cleanly (**Review Focus #4**).
  - `git diff --stat` confirms `Dockerfile` and `docker-compose.prod.yml` have zero changes (**Review Focus #5**).

---

### Task 3: Update Documentation, Author ADR 0009, & Document Pre-Merge Production Runbook

**Files:**

- Create: `docs/adr/0009-versioned-prisma-migrate-workflow.md`
- Modify: `docs/adr/0005-ci-postgresql-service-container.md:67-75`
- Modify: `docs/adr/0006-multi-team-deployment-strategy.md:28-32,68-81`
- Modify: `README.md:101-109`
- Modify: `DEPLOYMENT.md:71-86,153-163`
- Modify: `docs/deployment/overview.md:49-55,131-145,199-200`
- Modify: `docs/roadmap.md` (`#E.2` status link)

**Interfaces:**

- Consumes: Task 1 baseline commands (`prisma/migrations/0_init`) and Task 2 scripts (`npm run db:migrate`, `npm run build`).

- [x] **Step 1: Author `docs/adr/0009-versioned-prisma-migrate-workflow.md` using `docs/adr/template.md`**

  Follow Pragmatic MADR format (`Date: 2026-11-29`, `Status: Accepted`, `Deciders: Marc, Core Engineering Team`) with all template sections:
  - **Context & Problem Statement:** `prisma db push` lacks migration history (`_prisma_migrations`), cannot handle non-trivial data/column migrations safely, and blocks `#E.3` container startup automation.
  - **Decision Drivers:** Deterministic Flyway-style SQL migration history, hosting parity (local dev, CI, Vercel Production, and future Dokploy), and safety for Vercel Preview builds sharing Production's `DATABASE_URL`.
  - **Considered Options:** (1) Standard `prisma migrate deploy` + one-time `0_init` baseline with `VERCEL_ENV=preview` guard (Selected), (2) Idempotent auto-baseline wrapper script, (3) Decouple `npm run build` from migrations completely.
  - **Decision Outcome:** State selection of Option 1 and connect it directly to the Decision Drivers.
  - **Consequences:** Establish positive outcomes, trade-offs (`P3005` one-time baseline requirement, Preview skip when DB is shared), and invariants (`prisma/schema.prisma` changes authored via `prisma migrate dev`, never `db push`, and legacy DBs baselined once via `prisma migrate resolve --applied 0_init`).
  - **Validation & Confirmation:** Record CI `prisma migrate deploy`, local `migrate diff --exit-code`, `P3005` baseline rehearsal, and `npm run check:all` / `npm run build` verification.

- [x] **Step 2: Add amendment notes to `docs/adr/0005-ci-postgresql-service-container.md` and `docs/adr/0006-multi-team-deployment-strategy.md`**

  Append a concise `Amendment (2026-11-29 — ADR 0009)` note in each without rewriting historical context, pointing `npx prisma db push` references to `npx prisma migrate deploy` per ADR 0009.

- [x] **Step 3: Update `README.md`, `DEPLOYMENT.md`, and `docs/deployment/overview.md`**

  - `README.md` (`lines 101-109`): Replace `npx prisma db push` with `npx prisma migrate deploy` for initial setup, and document `npm run db:migrate -- --name <change>` (`prisma migrate dev`) for schema changes (plus `npx prisma migrate resolve --applied 0_init` for developers with an existing pre-migrate local DB who want to preserve local data).
  - `DEPLOYMENT.md` (`Step 5` and `Routine Operations`): Replace `npx prisma db push` with `npx prisma migrate deploy` (provisioning) and `npm run db:migrate -- --name <change>` (authoring), explicitly noting direct non-pooled PostgreSQL URL usage for migrations and that Vercel Production runs `prisma migrate deploy` automatically during `npm run build` while Vercel Preview skips it.
  - `docs/deployment/overview.md` (`Section 2.2`, `Section 4`, and `Section 6.3`): Replace `npx prisma db push` and the Section 4 temporary `db push` note (`lines 135-139`) with the versioned `prisma migrate` workflow (`migrate dev`, `migrate deploy`, and one-time `migrate resolve --applied 0_init` for legacy DBs).

- [x] **Step 4: Verify no stale `db push` commands remain & run `npm run check:all`**

  Run:

  ```bash
  ! grep -rn "db push" README.md DEPLOYMENT.md docs/deployment/overview.md package.json .github/workflows/ci.yml
  npm run format:write && npm run check:all
  ```

  Expected: Zero `db push` matches in the updated live docs/configs (inverted `! grep` exits `0`, **Review Focus #5**), and Prettier formatting plus all quality/security/Knip/test gates exit `0` (**Review Focus #4 & #5**).

- [x] **Step 5: Baseline local `?schema=public` dev DB (if populated) & execute Pre-Merge Vercel Production Baseline Gate**

  **Local dev (`?schema=public`):**

  ```bash
  npx prisma migrate deploy
  ```

  - If `?schema=public` is empty or already baselined, `migrate deploy` succeeds directly.
  - Only if it fails with `P3005` (existing local tables from prior `db push`), run:
    ```bash
    npx prisma migrate resolve --applied 0_init
    npx prisma migrate status
    ```

  **Live Vercel Production DB (MUST run BEFORE merging `#E.2` to `main`):**

  1. Pull production credentials to a temporary file outside the repo (never commit):
     ```bash
     npx vercel env pull /tmp/opencode/prod.env --environment=production --yes
     ```
     _(If Vercel marks `DATABASE_URL` as Sensitive and `vercel env pull` masks it, retrieve the direct `postgres://...` production `DATABASE_URL` from Vercel Project Settings → Environment Variables or Prisma Postgres Console for this one-time terminal step.)_
  2. Export production `DATABASE_URL` in the current shell (`set -a && source /tmp/opencode/prod.env && set +a` if unmasked, or `export DATABASE_URL="postgres://..."` if copied manually) and verify state + zero schema drift:
     ```bash
     npx prisma migrate status
     npx prisma migrate diff \
       --from-schema-datasource prisma/schema.prisma \
       --to-schema-datamodel prisma/schema.prisma \
       --exit-code
     ```
  3. Record `0_init` as applied without running DDL:
     ```bash
     npx prisma migrate resolve --applied 0_init
     npx prisma migrate status
     ```
     Expected: `1 migration found in prisma/migrations`, `Database schema is up to date!`.
  4. Remove `/tmp/opencode/prod.env` immediately (`rm -f /tmp/opencode/prod.env`) and unset `DATABASE_URL`.

- [x] **Step 6: Update `docs/roadmap.md` & complete Release Closeout (`documenting-feature-release` skill)**

  - Link this plan in `docs/roadmap.md` while in progress, then invoke `documenting-feature-release` before claiming `#E.2` complete (archiving `#E.2` out of `docs/roadmap.md`, updating `CHANGELOG.md`, verifying `git diff --stat` keeps `Dockerfile` / `docker-compose.prod.yml` untouched, and requesting explicit user consent before any `git commit` or release tag).

---

## Final Review & Release Verification

- **Fresh-Context Whole-Branch Review (`feat/e2-prisma-migrate`):** Clean (`0` Critical, `0` Important, `1` Minor cosmetic note on Step 4 `Expected:` parenthetical).
- **Production Rollout (`main`, `v2.8.0`):** Baselined live Vercel Production (`db.prisma.io:5432`, `0_init`) and verified green redeploy (`https://be-quiz-2sz1bbz89-marc-c2a0.vercel.app`, `No pending migrations to apply.`, `status ● Ready`).
