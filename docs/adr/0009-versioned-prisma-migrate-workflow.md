# ADR 0009: Versioned Prisma Migrate Workflow

**Date:** 2026-11-29  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

**be-quiz** previously synchronized PostgreSQL schema changes using `prisma db push` in local development, `.github/workflows/ci.yml`, and `package.json` (`"build": "prisma db push && next build"`). While convenient during early prototyping, `prisma db push`:

1. Maintains no migration history table (`_prisma_migrations`), making schema evolution opaque across environments.
2. Performs destructive or blocked state-diffing on non-trivial column/data changes without checked-in SQL migration scripts.
3. Couples schema sync into container startup or build commands in ways that block clean, idempotent Docker/Dokploy rollouts (`#E.3`).

We need a deterministic, Flyway/Liquibase-equivalent SQL migration workflow that works identically across local development, GitHub Actions CI, Vercel, and future self-hosted container deployments.

## Decision Drivers

- **Deterministic Migration History:** Track every schema change as versioned SQL (`prisma/migrations/<timestamp>_<name>/migration.sql`) verified against `_prisma_migrations`.
- **Platform Independence:** Keep `prisma/migrations/` as the single source of truth usable by local dev, CI, Vercel builds, and container init/startup hooks.
- **Zero-Breakage Rollout on Existing DBs:** Safely baseline pre-existing `db push` databases (`0_init`) without re-executing DDL or losing production data.
- **Vercel Preview Safety:** Protect the live Production database when Vercel Preview and Production share the same `DATABASE_URL`.

## Considered Options

1. **Option 1: Standard `prisma migrate deploy` + One-Time `0_init` Baseline with `VERCEL_ENV=preview` Guard (Selected)**
   - Generate `prisma/migrations/0_init/migration.sql` from `prisma/schema.prisma`, baseline existing databases once via `prisma migrate resolve --applied 0_init`, run `npx prisma migrate deploy` in CI, and guard `package.json` `"build"` so `prisma migrate deploy` runs on non-preview builds (`VERCEL_ENV !== "preview"`).
   - _Pros:_ Zero custom migration wrapper code; fails loudly (`P3005`) on unexpected un-baselined databases; protects Production during PR Preview builds.
   - _Cons:_ Requires running `prisma migrate resolve --applied 0_init` once per existing pre-migrate database before deploying.
2. **Option 2: Idempotent Auto-Baseline Wrapper Script**
   - Wrap `prisma migrate deploy` in a custom script that inspects `information_schema` and auto-resolves `0_init` when tables exist without `_prisma_migrations`.
   - _Pros:_ No one-time manual baseline command.
   - _Cons:_ Introduces permanent bootstrap logic and silently masks `P3005` safety checks on misconfigured databases.
3. **Option 3: Decouple `npm run build` (`"next build"`) & Migrate Only via External CI**
   - Remove migrations from `package.json` `"build"` entirely.
   - _Pros:_ Simplifies `npm run build`.
   - _Cons:_ Breaks automatic schema migration on Vercel Production dashboard redeploys and diverges from the goal that deployments automatically ensure DB + app stay aligned.

## Decision Outcome

We chose **Option 1 (Standard `prisma migrate deploy` + One-Time `0_init` Baseline with `VERCEL_ENV=preview` Guard)** because it provides standard, auditable Flyway-style SQL migrations with zero custom bootstrap scripts, validates clean provisioning in CI on every PR, and protects the shared Production database during Vercel Preview builds.

## Consequences

- **Positive:**
  - Every schema change is committed as reviewable SQL in `prisma/migrations/` alongside `prisma/schema.prisma`.
  - CI validates from-scratch schema creation via `npx prisma migrate deploy` on every push and PR.
  - Future container deployments (`#E.3`) can run `prisma migrate deploy` safely at startup or in a dedicated init container.
- **Negative / Trade-offs:**
  - Existing `db push` databases require a one-time `npx prisma migrate resolve --applied 0_init` baseline before running `prisma migrate deploy`.
  - While Vercel Preview and Production share `DATABASE_URL`, Preview builds skip `prisma migrate deploy`; schema-changing PRs are verified via local PostgreSQL + CI until a dedicated Preview database is provisioned (at which point removing the `VERCEL_ENV !== 'preview'` guard enables Preview migrations).
- **Invariants Introduced:**
  - All schema changes in `prisma/schema.prisma` MUST be authored via `npm run db:migrate -- --name <change>` (`prisma migrate dev`) and committed with their generated `migration.sql`.
  - Never mix `prisma db push` and `prisma migrate` against the same long-lived database after baseline.
  - `.prettierignore` excludes `prisma/migrations/` so formatting tools never alter migration SQL checksums stored in `_prisma_migrations`.

## Validation & Confirmation

- Fresh `?schema=test` schema provisions cleanly via `npx prisma migrate deploy`, reports `Database schema is up to date!` on `npx prisma migrate status`, and exits `0` on `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code`.
- Repeated `npx prisma migrate deploy` runs are idempotent (`No pending migrations to apply.`).
- `P3005` baseline recovery verified via `npx prisma migrate resolve --applied 0_init` on a `db push` schema rehearsal.
- `npm run check:all`, `npm run build`, and `VERCEL_ENV=preview npm run build` all pass.
