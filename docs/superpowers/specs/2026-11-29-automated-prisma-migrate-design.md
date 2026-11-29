# Design Specification: Automated Prisma Migrate Rollout (`#E.2`)

**Date:** 2026-11-29  
**Status:** Approved  
**Roadmap Item:** `#E.2` (`docs/roadmap.md`)  
**Related Review:** [Vercel-to-Dokploy Migration Review](../reviews/2026-11-29-vercel-to-dokploy-migration-review.md)

---

## 1. Intent & Purpose

Transition **be-quiz** from ad-hoc `prisma db push` schema syncing to versioned, Flyway-style SQL migrations (`prisma migrate`) stored in Git (`prisma/migrations/`) and tracked via PostgreSQL's `_prisma_migrations` history table.

This change is **platform-independent**: it establishes one deterministic database migration workflow across local development, GitHub Actions CI, Vercel serverless builds, and future self-hosted Docker/Dokploy deployments (`#E.3`).

### Why Now

1. `prisma db push` performs state-diffing with no migration history, cannot represent intentional multi-step data/column migrations, and refuses or risks data loss on breaking schema changes.
2. `#E.3` (Dokploy / Docker migration) depends on checked-in `prisma/migrations/` and `prisma migrate deploy` so containers run idempotent, advisory-locked schema upgrades instead of `npx prisma db push`.
3. `package.json` currently runs `"build": "prisma db push && next build"`; moving to `"prisma migrate deploy && next build"` ensures Vercel builds continue applying pending migrations automatically once the existing database is baselined.

---

## 2. Goals, Non-Goals, & Anti-Goals

### Goals

- Initialize a complete SQL baseline migration at `prisma/migrations/0_init/migration.sql` (plus `prisma/migrations/migration_lock.toml`) that matches `prisma/schema.prisma` with zero schema drift.
- Update `package.json` `"build"` to `"prisma migrate deploy && next build"` so Vercel builds automatically apply pending migrations on deploy, and add explicit npm helper scripts for developer/operator migration tasks.
- Update `.github/workflows/ci.yml` to provision the ephemeral PostgreSQL test database using `npx prisma migrate deploy` instead of `npx prisma db push`.
- Define a zero-downtime, P3005-safe production baseline procedure (`npx prisma migrate resolve --applied 0_init`) to execute before merging `#E.2` to `main`.
- Update developer and deployment documentation (`README.md`, `DEPLOYMENT.md`, `docs/deployment/overview.md`) and record the architectural decision in a new ADR (`docs/adr/0009-versioned-prisma-migrate-workflow.md`).

### Non-Goals

- Modifying `Dockerfile`, `docker-compose.prod.yml`, or `docs/deployment/migration-vercel-to-dokploy.md` (explicitly scoped to **`#E.3`**).
- Modifying any Prisma models, enums, or application runtime code in `src/` or `prisma/schema.prisma`.
- Upgrading Prisma from `6.19.3` to Prisma 7 (tracked separately under `#E.1`).

### Anti-Goals

- Do not introduce custom bootstrap/auto-baseline wrapper scripts around `prisma migrate deploy` that silently swallow `P3005` on un-baselined non-empty databases.
- Do not mix `prisma db push` and `prisma migrate` against the same long-lived database after cutover (causes schema drift outside `_prisma_migrations`).
- Do not write brittle source-text regex tests that inspect `package.json`, `.yml`, or `.sql` strings; verify migrations behaviorally against PostgreSQL and existing project static gates (`npm run check:all`).

---

## 3. Constraints & Invariants

1. **Pinned Prisma Version (`6.19.3`):** `prisma` and `@prisma/client` are both `^6.19.3` in `package.json`. Migration commands and generated `migration_lock.toml` must target Prisma 6 (`datasource db { url = env("DATABASE_URL") }` remains in `prisma/schema.prisma`).
2. **Existing Non-Empty Database (`P3005`) Invariant:** Existing databases (production on Vercel, plus existing local developer schemas) were provisioned with `prisma db push` and therefore have tables without `_prisma_migrations`. Running `prisma migrate deploy` on them before recording `0_init` fails with `P3005` (_The database schema is not empty_). **The production database MUST be baselined via `prisma migrate resolve --applied 0_init` before `#E.2` is merged to `main`.**
3. **Direct PostgreSQL URL & Vercel Integration (`prisma-postgres-be-quiz`):**
   - Prisma `migrate` commands (`migrate deploy`, `migrate resolve`, `migrate dev`) require a connection supporting advisory locks. The project's Vercel integration (`prisma-postgres-be-quiz`) provides `DATABASE_URL` (alongside `DATABASE_POSTGRES_URL`) as a direct PostgreSQL URL (`prisma/schema.prisma` requires no `directUrl` addition).
   - _(Builder verification note: during the pre-merge baseline step, `npx prisma migrate status` against production confirms advisory-lock / connection compatibility empirically before merging.)_
4. **Vercel Preview vs. Production Safety (`VERCEL_ENV`):**
   - On Vercel, `DATABASE_URL` is configured across both `Preview` and `Production` pointing to the **same database**.
   - Therefore, `package.json` `"build"` must **skip** `prisma migrate deploy` when `VERCEL_ENV === "preview"` so unmerged PR Preview builds never mutate the live Production database (or fail before Production is baselined), while Production Vercel builds (`VERCEL_ENV === "production"`) and local builds run `prisma migrate deploy && next build`.
5. **PostgreSQL Multi-Schema Support (`public` & `test`):**
   - Local dev and production use `?schema=public` (default).
   - Vitest (`vitest.config.ts`) and GitHub Actions CI (`.github/workflows/ci.yml`) target `?schema=test`.
   - `prisma migrate deploy` respects the `?schema=...` query parameter in `DATABASE_URL` and isolates `_prisma_migrations` inside that target schema.
6. **Docker Build Compatibility (`#E.3` Boundary):** `Dockerfile` already invokes `npx next build` directly (with a dummy `DATABASE_URL`) rather than `npm run build`. Updating `package.json` `"build"` preserves Vercel's auto-migrate-on-build behavior without breaking `docker build`.
7. **Tooling & Static Gate Compatibility:**
   - `knip.json` limits Prisma project scanning to `prisma/**/*.{ts,prisma}`, so `.sql` and `.toml` files in `prisma/migrations/` do not trigger false-positive unused-file warnings.
   - `.prettierignore` excludes `prisma/migrations/` so formatting tools can never alter migration SQL checksums stored in `_prisma_migrations`.

---

## 4. Approaches Considered

### Approach 1: Standard `prisma migrate deploy` + One-Time Pre-Merge Baseline _(Selected)_

- Generate `prisma/migrations/0_init/migration.sql` from `prisma/schema.prisma`.
- Set `package.json` `"build"` to `"prisma migrate deploy && next build"` and update CI to run `npx prisma migrate deploy`.
- Baseline the live Vercel database once (`npx prisma migrate resolve --applied 0_init`) before merging `#E.2` to `main`.
- **Why selected:** Zero custom wrapper code, 100% standard Prisma CLI behavior, fails loudly (`P3005`) if pointed at an unexpected non-empty database, and aligns directly with the `#E.3` container migration architecture.

### Approach 2: Idempotent Auto-Baseline Wrapper Script _(Rejected)_

- Wrap `prisma migrate deploy` in a custom script that inspects `information_schema` and auto-runs `prisma migrate resolve --applied 0_init` whenever core tables exist without `_prisma_migrations`.
- **Why rejected:** Adds permanent bootstrap code for a one-time migration event and suppresses `P3005` safety checks if an environment is accidentally misconfigured.

### Approach 3: Decouple `npm run build` (`"next build"`) & Migrate Only via External CI _(Rejected)_

- Remove schema sync from `package.json` `"build"` and migrate Vercel's database solely from a GitHub Actions workflow.
- **Why rejected:** Breaks Vercel dashboard redeploys / preview deploys when schema changes occur and diverges from the project goal that both Vercel and Dokploy automatically ensure database + app stay in sync on deploy.

---

## 5. Specification Details

### 5.1 Baseline Migration Artifact (`prisma/migrations/`)

Create the initial migration directory using Prisma's schema diff tool against an empty database state:

```bash
mkdir -p prisma/migrations/0_init
npx prisma migrate diff \
  --from-empty \
  --to-schema-datamodel prisma/schema.prisma \
  --script > prisma/migrations/0_init/migration.sql
```

Create `prisma/migrations/migration_lock.toml` (matching Prisma's standard lockfile created by `prisma migrate dev`):

```toml
# Please do not edit this file manually
# It should be added in your version-control system (i.e. Git)
provider = "postgresql"
```

**Verification of `0_init/migration.sql`:**

- Must capture all 4 enums (`Role`, `QuizStatus`, `RsvpStatus`, `FeedbackCategory`), all 10 tables (`Member`, `Invite`, `Session`, `Quiz`, `QuizRating`, `Team`, `Rsvp`, `TeamSetting`, `Feedback`, `CalendarEventMapping`), all primary keys, unique constraints, indexes, and foreign-key `ON DELETE` rules (`Cascade`, `Restrict`, `SetNull`).
- Verify zero drift between `prisma/migrations/` and `prisma/schema.prisma` by applying `prisma/migrations/` to a clean PostgreSQL schema (`?schema=test`) and running `migrate diff` against that same `?schema=test` URL:
  ```bash
  DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" \
    npx prisma migrate diff \
    --from-schema-datasource prisma/schema.prisma \
    --to-schema-datamodel prisma/schema.prisma \
    --exit-code
  ```
  (Exit code `0` confirms the SQL produced by `prisma/migrations/` is structurally identical to `prisma/schema.prisma`.)

### 5.2 `package.json` Scripts

Update `package.json`:

- Change `"build"` so `prisma migrate deploy` runs automatically in local builds and Vercel Production builds, while safely skipping Vercel Preview PR builds (which share Production's `DATABASE_URL`):
  ```json
  "build": "node -e \"if (process.env.VERCEL_ENV !== 'preview') { require('node:child_process').execSync('npx prisma migrate deploy', { stdio: 'inherit' }); }\" && next build"
  ```
  _(Builder call: using an inline `node -e` check keeps `"build"` cross-platform, adds zero extra `scripts/*.ts` files for Knip to track, and preserves non-zero exit propagation when `prisma migrate deploy` fails.)_
- Add concise operational/developer scripts:
  ```json
  "db:migrate": "prisma migrate dev",
  "db:migrate:deploy": "prisma migrate deploy",
  "db:migrate:status": "prisma migrate status",
  "db:migrate:resolve-init": "prisma migrate resolve --applied 0_init"
  ```

### 5.3 GitHub Actions CI Workflow (`.github/workflows/ci.yml`)

Replace the schema-push step in `.github/workflows/ci.yml`:

```yaml
- name: Apply Prisma migrations to test database
  run: npx prisma migrate deploy

- name: Seed test database
  run: npx prisma db seed
```

Because CI starts a fresh `postgres:16-alpine` service container on every run (`DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test"`), `npx prisma migrate deploy` provisions the `test` schema from `prisma/migrations/0_init/migration.sql` (and all future migrations), continuously proving that a blank database initializes cleanly from checked-in SQL migrations before integration tests run.

### 5.4 `.prettierignore` Checksum Protection

Ensure `.prettierignore` excludes `prisma/migrations/` if any Prettier plugin/override could alter SQL files, or verify `npx prettier --check .` passes cleanly with `prisma/migrations/` checked in. _(Builder check: verify whether Prettier ignores `.sql` by default; adding `prisma/migrations/` to `.prettierignore` guarantees migration SQL checksums stored in `_prisma_migrations` can never be modified by formatting tools.)_

### 5.5 Production & Local Baseline Rollout Sequence

#### Pre-Merge Production Baseline (Live Vercel DB)

Because `package.json` `"build"` becomes `"prisma migrate deploy && next build"`, merging `#E.2` to `main` triggers Vercel to run `prisma migrate deploy` against the live production `DATABASE_URL`. To prevent `P3005`:

1. **Before merging `#E.2` to `main`:** Pull production `DATABASE_URL` (using a direct non-pooled PostgreSQL URL if the default `DATABASE_URL` is pooled):
   ```bash
   npx vercel env pull .env.production --environment=production
   set -a && source .env.production && set +a
   ```
2. Verify current migration state against production:
   ```bash
   npx prisma migrate status
   ```
   _(Expected prior to baseline: schema tables exist, `_prisma_migrations` does not yet exist.)_
3. Confirm zero drift between live production DB and `prisma/schema.prisma` before recording the baseline:
   ```bash
   npx prisma migrate diff \
     --from-schema-datasource prisma/schema.prisma \
     --to-schema-datamodel prisma/schema.prisma \
     --exit-code
   ```
   _(If any harmless drift exists on the live DB, resolve/reconcile it before baselining.)_
4. Record `0_init` as already applied without running its DDL:
   ```bash
   npx prisma migrate resolve --applied 0_init
   npx prisma migrate status
   ```
   _(Expected: `1 migration found in prisma/migrations`, `Database schema is up to date!`.)_
5. Delete temporary `.env.production` locally (`rm -f .env.production`).
6. **Merge `#E.2` to `main`:** Vercel's `npm run build` runs `prisma migrate deploy` (sees `0_init` applied -> `No pending migrations to apply`) followed by `next build`.

#### Local Developer Database Baseline

- **Development schema (`?schema=public`):** If your local database already has tables and quiz/member data from prior `prisma db push`, run `npx prisma migrate resolve --applied 0_init` once **to preserve existing local data** (do **not** run `prisma migrate reset` if you want to keep local data, because `prisma/seed.ts` purges all `Rsvp`, `Team`, `Quiz`, `Session`, `Invite`, and non-admin `Member` records).
- **Test schema (`?schema=test`):** Because `vitest.config.ts` targets `?schema=test`, reset or baseline it once locally using the test `DATABASE_URL` (`DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npx prisma migrate reset --force --skip-seed` followed by `npx prisma migrate deploy`).
- **Shadow Database (`prisma migrate dev`):** `docker-compose.yml` uses `POSTGRES_USER: quiz` (superuser in `postgres:16-alpine`), so Prisma automatically creates and drops its temporary shadow database locally without needing a `SHADOW_DATABASE_URL` variable.
- **Future Schema Changes:** Developers edit `prisma/schema.prisma`, run `npm run db:migrate -- --name <change_name>` (`prisma migrate dev`), and commit the generated `prisma/migrations/<timestamp>_<name>/migration.sql` alongside `prisma/schema.prisma`.

#### New / Secondary Team Deployments

Per ADR 0006, fresh databases provisioned for additional teams start empty. Running `npm run build` (Vercel) or `npx prisma migrate deploy` (any host) automatically creates `_prisma_migrations` and applies `0_init` plus all subsequent migrations with zero manual baseline steps.

### 5.6 Documentation & ADR Synchronization

Update the following documents as part of `#E.2`:

- `README.md`: Replace `npx prisma db push` in setup instructions with `npx prisma migrate deploy` (initial setup) and note `npm run db:migrate` (`prisma migrate dev`) for schema authoring.
- `DEPLOYMENT.md`: Update Step 5 and Routine Operations from `npx prisma db push` to `npx prisma migrate deploy` / `npx prisma migrate dev`, noting direct URL usage for migrations.
- `docs/deployment/overview.md`: Replace the Section 4 `prisma db push` note (lines 131–143) and Section 2.2 / Section 6.3 references with the `prisma migrate` workflow (`migrate dev` + `migrate deploy` + `migrate resolve --applied 0_init` for pre-existing DBs).
- `docs/adr/0005-ci-postgresql-service-container.md` & `docs/adr/0006-multi-team-deployment-strategy.md`: Add brief amendment notes referencing the new ADR for `prisma migrate` (preserving historical context without rewriting history).
- `docs/adr/0009-versioned-prisma-migrate-workflow.md`: New ADR using `docs/adr/template.md` capturing the move from `prisma db push` to versioned `prisma migrate`.
- `docs/roadmap.md`: Link this spec on `#E.2`, and upon completion archive `#E.2` via the `documenting-feature-release` workflow.

---

## 6. Review Focus & Testing Strategy

### Review Focus

1. **Migration SQL Completeness & Drift Parity:** `prisma/migrations/0_init/migration.sql` accurately reflects every model, enum, relation, constraint, and index in `prisma/schema.prisma` with zero diff against a freshly migrated PostgreSQL database.
2. **Idempotency & Status Verification:** Repeated `prisma migrate deploy` runs succeed cleanly with no pending migrations, and `prisma migrate status` exits `0`.
3. **CI & Test Suite Parity:** `.github/workflows/ci.yml` provisions a clean `?schema=test` schema via `npx prisma migrate deploy`, seeds via `npx prisma db seed`, and passes the entire `npm run check:all` suite.
4. **Production Safety Gate:** Pre-merge `0_init` baseline procedure (`prisma migrate status` + drift check + `prisma migrate resolve --applied 0_init`) is unambiguous and leaves zero risk of `P3005` on Vercel's first build after merge.
5. **Scope Boundary (`#E.2` vs. `#E.3`):** `Dockerfile` and `docker-compose.prod.yml` remain cleanly untouched for `#E.3`, while `docker build` remains unbroken.

### Testing Strategy

All verification relies on real PostgreSQL execution and existing static/quality gates (zero mocked Prisma calls and zero synthetic file-content regex tests):

1. **Clean Schema Provisioning Verification:** Target the disposable test schema explicitly on every command (`export DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test"`):
   - Reset the test schema cleanly using Prisma CLI (`npx prisma migrate reset --force --skip-seed` or `docker exec be_quiz_postgres psql -U quiz -d be_quiz -c "DROP SCHEMA IF EXISTS test CASCADE; CREATE SCHEMA test;"` — note host `psql` is optional).
   - Execute `npx prisma migrate deploy` and `npx prisma migrate status` (confirming `0_init` applied and `Database schema is up to date!`).
   - Run `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code` with the same `DATABASE_URL` (`?schema=test`) and confirm exit code `0`.
2. **Idempotency Verification:** Run `npx prisma migrate deploy` a second time against the same `?schema=test` URL and confirm exit code `0` with `No pending migrations to apply`.
3. **Seed & Full Integration Suite:** Run `npx prisma db seed` (with `?schema=test` or Vitest's configured env) followed by `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
4. **Build & Scope Boundary Verification:**
   - Run `npm run build` locally against a migrated local PostgreSQL database to verify `prisma migrate deploy && next build` succeeds end-to-end.
   - Run `VERCEL_ENV=preview npm run build` to verify Preview builds skip `prisma migrate deploy` and complete `next build` cleanly.
   - Verify `git diff --stat` leaves `Dockerfile` and `docker-compose.prod.yml` untouched (`#E.3` scope).

---

## 7. What's Left for the Builder

- Generate `prisma/migrations/0_init/migration.sql` and `prisma/migrations/migration_lock.toml`.
- Update `package.json`, `.github/workflows/ci.yml`, and `.prettierignore` (if needed).
- Update `README.md`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, and add `docs/adr/0009-versioned-prisma-migrate-workflow.md` (+ amendment notes on ADRs 0005/0006).
- Run all verification steps (fresh schema migrate + drift diff + idempotency + `npm run check:all` + `npm run build`).
- Coordinate the one-time `prisma migrate resolve --applied 0_init` baseline on the live Vercel production database before merging `#E.2` to `main`.
