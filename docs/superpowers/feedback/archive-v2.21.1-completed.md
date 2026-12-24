# Archive: v2.21.1 Docker Image Size & Build-Time Optimization

- **Release Version:** `v2.21.1`
- **Release Date:** 2026-12-24
- **Focus:** Docker Image Size Reduction & Build-Time Optimization (`migrator` & `runner`)

---

## Completed Work

### Docker Multi-Stage Optimization & Measurement Tooling

- **Status:** Completed in `v2.21.1`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-24-docker-image-optimization-design.md`](../specs/2026-12-24-docker-image-optimization-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-24-docker-image-optimization.md`](../plans/2026-12-24-docker-image-optimization.md)
  - Measurement Utility: [`scripts/docker-measure.sh`](../../../scripts/docker-measure.sh)
- **Changes Delivered:**
  - **Isolated `migrator-deps` (`Dockerfile`):** Decoupled `migrator` from `deps` by dynamically resolving the locked `prisma` CLI version from `package-lock.json`, installing only `prisma` + `schema-engine` (`35` packages instead of `337`), and removing `libquery_engine-*` (`957.1 MB` → `279.9 MB`, `-70.8%`; cold build `52s` → `14s`).
  - **BuildKit Caching & Context Hygiene (`Dockerfile`, `.dockerignore`):** Added `--mount=type=cache` for `/root/.npm` and `/app/.next/cache`, removed `COPY prisma/schema.prisma` from `deps`, and expanded `.dockerignore` (`.github/`, `.husky/`, `scripts/`, `*.md`, Prettier/Secretlint configs).
  - **Standalone Runtime Pruning (`next.config.ts`, `Dockerfile`):** Added `images: { unoptimized: true }` and `outputFileTracingExcludes` (`sharp`, `@img/*`, Prisma WASM) plus post-build pruning of `.next/standalone` unused Prisma WASM/compiler files in `builder` (`runner`: `289.5 MB` → `211.9 MB`, `-26.8%`; combined stack `1,246.6 MB` → `491.8 MB`, `-60.5%`).
  - **Deployment Guardrails (`docs/deployment/overview.md`, `scripts/README.md`):** Documented the 6-stage `Dockerfile`, Container Hygiene & Upgrade Notes (shared `base` layer, `unoptimized` trade-off, Prisma 7 upgrade considerations), and `./scripts/docker-measure.sh`.
