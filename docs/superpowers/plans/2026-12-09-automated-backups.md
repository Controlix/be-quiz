# Automated PostgreSQL & Uploads Backups (`#E.2`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable automated daily off-site Backblaze B2 backups on Dokploy for PostgreSQL (`be_quiz`) and `/app/public/uploads`, empirically verify an end-to-end Docker Compose restore drill, and document the setup and disaster-recovery runbooks.

**Architecture:** Use Dokploy's built-in Compose PostgreSQL backup (`0 3 * * *`, `keepLatestCount: 30`) and Compose Volume backup (`15 3 * * *`, `keepLatestCount: 14`, `turnOff: false`) targeting the verified Backblaze B2 destination (`backblaze-b2-be-quiz`, `KHHv7KfIJHAzrP3xx-YQG`) under `dokploy/postgres` and `dokploy/uploads`, leaving `docker-compose.prod.yml` and application code untouched. Validate recoverability locally via an isolated `docker-compose.prod.yml` drill using `--env-file /dev/null`, `up --no-start` volume pre-creation, `gunzip | pg_restore`, `prisma migrate status`, and `chown -R 1001:1001`.

**Tech Stack:** Dokploy Compose Backups & Volume Backups, Backblaze B2 (S3-compatible), Docker Compose v2, PostgreSQL 17 (`pg_dump` / `pg_restore`), Prisma 6 CLI (`migrate status` / `migrate deploy`), Node.js 24 (`next start` standalone).

**Spec:** [`docs/superpowers/specs/2026-12-06-automated-backups-design.md`](../specs/2026-12-06-automated-backups-design.md) (`ADR 0014`: [`docs/adr/0014-automated-dokploy-s3-backups.md`](../../adr/0014-automated-dokploy-s3-backups.md))

## Global Constraints

- Do NOT modify `docker-compose.prod.yml`, `Dockerfile`, `prisma/schema.prisma`, or Next.js application source code.
- NEVER commit S3 credentials (`accessKey`, `secretAccessKey`, endpoint tokens) or notification webhook/SMTP secrets to Git (`npm run scan:secrets` must pass).
- NEVER write synthetic source-scraping tests on Markdown, YAML, or Compose files (`ADR 0011`); verify behavior via real Docker Compose execution and `npm run check:all`.
- Keep `uploads_data` as a Compose named volume, enforce `chown -R 1001:1001` on restored uploads (`ADR 0007`, `ADR 0010`), and preserve `_prisma_migrations` via `pg_dump -Fc` / `pg_restore` (`ADR 0009`).
- NEVER run `git commit` or create tags without explicit user consent.

## Review Focus

- **Compose v2 unlabeled volume error on fresh restore:** Running `docker run -v <project>_uploads_data:/target ...` after `down -v` before Compose creates `uploads_data` produces an unlabeled volume; always run `docker compose --env-file /dev/null -p <project> -f docker-compose.prod.yml up --no-start` first.
- **Local `.env` leakage during isolated restore drill:** Every `docker compose` command in the drill must pass `--env-file /dev/null` so developer `.env` `POSTGRES_*` or `UPLOADS_SOURCE` values never override the test stack.
- **Route extension & `Quiz` schema traps in drill verification:** `src/app/uploads/[...path]/route.ts` returns `404` for non-image extensions (use `.png` in both `/uploads/` and `/uploads/feedback/`), and raw SQL inserts into `"Quiz"` must supply `"updatedAt"` explicitly.
- **Dokploy `prefix` slash & archive extension drift:** Confirm from live `backup-listBackupFiles` whether `prefix: "dokploy/postgres"` / `"dokploy/uploads"` produces clean `/` separators and whether volume archives use `.tar` or `.tar.gz`, matching `DEPLOYMENT.md` examples to observed reality.
- **Silent volume-backup failures on notification channels:** Any Dokploy notification channel must enable **both** `databaseBackup: true` and `volumeBackup: true` so failed uploads backups alert too.

---

### Task 1: Execute Isolated End-to-End Docker Compose Restore Drill

**Files:**

- Inspect only: `docker-compose.prod.yml`, `src/app/uploads/[...path]/route.ts`
- Temporary artifacts (deleted at end of task): `/tmp/opencode/be-quiz-backup-drill/`

**Interfaces:**

- Consumes: `docker-compose.prod.yml` (`postgres`, `migrate`, `app`, `postgres_data`, `uploads_data`)
- Produces: Empirical drill output (row counts, `prisma migrate status`, `/uploads/*.png` HTTP `200`, `UID 1001` write check) for `ADR 0014` validation notes

- [ ] **Step 1: Verify Docker daemon and Compose v2 availability**

Run: `docker info --format '{{.ServerVersion}}' && docker compose version`
Expected: Server version and Docker Compose v2 version print with exit code `0`.

- [ ] **Step 2: Boot isolated test stack and wait for healthy services**

Run:

```bash
mkdir -p /tmp/opencode/be-quiz-backup-drill
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml up -d --build --wait
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml ps -a
```

Expected: `postgres` is `healthy`, `migrate` is `Exited (0)`, and `app` is `healthy`.

- [ ] **Step 3: Seed test `Member` + `Quiz` rows and valid `.png` upload assets**

Run:

```bash
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T postgres \
  psql -U quiz -d be_quiz -v ON_ERROR_STOP=1 -c "
    INSERT INTO \"Member\" (id, name, role)
    VALUES ('drill-member-1', 'Drill Admin', 'ADMIN');
    INSERT INTO \"Quiz\" (id, title, \"startsAt\", location, \"createdById\", \"updatedAt\")
    VALUES ('drill-quiz-1', 'Backup Drill Quiz', NOW() + INTERVAL '7 days', 'Gent', 'drill-member-1', NOW());
  "
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T -u root app \
  sh -c '
    mkdir -p /app/public/uploads/feedback &&
    printf "\x89PNG\r\n\x1a\n" > /app/public/uploads/drill-flyer.png &&
    printf "\x89PNG\r\n\x1a\n" > /app/public/uploads/feedback/drill-shot.png &&
    chown -R 1001:1001 /app/public/uploads
  '
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T postgres \
  psql -U quiz -d be_quiz -Atc 'SELECT (SELECT count(*) FROM "Member"), (SELECT count(*) FROM "Quiz");'
```

Expected: Output prints `1|1` (or exact pre-backup counts) with exit code `0`.

- [ ] **Step 4: Produce Dokploy-compatible PostgreSQL `.sql.gz` and uploads `.tar` artifacts**

Run:

```bash
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T postgres \
  pg_dump -Fc --no-acl --no-owner -U quiz -d be_quiz | gzip > /tmp/opencode/be-quiz-backup-drill/be_quiz-backup.sql.gz
docker run --rm \
  -v be-quiz-backup-drill_uploads_data:/source:ro \
  -v /tmp/opencode/be-quiz-backup-drill:/backup \
  alpine:3.21 tar -cf /backup/uploads-backup.tar -C /source .
tar -tf /tmp/opencode/be-quiz-backup-drill/uploads-backup.tar
```

Expected: Both backup files are non-empty, and `tar -tf` lists `./drill-flyer.png` and `./feedback/drill-shot.png` at the archive root.

- [ ] **Step 5: Destroy volumes, pre-create Compose-labeled volumes, and run documented restore commands**

Run:

```bash
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml down -v
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml up --no-start
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml up -d postgres
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml ps -q postgres)")" = "healthy" ]; do sleep 1; done

gunzip -c /tmp/opencode/be-quiz-backup-drill/be_quiz-backup.sql.gz | \
  docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T postgres \
  pg_restore -U quiz -d be_quiz --clean --if-exists --no-owner --no-privileges

docker run --rm \
  -v be-quiz-backup-drill_uploads_data:/target \
  -v /tmp/opencode/be-quiz-backup-drill:/backup:ro \
  alpine:3.21 sh -c 'find /target -mindepth 1 -delete && tar -xf /backup/uploads-backup.tar -C /target && chown -R 1001:1001 /target'

docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml run --rm migrate ./node_modules/.bin/prisma migrate status
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml up -d --wait
```

Expected: `pg_restore` exits `0`, `prisma migrate status` reports database schema is up to date, and `app` starts healthy without Compose volume warnings.

- [ ] **Step 6: Verify restored DB counts, HTTP `/uploads/...` serving, and `UID 1001` writability**

Run:

```bash
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T postgres \
  psql -U quiz -d be_quiz -Atc 'SELECT (SELECT count(*) FROM "Member"), (SELECT count(*) FROM "Quiz");'

docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T app \
  node -e "Promise.all(['/uploads/drill-flyer.png','/uploads/feedback/drill-shot.png'].map(p=>fetch('http://127.0.0.1:3000'+p).then(r=>r.ok))).then(ok=>{console.log(ok);process.exit(ok.every(Boolean)?0:1)})"

docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec -T app \
  sh -c 'id -u && touch /app/public/uploads/write-test.tmp && touch /app/public/uploads/feedback/write-test.tmp && rm /app/public/uploads/write-test.tmp /app/public/uploads/feedback/write-test.tmp'
```

Expected: DB counts match Step 3 (`1|1`), `node` prints `[ true, true ]` and exits `0`, and `id -u` prints `1001` with touch/rm succeeding.

- [ ] **Step 7: Clean up isolated test stack and temporary artifacts**

Run:

```bash
docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml down -v
rm -rf /tmp/opencode/be-quiz-backup-drill
```

Expected: All drill containers, volumes, networks, and `/tmp/opencode/be-quiz-backup-drill` are removed.

---

### Task 2: Configure Live Dokploy Backup Schedules, Failure Alerting & Manual Smoke Backups

**Files:**

- Live Dokploy state only (no repo files modified in this task)

**Interfaces:**

- Consumes: Live Dokploy destination `KHHv7KfIJHAzrP3xx-YQG` (`backblaze-b2-be-quiz`), Compose ID `6uIMpOfqqhN8FLOneUexK`, volume `be-quiz-8c0dsm_uploads_data`
- Produces: Live `backupId` and `volumeBackupId`, observed B2 object keys/extensions from `backup-listBackupFiles`, and active failure notification channel (if user supplies channel choice)

- [ ] **Step 1: Verify existing Dokploy backups and volume backups are not duplicated**

Call `tools.dokploy["compose-one"]({ composeId: "6uIMpOfqqhN8FLOneUexK" })` and `tools.dokploy["volumeBackups-list"]({ id: "6uIMpOfqqhN8FLOneUexK", volumeBackupType: "compose" })` via `execute`.
Expected: Confirm whether DB or volume backup schedules already exist before creating new ones.

- [ ] **Step 2: Create the daily PostgreSQL Compose backup schedule**

Call `tools.dokploy["backup-create"]` via `execute` with:

- `destinationId: "KHHv7KfIJHAzrP3xx-YQG"`
- `backupType: "compose"`
- `composeId: "6uIMpOfqqhN8FLOneUexK"`
- `serviceName: "postgres"`
- `databaseType: "postgres"`
- `database: "be_quiz"`
- `schedule: "0 3 * * *"`
- `prefix: "dokploy/postgres"`
- `keepLatestCount: 30`
- `enabled: true`
  Expected: Returns created `backupId`.

- [ ] **Step 3: Create the daily Uploads Volume backup schedule**

Call `tools.dokploy["volumeBackups-create"]` via `execute` with:

- `destinationId: "KHHv7KfIJHAzrP3xx-YQG"`
- `serviceType: "compose"`
- `composeId: "6uIMpOfqqhN8FLOneUexK"`
- `serviceName: "app"`
- `appName: "be-quiz-8c0dsm"`
- `volumeName: "be-quiz-8c0dsm_uploads_data"`
- `name: "be-quiz-uploads-daily"`
- `cronExpression: "15 3 * * *"`
- `prefix: "dokploy/uploads"`
- `keepLatestCount: 14`
- `turnOff: false`
- `enabled: true`
  Expected: Returns created `volumeBackupId`.

- [ ] **Step 4: Run manual smoke backups and inspect Backblaze B2 object keys**

Call `tools.dokploy["backup-manualBackupCompose"]({ backupId })` and `tools.dokploy["volumeBackups-runManually"]({ volumeBackupId })` via `execute`, then call `tools.dokploy["backup-listBackupFiles"]({ destinationId: "KHHv7KfIJHAzrP3xx-YQG", search: "dokploy" })`.
Expected: Both manual backups succeed (`success: true`) and list both a PostgreSQL `.sql.gz` object under `dokploy/postgres/` and an uploads archive (`.tar` or `.tar.gz`) under `dokploy/uploads/`.

- [ ] **Step 5: Wire Dokploy failure notification channel (if user chooses provider & supplies webhook/SMTP details)**

Call the chosen `tools.dokploy["notification-create*"]` endpoint via `execute` with **both** `databaseBackup: true` and `volumeBackup: true` (plus `appBuildError: false`, `dokployBackup: false`, `dokployRestart: false`, `appDeploy: false`, `dockerCleanup: false`, `serverThreshold: false` unless user wants more), and confirm via `tools.dokploy["notification-all"]()`.
Expected: Notification channel appears in `notification-all` with both backup flags enabled (no secrets stored in Git).

---

### Task 3: Update Operational Documentation & Promote `ADR 0014`

**Files:**

- Modify: `DEPLOYMENT.md:169-178`
- Modify: `docs/deployment/overview.md:24-154`
- Modify: `docs/infrastructure/backing-services.md` & `docs/infrastructure/overview.md`
- Modify: `docs/adr/0014-automated-dokploy-s3-backups.md:1-62`

**Interfaces:**

- Consumes: Verified drill outputs (Task 1) and observed B2 object prefixes/extensions (Task 2)
- Produces: Synchronized `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/backing-services.md`, `docs/infrastructure/overview.md`, and `Accepted` `ADR 0014`

- [ ] **Step 1: Expand `DEPLOYMENT.md` with Automated Backups & Disaster Recovery runbook**

Rename `### Check Migration Status & Backups` (`DEPLOYMENT.md:169`) to `### Check Migration Status, Automated Backups & Disaster Recovery` and document:

1. Backblaze B2 setup (Private bucket, `SSE-B2` enabled, Object Lock disabled, Lifecycle _"Keep only the last version of the file"_, scoped Read & Write Application Key) and Cloudflare R2 drop-in alternative.
2. Verified Dokploy destination settings (`Provider: Other`, `Region: eu-central`, bare `Endpoint: s3.eu-central-003.backblazeb2.com` without `https://`) and the two schedules (`0 3 * * *` DB keeping `30`, `15 3 * * *` uploads keeping `14`, `turnOff: false`, prefixes `dokploy/postgres` and `dokploy/uploads`), plus failure notifications (`databaseBackup` + `volumeBackup`).
3. PostgreSQL restore commands (including `-f docker-compose.prod.yml` on every `docker compose` command, `docker stop <compose_app_container>` on existing stack or `up -d postgres` on fresh host, `gunzip -c ... | pg_restore -U quiz -d be_quiz --clean --if-exists --no-owner --no-privileges`, `run --rm migrate ./node_modules/.bin/prisma migrate status` and `run --rm migrate` if pending).
4. Uploads volume restore commands (`docker compose -p <compose_project> -f docker-compose.prod.yml up --no-start` before `docker run` on fresh stacks, `tar -tf` path check, `find /target -mindepth 1 -delete && tar -xf ... && chown -R 1001:1001 /target`, and post-restore `/auth/login` + `/uploads/<file>` verification), matching the exact archive extension observed in Task 2.

- [ ] **Step 2: Cross-link automated backups in `docs/deployment/overview.md`**

Add a concise subsection under Section 2 (`Model A: Docker Standalone Container & Dokploy`) referencing `DEPLOYMENT.md` (`Check Migration Status, Automated Backups & Disaster Recovery`) and [`ADR 0014`](../adr/0014-automated-dokploy-s3-backups.md), noting `uploads_data` named-volume requirement (`turnOff: false`) and the verified Compose restore drill.

- [ ] **Step 3: Update `docs/infrastructure/backing-services.md` & `docs/infrastructure/overview.md` coverage, egress & status**

In `docs/infrastructure/backing-services.md` Section 2.1 (`Local Volume Storage`), note automated daily off-site backups via Dokploy (`ADR 0014`) for both PostgreSQL and `/app/public/uploads`. In Section 4 (`External Integrations (Egress)`), add a row for **Off-Site Backups (Dokploy Host → S3)** (`s3.<region>.backblazeb2.com` / `*.r2.cloudflarestorage.com`, Optional — Dokploy host backup destination). In `docs/infrastructure/overview.md`, update the S3 connector label from `backup jobs pending (#E.2)` to reflect the active daily schedules.

- [ ] **Step 4: Promote `docs/adr/0014-automated-dokploy-s3-backups.md` to `Accepted`**

Change `**Status:** Proposed` to `**Status:** Accepted` and update `## Validation & Confirmation` with the exact verified outcomes from Task 1 (drill row counts, `prisma migrate status`, `/uploads/*.png` HTTP `200`, `UID 1001` write check) and Task 2 (live B2 schedules and smoke backup verification).

---

### Task 4: Quality Gates & Release Documentation Closeout

**Files:**

- Modify: `docs/roadmap.md`
- Modify: `CHANGELOG.md`
- Create/Update: `docs/superpowers/feedback/archive-v2.11.0-completed.md` (or release archive per `documenting-feature-release`)

**Interfaces:**

- Consumes: All changes from Tasks 1–3
- Produces: Clean `npm run check:all` pass and synced release documentation (`documenting-feature-release`)

- [ ] **Step 1: Run full repository static, test, formatting, and secret-scan gates**

Run: `npm run check:all`
Expected: `typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` all exit `0`.

- [ ] **Step 2: Dispatch fresh-context implementation review before closeout**

Dispatch a fresh-context `general` subagent to verify all updated docs (`DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/backing-services.md`, `docs/infrastructure/overview.md`, `docs/adr/0014-automated-dokploy-s3-backups.md`, `docs/superpowers/specs/2026-12-06-automated-backups-design.md`) and empirical drill/Dokploy evidence against repository invariants.

- [ ] **Step 3: Complete `documenting-feature-release` checklist**

Invoke the `documenting-feature-release` skill, archive `#E.2` from `docs/roadmap.md` (re-numbering remaining ranks contiguously `1..N`), add release entry to `CHANGELOG.md`, and archive completion notes in `docs/superpowers/feedback/`. Ask user explicitly before any `git commit` or annotated Git tag.
