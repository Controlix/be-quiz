# Archive: v2.9.0 Completed Features & Implementation Notes

- **Release Version:** `v2.9.0`
- **Release Date:** 2026-12-01
- **Focus:** Dokploy Container Readiness, Runtime Local Upload Serving & Parallel Production Deployment (`#E.2`)

---

## Completed Roadmap Items

### #E.2 Vercel-to-Dokploy Migration, Container Readiness & Parallel Live Deployment

- **Original Backlog Item:** Part 2, Section E, Item 2 (Infrastructure & Hosting Cutover)
- **Status:** Shipped & Live on Dokploy (`v2.9.0` — `https://be-quiz.marcbogaerts.be`, running alongside Vercel)
- **Specs, Plans, & Reviews:**
  - Design Spec: `docs/superpowers/specs/2026-11-30-dokploy-migration-design.md`
  - Implementation Plan: `docs/superpowers/plans/2026-11-30-dokploy-migration.md`
  - Pre-Implementation Review: `docs/superpowers/reviews/2026-11-29-vercel-to-dokploy-migration-review.md`
- **Delivered Capabilities:**
  - **Pattern A Container & Compose Stack (`Dockerfile`, `docker-compose.prod.yml`):** Upgraded to `node:24-alpine` and `postgres:17-alpine`, added a dedicated offline `migrator` stage (`./node_modules/.bin/prisma migrate deploy`), restored `runner` to minimal `CMD ["node", "server.js"]` (`UID 1001`), removed static names and `0.0.0.0` port bindings, and aligned all capability defaults to `false`.
  - **Build & Runtime Upload Fixes (`src/app/layout.tsx`, `src/app/uploads/[...path]/route.ts`):** Added build-time `generateMetadata()` fallback so `docker build` succeeds without a live DB, and added a dynamic `/uploads/[...path]` `GET` route handler (documented in `docs/api/openapi.yaml`) so runtime uploads to `/app/public/uploads` serve immediately without container restarts.
  - **Runbook & Docs Sync:** Resolved all `B1`, `B2`, `I1`, `I2`, `M1`, `M2`, and `M3` review findings across `docs/deployment/migration-vercel-to-dokploy.md` and `docs/deployment/overview.md`, and clarified Vercel vs. Docker environment configuration in `DEPLOYMENT.md` and `.env.example`.
  - **Live Dokploy Deployment:** Provisioned the `be-quiz` Compose stack on Dokploy (`https://be-quiz.marcbogaerts.be`), restored the cloned Vercel PostgreSQL 17 dump (filtering `prisma_postgres`) and all 13 Blob assets into `/app/public/uploads` (`1001:1001`), rewrote Blob URLs (`"flyerImageUrl"` & `"screenshot"`), and verified HTTP `200` with Let's Encrypt HTTPS while keeping Vercel operational.
