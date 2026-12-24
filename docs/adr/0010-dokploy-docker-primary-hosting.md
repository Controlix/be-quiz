# ADR 0010: Dokploy & Docker Compose as Primary Production Hosting

**Date:** 2026-12-05  
**Status:** Superseded by [ADR 0017](./0017-decommission-vercel-exclusive-dokploy.md)  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

**be-quiz** initially launched on Vercel Serverless with managed PostgreSQL and Vercel Blob (`@vercel/blob`). While convenient for early prototyping, operating production on Vercel Serverless introduced significant constraints:

1. **Functions Storage Quota Pressure:** Next.js output file tracing packages heavy server dependencies across every route bundle independently (~42–43 MB per function, ~729 MB per build across 17 functions), quickly pushing Hobby plan usage toward the 10 GB limit.
2. **Ephemeral Filesystem & Cold Starts:** Serverless functions cannot serve local uploads persistently without external object storage (`BLOB_READ_WRITE_TOKEN`), and cold starts add latency for infrequent mobile quiz interactions.
3. **Production Validation on Dokploy (`v2.9.0`):** A parallel self-hosted deployment using `Dockerfile` (`node:24-alpine`, Next.js `output: "standalone"`), `docker-compose.prod.yml` (`postgres:17-alpine`, dedicated `migrator` init service), Traefik HTTPS, and `/app/public/uploads` volume persistence has proven stable and reliable in production (`https://be-quiz.marcbogaerts.be`).

We need to formalize the primary production hosting strategy while maintaining safe, low-friction pull request previews.

## Decision Drivers

- **Zero Platform Quota Risk:** Eliminate Vercel Hobby Functions Storage ceilings and external Blob dependency for production uploads.
- **Persistent Local Storage & Predictable Performance:** Eliminate serverless cold starts via a long-running Node.js container (`CMD ["node", "server.js"]`) with mounted `/app/public/uploads` served directly via `/uploads/[...path]`.
- **Deterministic Schema Rollouts:** Run checked-in `prisma/migrations/` via an isolated `migrator` init container before starting the application (`ADR 0009`).
- **Low-Friction PR Previews:** Retain Vercel Preview builds for pull requests (`VERCEL_ENV=preview` skipping migrations) until no longer needed, with `[vercel skip]` available for non-Vercel commits.

## Considered Options

1. **Option 1: Continue Vercel Serverless as Primary Production**
   - _Pros:_ Zero server administration; built-in global CDN and Blob storage.
   - _Cons:_ Ongoing Functions Storage quota management, cold starts, and dependence on external Blob/managed Postgres tiers.
2. **Option 2: Dokploy / Docker Compose (`docker-compose.prod.yml`) as Primary Production + Vercel PR Previews (Selected)**
   - _Pros:_ Long-running `node:24-alpine` standalone server, local PostgreSQL 17 with isolated network (`be_quiz_net`), automatic pre-boot migrations via `migrator` stage, local disk uploads (`public/uploads`) without `BLOB_READ_WRITE_TOKEN`, and zero serverless bundle limits—while keeping Vercel Preview builds for PR review convenience.
   - _Cons:_ Requires maintaining a VPS running Dokploy/Traefik and taking regular `pg_dump` backups; docs-only/Docker-only pushes should include `[vercel skip]` to avoid unnecessary Vercel preview builds.
3. **Option 3: Full Immediate Decommission of Vercel (Including PR Previews)**
   - _Pros:_ Single hosting provider across all environments.
   - _Cons:_ Loses instant disposable PR preview URLs during feature review when no replacement preview pipeline is needed yet.

## Decision Outcome

We chose **Option 2 (Dokploy / Docker Compose as Primary Production + Vercel PR Previews)** because it removes serverless quota and cold-start constraints while leveraging our validated `docker-compose.prod.yml` stack and retaining lightweight PR previews.

## Consequences

- **Positive:**
  - Production hosting runs deterministically in containers (`postgres:17-alpine` $\rightarrow$ `migrate` $\rightarrow$ `app` as non-root `UID 1001`) behind Traefik Let's Encrypt HTTPS.
  - Flyer and feedback uploads persist directly to `/app/public/uploads` without requiring `BLOB_READ_WRITE_TOKEN` (served dynamically via `GET /uploads/[...path]`).
  - Roadmap item `#12` (Vercel Functions Storage optimization) is retired.
  - Legacy Vercel hosting instructions are archived in `docs/deployment/archive/vercel.md`, while root `DEPLOYMENT.md` documents the primary Dokploy / Docker Compose workflow.
- **Negative / Trade-offs:**
  - Dual-environment awareness remains required for `npm run build` (`VERCEL_ENV=preview` guard) and commit messages (`[vercel skip]` when appropriate) while Vercel previews remain enabled.
- **Invariants Introduced:**
  - All production container builds must keep `runner` minimal (`CMD ["node", "server.js"]`, `UID 1001`) with schema migrations isolated to the `migrator` stage (`docker-compose.prod.yml`).
  - Runtime uploads stored on disk must remain readable via `GET /uploads/[...path]` without requiring container restarts and must preserve `1001:1001` ownership.
  - Any future multi-team expansion should follow isolated Docker/Dokploy stacks (`docs/deployment/vps-architectures.md`) rather than the superseded Vercel multi-project plan in `ADR 0006`.

## Validation & Confirmation

- Production stack deployed and verified live on Dokploy (`https://be-quiz.marcbogaerts.be`, `v2.9.0`), passing `GET /auth/login` healthchecks, `migrate` init execution, and runtime `/uploads/...` HTTP `200` delivery.
- Documentation synchronized across `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/deployment/archive/vercel.md`, `docs/roadmap.md`, and `docs/superpowers/feedback/archive-retired-items.md`.
