# Design Specification: CI Parity & Docker Compose Production Smoke Test (`#E.3`)

**Date:** 2026-12-09  
**Topic:** Infrastructure & CI/CD — Node 24 / PostgreSQL 17 CI Parity & Container Smoke (`#E.3`)  
**Status:** Approved (Reviewed)

---

## 1. Intent & The Why

Following the migration to Dokploy + Docker Compose (`ADR 0010`), production runs on `node:24-alpine` and `postgres:17-alpine` using `Dockerfile` (`migrator` + standalone `runner` as non-root `UID 1001`) and `docker-compose.prod.yml` with `/app/public/uploads` volume persistence. However, `.github/workflows/ci.yml` still runs **Node 22** + **`postgres:16-alpine`** and never builds `Dockerfile` or boots `docker-compose.prod.yml`. As a result, broken DB-free `next build` prerendering, `migrator` failures, container startup regressions, and runtime `/uploads/[...path]` serving bugs are not caught until live Dokploy deployment.

---

## 2. Goals, Non-Goals & Anti-Goals

### 2.1 Goals

1. **CI Runtime & Database Parity:** Align `.github/workflows/ci.yml` (`validate` job) to **Node `24`** and **`postgres:17-alpine`**, matching `Dockerfile` and `docker-compose.prod.yml`.
2. **Automated Production Compose Smoke Job (`docker-smoke`):** Add a CI job (and reusable local script `scripts/docker-smoke.sh`) that builds and boots `docker-compose.prod.yml` with `--env-file /dev/null` (zero `.env` assumptions), waits for `migrator` completion and `app` healthcheck, verifies `GET /auth/login` returns HTTP `200`, writes an image at runtime into `/app/public/uploads/` as `UID 1001`, and verifies `GET /uploads/<file>` returns HTTP `200` with `Content-Type: image/png` and `X-Content-Type-Options: nosniff` **without** restarting `app`.
3. **ADR Alignment:** Amend `ADR 0005` (`docs/adr/0005-ci-postgresql-service-container.md`) to reflect Node `24`, `postgres:17-alpine`, and the `docker-smoke` Compose job.

### 2.2 Non-Goals

- Adding Playwright browser E2E (`#E.4`) or `axe` viewport checks (`#E.5`).
- Modifying production `docker-compose.prod.yml` port bindings (`expose: ["3000"]` remains internal-only per `ADR 0010`).

### 2.3 Anti-Goals

- Exposing host port `3000` in `docker-compose.prod.yml` permanently (the smoke script uses a temporary Compose override binding `127.0.0.1:${SMOKE_PORT:-13000}:3000` and removes all containers/volumes in an `EXIT` trap).
- Reintroducing live AI Vision calls, visual diffs, or stress tests prohibited by `ADR 0011`.

---

## 3. Approaches Evaluated

| Approach                                                   | Summary                                                                                                                                                                       | Trade-offs                                                                                                                                             | Decision     |
| :--------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- |
| **1. Inline YAML Script in `ci.yml` Only**                 | Put all `docker compose` commands inline in `.github/workflows/ci.yml`.                                                                                                       | Hard to reproduce locally without copy-pasting YAML shell steps.                                                                                       | Rejected     |
| **2. Standalone `scripts/docker-smoke.sh` + `ci.yml` Job** | Encapsulate Compose boot, health wait, runtime `/uploads/` probe, and `trap` cleanup in `scripts/docker-smoke.sh`, invoked by `docker-smoke` in `ci.yml` (`needs: validate`). | Identical local & CI verification; leaves `docker-compose.prod.yml` untouched; `needs: validate` avoids Docker builds when fast unit/lint checks fail. | **Selected** |

---

## 4. Detailed Design

1. **`.github/workflows/ci.yml`:**
   - Update `validate` job: `postgres:17-alpine` service container and `node-version: 24`.
   - Add `docker-smoke` job (`needs: validate`, `runs-on: ubuntu-latest`) with `actions/checkout@v7`, `actions/setup-node@v7` (`node-version: 24`, no npm cache needed) so host `node -e` assertions are deterministic, and `run: ./scripts/docker-smoke.sh`.
2. **`scripts/docker-smoke.sh` (`chmod +x`):**
   - Uses an isolated Compose project name (`be-quiz-smoke-$$`) and temporary override file (`TMP_BASE="/tmp/opencode"; [[ -d "$TMP_BASE" ]] || TMP_BASE="${TMPDIR:-/tmp}"; OVERRIDE_FILE="$(mktemp "$TMP_BASE/be-quiz-smoke-XXXXXX.yml")"`) adding `ports: ["127.0.0.1:${SMOKE_PORT:-13000}:3000"]` on `app`.
   - Registers an `EXIT` trap capturing `local exit_code=$?` on its first line to dump `docker compose logs` on non-zero exit and always run `docker compose ... down -v --remove-orphans` (guarding `[[ -n "${OVERRIDE_FILE:-}" && -f "$OVERRIDE_FILE" ]]`) + remove the temporary override file.
   - Runs `docker compose -p "$PROJECT" --env-file /dev/null -f docker-compose.prod.yml -f "$OVERRIDE_FILE" up -d --build`.
   - Resolves `MIGRATE_CID` via `ps -a -q migrate` (since `migrate` has `restart: "no"`) and `APP_CID` via `ps -q app`, polls `app` health status up to `120s` (exceeding `start_period: 20s` + `5 * 15s`), and asserts `migrate` exited `0`.
   - Verifies `GET http://127.0.0.1:${SMOKE_PORT}/auth/login` returns HTTP `200` via host `node -e`.
   - Writes a valid 1x1 PNG file (`smoke-check.png`) into `/app/public/uploads/` via `docker compose ... exec -T app node -e ...` (verifying `UID 1001` volume write permissions).
   - Fetches `GET http://127.0.0.1:${SMOKE_PORT}/uploads/smoke-check.png` **without restarting `app`**, asserting HTTP `200`, `content-type: image/png`, `x-content-type-options: nosniff`, and exact byte size (`> 0`).
3. **Documentation & ADR Sync:**
   - Amend `docs/adr/0005-ci-postgresql-service-container.md` (`Node 24`, `postgres:17-alpine`, `docker-smoke` job).
   - Sync `docs/deployment/overview.md`, `CHANGELOG.md` (`## [Unreleased]`), and `docs/roadmap.md`.
   - Keep `docker-compose.prod.yml` and `knip.json` untouched (`scripts/docker-smoke.sh` is outside `scripts/**/*.ts`).

---

## 5. ADR Compliance Check

| Accepted ADR | Relevance & Compliance Verification                                                                                                          | Action Needed        |
| :----------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :------------------- |
| **ADR 0004** | Preserves existing ESLint, Prettier, Secretlint, `audit-ci`, and Knip checks.                                                                | None                 |
| **ADR 0005** | Amends CI PostgreSQL (`postgres:16-alpine` → `postgres:17-alpine`), Node (`22` → `24`), and adds `docker-smoke`.                             | **Amend `ADR 0005`** |
| **ADR 0009** | Tests checked-in `prisma/migrations/` execution via both `ci.yml` `validate` and `docker-compose.prod.yml` `migrate` service.                | None                 |
| **ADR 0010** | Preserves `docker-compose.prod.yml` internal-only `expose: ["3000"]`, `UID 1001` upload ownership, and runtime `/uploads/[...path]` serving. | None                 |
| **ADR 0011** | Directly implements Layer 2 (`#E.3` Container Smoke) of the 4-layer testing pyramid at `$0` recurring API cost.                              | None                 |

**New-ADR Trigger Check:** No new runtime npm dependencies, no new backing services, and no changed security/testing invariants beyond amending `ADR 0005`—**no new ADR required**.

---

## 6. Review Focus & Testing Strategy (Traceability)

1. **Workflow & ADR Parity:** `.github/workflows/ci.yml` uses `postgres:17-alpine` and `node-version: 24`, and `docs/adr/0005-ci-postgresql-service-container.md` documents the amendment.
2. **Real Docker Compose Smoke Execution:** Running `./scripts/docker-smoke.sh` locally succeeds end-to-end (`migrator` exit `0`, DB-free `next build`, `app` healthy, `GET /auth/login` `200`, `UID 1001` runtime file write, `GET /uploads/smoke-check.png` `200` with `image/png` + `nosniff`, clean teardown leaving zero leftover containers/volumes).
3. **Repository Quality Gates:** `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) passes with exit `0`.
