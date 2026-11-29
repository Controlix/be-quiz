# Archive: v2.8.0 Completed Features & Implementation Notes

- **Release Version:** `v2.8.0`
- **Release Date:** 2026-11-29
- **Focus:** Automated Prisma Migrate Rollout (Flyway-Style Versioned SQL Schema Migrations)

---

## Completed Roadmap Items

### #E.2 Automated Prisma Migrate Rollout (Flyway-Style Schema Migrations)

- **Original Backlog Item:** Part 2, Section E, Item 2 (CI/CD & Database Schema Lifecycle)
- **Status:** Shipped (`v2.8.0`)
- **Specs, Plans, & ADRs:**
  - Design Spec: `docs/superpowers/specs/2026-11-29-automated-prisma-migrate-design.md`
  - Implementation Plan: `docs/superpowers/plans/2026-11-29-automated-prisma-migrate.md`
  - ADR: `docs/adr/0009-versioned-prisma-migrate-workflow.md` (with amendments on `docs/adr/0005` and `docs/adr/0006`)
- **Delivered Capabilities:**
  - **Baseline Migration & Checksum Protection:** Generated `prisma/migrations/0_init/migration.sql` (covering all 4 enums and 10 tables in `prisma/schema.prisma`) and `prisma/migrations/migration_lock.toml`, and excluded `prisma/migrations/` in `.prettierignore`.
  - **Preview-Safe Build & CI Pipeline:** Updated `package.json` `"build"` to run `npx prisma migrate deploy` on non-preview builds (`VERCEL_ENV !== 'preview'`) before `next build` (protecting the shared Production database on PR Previews), added `db:migrate*` scripts, and updated `.github/workflows/ci.yml` to provision `?schema=test` via `npx prisma migrate deploy`.
  - **Production Baseline & Documentation Sync:** Verified zero drift and recorded `0_init` via `npx prisma migrate resolve --applied 0_init` on both local development (`?schema=public`) and live Vercel Production (`db.prisma.io:5432`), verified green Production deploy (`No pending migrations to apply.`), and synchronized `README.md`, `DEPLOYMENT.md`, and `docs/deployment/overview.md`.
