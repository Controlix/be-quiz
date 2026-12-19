# ADR 0017: Decommission Vercel in Favor of Exclusive Dokploy Deployment

**Date:** 2026-12-19  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

In [ADR 0010](./0010-dokploy-docker-primary-hosting.md), Dokploy and Docker Compose were adopted as the primary production hosting model, while retaining Vercel serverless compatibility for pull request previews. Over time, maintaining dual-mode storage (branching on `process.env.BLOB_READ_WRITE_TOKEN` between `@vercel/blob` and local disk), Vercel build script guards (`process.env.VERCEL_ENV !== 'preview'`), Vercel-specific project configurations (`vercel.json`), and dual-deployment documentation created unnecessary cognitive overhead, duplicate code paths, and dependency debt.

With production running stably on Dokploy (`https://be-quiz.marcbogaerts.be`), retaining Vercel compatibility and serverless dependencies is no longer justified. We need to formalize the complete retirement of Vercel and establish Dokploy as the single, authoritative deployment and execution environment.

## Decision Drivers

- **Single Deployment & Runtime Architecture:** Consolidate 100% of deployment workflows, environment configuration, and execution boundaries on Dokploy / Docker Compose (`docker-compose.prod.yml`).
- **Single Source of Truth for Storage:** Make local persistent Docker volume storage (`/app/public/uploads` mounted to named volume `uploads_data`) the sole storage engine, eliminating `@vercel/blob` and `BLOB_READ_WRITE_TOKEN`.
- **Elimination of Vendor Dependencies:** Purge `@vercel/blob` and related package overrides to minimize bundle weight and attack surface.
- **Build Pipeline Simplification:** Simplify `npm run build` to pure `next build`, relying on Dokploy's dedicated `migrator` service to execute database migrations in production.

## Considered Options

1. **Option 1: Retain Vercel for PR Previews Alongside Dokploy Production**
   - _Pros:_ Retains ephemeral preview URLs for GitHub pull requests.
   - _Cons:_ Requires maintaining dual-mode storage logic (`@vercel/blob` fallback), package overrides, `vercel.json`, and divergent build configurations.
2. **Option 2: Decommission Vercel Entirely in Favor of Exclusive Dokploy Deployment (Selected)**
   - _Pros:_ Single hosting environment, zero `@vercel/blob` dependency, pure filesystem storage tested deterministically in Vitest, simplified `package.json#scripts.build`, and consolidated documentation.
   - _Cons:_ Pull request previews require local testing or deploying preview compose stacks on Dokploy if needed.

## Decision Outcome

We chose **Option 2 (Decommission Vercel Entirely in Favor of Exclusive Dokploy Deployment)** because Dokploy provides complete infrastructure ownership, predictable resource usage, persistent local disk storage, and automated off-site backups without external serverless limits.

This decision supersedes the Vercel PR preview aspect of [ADR 0010](./0010-dokploy-docker-primary-hosting.md) and amends [ADR 0007](./0007-opportunistic-storage-garbage-collection.md) by removing `@vercel/blob` pagination from opportunistic garbage collection.

## Consequences

- **Positive:**
  - `@vercel/blob` and `@vercel/oidc` overrides are completely removed from `package.json`.
  - `src/lib/storage.ts` and `src/lib/storagePruner.ts` operate exclusively on the local filesystem (`public/uploads/`), eliminating all `BLOB_READ_WRITE_TOKEN` branching.
  - `vercel.json` is removed, and `.vercel` is removed from `.gitignore`.
  - `"build"` in `package.json` simplifies to `"next build"`.
  - Documentation across `docs/` and `DEPLOYMENT.md` reflects a unified, single-model architecture.
- **Negative / Trade-offs:**
  - PR previews on Vercel are discontinued; testing occurs via local dev and CI pipelines (`.github/workflows/ci.yml`).
- **Invariants Introduced:**
  - Dokploy Standalone Docker (`Dockerfile` `runner` stage, `CMD ["node", "server.js"]`) is the sole supported production compute runtime.
  - Flyer uploads are stored strictly on local persistent volume storage at `/app/public/uploads` (served via `/uploads/[...path]`). No cloud object storage tokens are used.

## Validation & Confirmation

- All quality gates pass (`npm run check:all` including typecheck, Vitest coverage, linting, format, secretlint, audit, and Knip).
- Unit tests in `tests/unit/storage.test.ts` and `tests/unit/storagePruner.test.ts` verify single-engine local filesystem operations and garbage collection.
- `next build` standalone compilation verified cleanly.
