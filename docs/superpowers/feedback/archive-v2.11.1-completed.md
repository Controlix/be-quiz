# Archive: v2.11.1 Completed CI Parity & Docker Compose Smoke Test

- **Release Version:** `v2.11.1`
- **Release Date:** 2026-12-09
- **Focus:** CI Parity (`Node 24` / `postgres:17-alpine`) & Docker Compose Production Smoke Test (`#E.3`)

---

## Completed Items

### #E.3 CI Parity (`Node 24` / `PG 17`) & Docker Compose Production Smoke Test

- **Original Backlog Item:** Part 2, Section E, Item 3 (`#E.3`)
- **Status:** Completed in `v2.11.1`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-09-ci-parity-docker-smoke-design.md`](../specs/2026-12-09-ci-parity-docker-smoke-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-09-ci-parity-docker-smoke.md`](../plans/2026-12-09-ci-parity-docker-smoke.md)
  - ADR Amendment: [`docs/adr/0005-ci-postgresql-service-container.md`](../../adr/0005-ci-postgresql-service-container.md) (`2026-12-09` amendment)
- **Changes Delivered:**
  - **CI Runtime & Database Parity (`.github/workflows/ci.yml`):** Upgraded the `validate` job from Node `22` / `postgres:16-alpine` to **Node `24`** and **`postgres:17-alpine`**, matching `Dockerfile` and `docker-compose.prod.yml` (`ADR 0010`).
  - **Docker Compose Production Smoke Test (`scripts/docker-smoke.sh`, `.github/workflows/ci.yml` `docker-smoke`):** Added an isolated end-to-end production Compose smoke test (`--env-file /dev/null` with an ephemeral loopback port override and `EXIT` trap cleanup) verifying DB-free `next build`, `migrator` exit `0`, `app` healthcheck, `GET /auth/login` (`200`), `UID 1001` runtime upload write, and runtime `GET /uploads/smoke-check.png` (`200`, `image/png`, `nosniff`) without restarting `app`.
  - **Deployment Runbook (`docs/deployment/overview.md`):** Documented `./scripts/docker-smoke.sh` alongside manual container verification commands.
