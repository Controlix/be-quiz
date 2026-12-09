# CI Parity & Docker Compose Production Smoke Test (`#E.3`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Git Commit Rule:** NEVER run `git commit` without explicit human partner consent.

**Goal:** Align GitHub Actions CI with production Node `24` / PostgreSQL `17` and add an automated `docker-compose.prod.yml` smoke test verifying `migrator`, DB-free `next build`, `app` healthcheck, `GET /auth/login` (`200`), and runtime `/uploads/` serving.

**Architecture:** Encapsulate the isolated Compose smoke lifecycle inside `scripts/docker-smoke.sh` (using a temporary override file binding `127.0.0.1:${SMOKE_PORT:-13000}:3000` and an `EXIT` trap for cleanup), invoke it from a `docker-smoke` job (`needs: validate`) in `.github/workflows/ci.yml`, and amend `ADR 0005` + release docs.

**Tech Stack:** GitHub Actions, Docker Compose v2 (`docker-compose.prod.yml`), `node:24-alpine`, `postgres:17-alpine`, bash/Node `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-09-ci-parity-docker-smoke-design.md`

## Global Constraints

- **Compose Integrity (`ADR 0010`):** Keep `docker-compose.prod.yml` untouched (`expose: ["3000"]`, no permanent host port bindings).
- **Zero CI Cost & Determinism (`ADR 0011`):** Keep CI `$0` with zero paid API calls; run `docker-smoke` after `validate` (`needs: validate`).
- **UID 1001 Runtime Upload Verification:** Write the runtime test PNG inside the running `app` container (`USER nextjs`) rather than `docker cp` as root, proving real volume write permissions and runtime serving without container restarts.
- **No Synthetic Source-Text Tests (`AGENTS.md`):** Verify via real `./scripts/docker-smoke.sh` execution and `npm run check:all`—no `fs.readFileSync` regex tests on `.github/workflows/ci.yml`.
- **Plan Checklist Discipline:** Mark each checkbox (`- [x]`) immediately upon completion.

## Review Focus

1. **Pre-existing Docker Port Conflicts (`13000`):** Allow overriding `SMOKE_PORT` via env var (default `13000`) and bind strictly to `127.0.0.1:${SMOKE_PORT}:3000` in the temporary override file so local dev ports (`3000`, `5432`) never collide.
2. **Volume Cleanup & Failure Diagnostics:** Use a unique project name (`be-quiz-smoke-$$`) and an `EXIT` trap capturing `local exit_code=$?` first to dump `docker compose logs` on non-zero exit and always run `down -v --remove-orphans` + `rm -f "$OVERRIDE_FILE"`.
3. **Clean Temporary Override File Location:** Create the temporary Compose override file under `/tmp/opencode` when present (falling back to `${TMPDIR:-/tmp}` in GitHub Actions) so Docker build context and `git status` stay clean.
4. **Runtime vs. Build-Time `/uploads/` Verification:** Write `/app/public/uploads/smoke-check.png` **after** `app` becomes healthy, then verify `GET /uploads/smoke-check.png` returns `200`, `content-type: image/png`, `x-content-type-options: nosniff`, and exact bytes without restarting `app`.
5. **Release & Doc Parity (`documenting-feature-release`):** Update `ADR 0005`, `docs/deployment/overview.md`, `CHANGELOG.md` (`## [Unreleased]`), and `docs/roadmap.md` (keeping release version/archive bump for explicit commit/release closeout), and verify `npm run check:all`.

---

### Task 1: Create & Verify `scripts/docker-smoke.sh` Against `docker-compose.prod.yml`

**Files:**

- Create: `scripts/docker-smoke.sh`

- [x] **Step 1: Write `scripts/docker-smoke.sh` (`chmod +x`)**

Behavior & assertions:

1. `set -euo pipefail`, `SMOKE_PORT="${SMOKE_PORT:-13000}"`, `PROJECT="be-quiz-smoke-$$"`, `TMP_BASE="/tmp/opencode"; [[ -d "$TMP_BASE" ]] || TMP_BASE="${TMPDIR:-/tmp}"; OVERRIDE_FILE="$(mktemp "$TMP_BASE/be-quiz-smoke-XXXXXX.yml")"`.
2. `cleanup()` trap on `EXIT`: capture `local exit_code=$?` on the first line; guard `[[ -n "${OVERRIDE_FILE:-}" && -f "$OVERRIDE_FILE" ]]` when constructing `COMPOSE_ARGS`; if `[[ "$exit_code" -ne 0 ]]`, dump `docker compose "${COMPOSE_ARGS[@]}" logs --tail=80 || true`; always run `docker compose "${COMPOSE_ARGS[@]}" down -v --remove-orphans >/dev/null 2>&1 || true` and `rm -f "${OVERRIDE_FILE:-}"`.
3. Write override YAML binding `services.app.ports: ["127.0.0.1:${SMOKE_PORT}:3000"]`.
4. Run `docker compose "${COMPOSE_ARGS[@]}" up -d --build`.
5. Resolve `APP_CID="$(docker compose "${COMPOSE_ARGS[@]}" ps -q app)"` and `MIGRATE_CID="$(docker compose "${COMPOSE_ARGS[@]}" ps -a -q migrate)"` (asserting both non-empty). Poll `app` health (`docker inspect --format '{{.State.Health.Status}}' "$APP_CID"`) up to `120s` until `"healthy"`, and assert `docker inspect --format '{{.State.Status}}:{{.State.ExitCode}}' "$MIGRATE_CID"` === `"exited:0"`.
6. Use host `node -e` to assert `GET http://127.0.0.1:${SMOKE_PORT}/auth/login` returns HTTP `200`.
7. Write a valid 1x1 PNG (`smoke-check.png`) into `/app/public/uploads/smoke-check.png` as `USER nextjs` via `docker compose "${COMPOSE_ARGS[@]}" exec -T app node -e "..."`.
8. Fetch `GET http://127.0.0.1:${SMOKE_PORT}/uploads/smoke-check.png` via host `node -e`, asserting status `200`, `content-type === "image/png"`, `x-content-type-options === "nosniff"`, and exact byte length matching the written PNG buffer.

- [x] **Step 2: Run `./scripts/docker-smoke.sh` locally and verify end-to-end pass + clean teardown**

Run: `./scripts/docker-smoke.sh && docker ps -a --filter "name=be-quiz-smoke" && docker volume ls --filter "name=be-quiz-smoke"`
Expected: Script exits `0` printing pass confirmations for `migrate`, `/auth/login` (`200`), and `/uploads/smoke-check.png` (`200`), and both `docker ps -a` and `docker volume ls` show zero leftover smoke resources.

---

### Task 2: Update `.github/workflows/ci.yml` & Amend `ADR 0005`

**Files:**

- Modify: `.github/workflows/ci.yml:14-52`
- Modify: `docs/adr/0005-ci-postgresql-service-container.md:1-77`

- [x] **Step 1: Update `.github/workflows/ci.yml`**

- In `validate` job: change `postgres:16-alpine` → `postgres:17-alpine` and `node-version: 22` → `node-version: 24`.
- Add `docker-smoke` job:
  - `name: Docker Compose Production Smoke`
  - `needs: validate`
  - `runs-on: ubuntu-latest`
  - Steps: `actions/checkout@v7`, `actions/setup-node@v7` with `node-version: 24` (unconditional, no npm cache needed so host `node -e` assertions are guaranteed), and `run: ./scripts/docker-smoke.sh`.

- [x] **Step 2: Amend `docs/adr/0005-ci-postgresql-service-container.md`**

- Append a dated amendment (`2026-12-09`) recording the upgrade from `postgres:16-alpine` / Node `22` to `postgres:17-alpine` / Node `24` (matching `Dockerfile` and `docker-compose.prod.yml` per `ADR 0010`) and the addition of the `docker-smoke` job (`#E.3` per `ADR 0011`).

- [x] **Step 3: Verify Prettier, ESLint, YAML validity, and full `npm run check:all`**

Run: `npx prettier --check .github/workflows/ci.yml docs/adr/0005-ci-postgresql-service-container.md && npm run check:all`
Expected: Exits `0`.

---

### Task 3: Sync Documentation & Release Closeout Check

**Files:**

- Modify: `docs/roadmap.md`
- Modify: `docs/deployment/overview.md`
- Modify: `CHANGELOG.md`

- [x] **Step 1: Sync `docs/deployment/overview.md`, `CHANGELOG.md`, and `docs/roadmap.md`**

- `docs/deployment/overview.md`: add a concise note in Section `2.2` / `2.3` referencing `./scripts/docker-smoke.sh` and the CI `docker-smoke` parity check.
- `CHANGELOG.md`: add `## [Unreleased]` summarizing `#E.3` CI parity (`Node 24`, `postgres:17-alpine`) and `scripts/docker-smoke.sh` / `docker-smoke` CI job (archiving `#E.3` out of `docs/roadmap.md` and bumping version only once release commit/tag is approved).
- `docs/roadmap.md`: link spec & plan under `#E.3` and note implemented on `feat/e3-ci-parity-docker-smoke` (ready for release archive).

- [x] **Step 2: Run final verification (`npm run check:all`)**

Run: `npm run check:all`
Expected: All gates (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) exit `0`.
