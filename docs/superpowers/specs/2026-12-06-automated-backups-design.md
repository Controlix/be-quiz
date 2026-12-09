# Design Specification: Automated PostgreSQL & Uploads Backups (`#E.2`)

**Date:** 2026-12-06  
**Topic:** Infrastructure, Disaster Recovery & Backups (`#E.2`)  
**Roadmap Item:** `#E.2` (`docs/roadmap.md`)  
**Related ADR:** [`ADR 0014: Automated Dokploy S3 Backups & Restore Verification Architecture`](../../adr/0014-automated-dokploy-s3-backups.md) (`Proposed`)  
**Status:** Approved

---

## 1. Intent & Purpose

Protect **be-quiz**'s self-hosted production state on Dokploy (`ADR 0010`)—both the PostgreSQL 17 database (`be_quiz` in `postgres_data`) and local uploaded assets (`uploads_data` mounted at `/app/public/uploads` for quiz flyers and feedback screenshots)—against VPS disk failure, accidental deletion, or destructive vandalism.

While `v2.10.0` (`#C.6` / `ADR 0013`) provides preventive anti-abuse and rate-limiting guardrails, **`#E.2` establishes automated off-site backups and a verified restore procedure** so the full production stack can be recovered reliably onto the same VPS or a fresh host.

---

## 2. Goals, Non-Goals & Anti-Goals

### 2.1 Goals

1. **Automated Off-Site Backups (`$0/month`):** Schedule daily off-site backups for both PostgreSQL (`be_quiz`) and `/app/public/uploads` (`be-quiz-8c0dsm_uploads_data`) using **Dokploy-native scheduled backups** targeting an S3-compatible bucket (**Backblaze B2** as selected primary target; **Cloudflare R2** as drop-in S3 alternative), staying well within the 10 GB free tier.
2. **24-Hour Recovery Point Objective (RPO) & Bounded Retention:**
   - **Database:** Daily at `03:00` (`0 3 * * *`), retaining the latest **30** dumps (`keepLatestCount: 30`).
   - **Uploads Volume:** Daily at `03:15` (`15 3 * * *`), retaining the latest **14** archives (`keepLatestCount: 14`) with zero container downtime (`turnOff: false`).
3. **Optional Failure Alerting:** Document and optionally wire a Dokploy notification channel (Email/Resend, Discord, or Slack) for backup failures.
4. **Accurate, Tested Restore Runbook:** Document step-by-step setup and disaster-recovery restore commands in `DEPLOYMENT.md` and `docs/deployment/overview.md`, and empirically verify an end-to-end DB + uploads restore drill against an isolated Docker Compose test stack (including `UID/GID 1001:1001` ownership preservation and `/uploads/...` HTTP `200` verification).
5. **Zero-Lock-In Upgrade Path:** Keep `docker-compose.prod.yml` and app code untouched now while structuring S3 prefixes (`dokploy/...`) so migrating later to a deduplicated/encrypted Compose sidecar (`restic`) uses the exact same bucket under a separate prefix (`restic/...`).

### 2.2 Non-Goals

- Adding a `restic` or `rclone` backup container to `docker-compose.prod.yml` right now (Option 2 remains a future upgrade path if `uploads_data` grows large enough to benefit from deduplication or client-side encryption is later required).
- Changing `prisma/schema.prisma`, Next.js application code, or Vercel Preview workflows.
- Storing or committing S3 credentials or bucket secrets in Git.

### 2.3 Anti-Goals

- **Never commit S3 credentials (`accessKey`, `secretAccessKey`, endpoints with tokens)** to `.env*`, `docker-compose.prod.yml`, or Markdown docs (`secretlint` / `Gitleaks` must remain clean).
- **Never assume `psql` restores Dokploy `.sql.gz` backups:** Dokploy runs `pg_dump -Fc --no-acl --no-owner ... | gzip`, producing a gzipped custom-format archive that requires `gunzip` piped to `pg_restore` (or Dokploy's UI Restore button), not `psql`.
- **Never restore `/app/public/uploads` as `root` without `chown -R 1001:1001`:** `runner` executes as `nextjs:nodejs` (`1001:1001` per `ADR 0010`); wrong ownership breaks new uploads and `ADR 0007` orphan pruning with `EACCES`.
- **Never configure read/write-only S3 keys lacking delete permission (or leave Backblaze B2 Object Lock / multi-version retention active):** Dokploy retention pruning (`keepLatestCount`) requires `s3:DeleteObject` (Read & Write / Delete) on the target bucket, and Backblaze B2 buckets MUST have Object Lock disabled and Lifecycle configured to **"Keep only the last version of the file"** so pruned snapshots actually free space instead of accumulating hidden versions.
- **Never write synthetic source-scraping unit tests on Markdown or Compose YAML files** (`ADR 0011`).

---

## 3. Approaches Considered

| Approach                                                                                      | Summary                                                                                                                                                               | Trade-offs                                                                                                                                                                                                                                                                                             | Decision                  |
| :-------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------ |
| **1. Dokploy-Native Scheduled Backups → Backblaze B2 / Cloudflare R2**                        | Use Dokploy's built-in Compose PostgreSQL backup (`backupType: "compose"`) and Compose Volume backup (`serviceType: "compose"`) pointing at a Dokploy S3 destination. | Zero Compose/app code changes, built-in UI trigger/restore & alerts, `$0/mo` within 10 GB free tier. Uploads full snapshots daily regardless of diff (currently ~49.6 MB Postgres volume / `<1 MB` compressed dump + `2.7 MB` uploads = `~50–70 MB` total); schedules live in Dokploy rather than Git. | **Selected**              |
| **2. Change-Aware Compose Backup Sidecar (`restic` / `rclone` in `docker-compose.prod.yml`)** | Add a dedicated backup container in Git that deduplicates snapshots and skips unchanged days with client-side encryption.                                             | `0` duplicate bytes on quiet days, client-side encryption, and Git-tracked config; adds another container, `RESTIC_PASSWORD` key-loss risk, extra env secrets, and no Dokploy Backups UI/alerts.                                                                                                       | **Deferred Upgrade Path** |
| **3. VPS Host Cron + `restic` Script**                                                        | Run `docker exec pg_dump` + volume snapshot directly from VPS host `cron` / `systemd`.                                                                                | Deduplicated/encrypted snapshots, but lives outside both Git and Dokploy's dashboard and complicates remote inspection/triggers.                                                                                                                                                                       | **Rejected**              |

**Why Approach 1 fits best now:** Current production volumes are small (`49.6 MB` raw Postgres volume, `2.7 MB` uploads volume), so 30 daily DB dumps + 14 daily upload archives consume well under `1%` of R2/B2's 10 GB free tier at `$0/month`, with zero extra containers to maintain and a clean, prefix-isolated upgrade path to Approach 2 whenever needed.

---

## 4. Detailed Design

### 4.1 S3 Storage Target (Backblaze B2 Primary / Cloudflare R2 Alternative)

- **Selected Target — Backblaze B2:**
  - `10 GB` free storage with no credit card required upfront, and free egress up to `3×` average stored data per month (`~100 MB` stored = plenty of restore headroom at `$0/month`).
  - Create one **Private** bucket (e.g., `be-quiz-backups-<suffix>`, globally unique in B2) with **Default Encryption (`SSE-B2`) enabled**, **Object Lock disabled**, and **Lifecycle Settings** set to **"Keep only the last version of the file"** (so deleted expired backups do not remain as hidden billable versions).
  - Create one scoped **Application Key** restricted to that single bucket with **Read and Write** access (includes delete permissions for `keepLatestCount` retention pruning).
  - Dokploy S3 Destination fields for Backblaze B2 _(verified against live Dokploy destination `backblaze-b2-be-quiz`)_:
    - **Name:** `backblaze-b2-be-quiz`
    - **Provider:** `Other` _(S3-compatible mode in Dokploy)_
    - **Bucket:** `<your-b2-bucket-name>` _(e.g., `be-quiz-backups-mb`)_
    - **Region:** `<b2-region-slug>` _(e.g., `eu-central`, or the region slug shown for your B2 cluster)_
    - **Endpoint:** `s3.<b2-endpoint-region>.backblazeb2.com` _(e.g., `s3.eu-central-003.backblazeb2.com` — bare hostname without `https://`)_
    - **Access Key / Secret Access Key:** B2 `keyID` / `applicationKey`
- **Drop-In Alternative — Cloudflare R2:**
  - `10 GB/month` free storage, `1M` free Class-A writes/month (`~60` scheduled uploads/month used), and **`$0` egress** on restores (requires a payment method on file to activate).
  - Create one private bucket (`be-quiz-backups`) and a scoped R2 API Token with **Object Read & Write** permissions restricted to that bucket, using `Region: auto` and `Endpoint: https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com`.
- **Key Prefix Separation (Future-Proofing):**
  - Store Dokploy-managed backups under `dokploy/postgres/` and `dokploy/uploads/`, leaving `restic/` clean if Approach 2 is adopted later in the same bucket.

### 4.2 Dokploy Scheduled Backup Configuration (`be-quiz-8c0dsm`)

From inspecting the live Dokploy project (`be-quiz`, `composeId: "6uIMpOfqqhN8FLOneUexK"`, `appName: "be-quiz-8c0dsm"`), two scheduled jobs cover 100% of persistent state:

1. **PostgreSQL Compose Backup (`backup-create`):**
   - `destinationId`: `"KHHv7KfIJHAzrP3xx-YQG"` _(live `backblaze-b2-be-quiz` destination)_
   - `backupType`: `"compose"`
   - `composeId`: `"6uIMpOfqqhN8FLOneUexK"`
   - `serviceName`: `"postgres"`
   - `databaseType`: `"postgres"`
   - `database`: `"be_quiz"` _(matches `POSTGRES_DB` default in `docker-compose.prod.yml`)_
   - `schedule`: `"0 3 * * *"` _(daily at 03:00)_
   - `prefix`: `"dokploy/postgres"` _(confirm during live smoke run whether Dokploy inserts the separator `/` automatically)_
   - `keepLatestCount`: `30`
   - `enabled`: `true`

2. **Uploads Volume Backup (`volumeBackups-create`):**
   - `destinationId`: `"KHHv7KfIJHAzrP3xx-YQG"` _(live `backblaze-b2-be-quiz` destination)_
   - `serviceType`: `"compose"`
   - `composeId`: `"6uIMpOfqqhN8FLOneUexK"`
   - `serviceName`: `"app"`
   - `appName`: `"be-quiz-8c0dsm"`
   - `volumeName`: `"be-quiz-8c0dsm_uploads_data"` _(verified via `dockerVolume-getVolumes`; Compose named volume required because bind mounts are unsupported by Dokploy volume backups)_
   - `name`: `"be-quiz-uploads-daily"`
   - `cronExpression`: `"15 3 * * *"` _(daily at 03:15, staggered 15 min after DB backup)_
   - `prefix`: `"dokploy/uploads"`
   - `keepLatestCount`: `14`
   - `turnOff`: `false` _(keeps `app` online; uploaded flyers and feedback screenshots are written once with unique filenames and never modified in-place, so live archiving avoids downtime safely)_
   - `enabled`: `true`

3. **Failure Notifications (Optional, Recommended):**
   - Configure at least one Dokploy notification channel (Email/Resend, Discord, or Slack) with **both** `databaseBackup: true` and `volumeBackup: true` enabled so silent S3 credential expiration or disk errors surface immediately for either backup job.

### 4.3 Disaster Recovery & Restore Runbook (`DEPLOYMENT.md` & `docs/deployment/overview.md`)

Document both Dokploy UI restore and explicit CLI recovery commands (essential when recovering onto a brand-new VPS):

1. **PostgreSQL Restore (from Dokploy `.sql.gz` custom-format archive):**
   - **Pre-condition:** On an existing stack, stop `app` first (`docker stop <compose_app_container>`) so active Prisma connections do not conflict with `--clean --if-exists`. On a brand-new VPS or freshly recreated volumes, bring up only `postgres` first (`docker compose -p <compose_project> -f docker-compose.prod.yml up -d postgres`) and wait for it to report healthy before restoring.
   - **Restore command** _(substitute custom `POSTGRES_USER` / `POSTGRES_DB` if overridden in Dokploy's environment)_**:**
     ```bash
     gunzip -c be_quiz-backup.sql.gz | docker exec -i <compose_postgres_container> \
       pg_restore -U quiz -d be_quiz --clean --if-exists --no-owner --no-privileges
     ```
   - **Post-restore migration & verification:**
     - Run `docker compose -p <compose_project> run --rm migrate ./node_modules/.bin/prisma migrate status` to check `_prisma_migrations`. If the backup came from an older schema revision than the current image and pending migrations are reported, run `docker compose -p <compose_project> run --rm migrate` before starting `app`.
     - Query core table counts (`Quiz`, `Member`, `Rsvp`, `Feedback`).
2. **Uploads Volume Restore (from Dokploy `.tar` archive):**
   - **Dokploy UI nuance:** Dokploy's built-in volume restore requires stopping containers attached to the volume (`app`) and removing the existing `uploads_data` volume before restoring.
   - **Fresh-VPS / Compose v2 Pre-Condition:** On a brand-new host or after `docker compose down -v`, pre-create the Compose-labeled `uploads_data` volume with `docker compose -p <compose_project> -f docker-compose.prod.yml up --no-start` **before** running `docker run -v <compose_project>_uploads_data:/target ...`; otherwise Docker creates an unlabeled volume that triggers Compose v2 ownership warnings/errors.
   - **Manual / Fresh-VPS CLI restore (preserving `1001:1001` ownership, clearing hidden dotfiles cleanly, and avoiding `/app/public/uploads/uploads` nesting):**
     ```bash
     docker run --rm \
       -v <compose_project>_uploads_data:/target \
       -v "$PWD":/backup:ro \
       alpine:3.21 sh -c 'find /target -mindepth 1 -delete && tar -xf /backup/uploads-backup.tar -C /target && chown -R 1001:1001 /target'
     ```
     _(Note: verify archive internal path layout with `tar -tf uploads-backup.tar | head` first so files extract directly into `/target/` rather than a nested subfolder; strip leading directory components with `--strip-components=N` if the archive wraps files in a parent directory. If `app` was stopped via `docker stop` rather than rebuilt, always run `docker compose ... run --rm migrate` before `docker start`.)_
   - **Post-restore verification:** Start `app` and confirm `GET /auth/login` returns `200` and an existing flyer `/uploads/<file>` returns `200`.

### 4.4 Documentation & Roadmap Sync

Update:

- `DEPLOYMENT.md`: Expand and rename **Routine Operations & Maintenance → Check Migration Status & Backups** (into **Check Migration Status, Automated Backups & Disaster Recovery**) with the Backblaze B2 / Cloudflare R2 setup, Dokploy destination/schedule defaults, failure alerting notes, DB + volume restore commands, and restore checklist.
- `docs/deployment/overview.md`: Cross-link the automated backup architecture and restore drill notes under Docker/Dokploy operations.
- `docs/infrastructure/backing-services.md`: Note off-site backup coverage for PostgreSQL and `/app/public/uploads`, and add the Dokploy S3 backup egress host (`s3.<region>.backblazeb2.com` / `*.r2.cloudflarestorage.com`) to the external egress table (`docs/infrastructure/overview.md`: mark `#E.2` backup jobs as active).
- `docs/roadmap.md`: Link `#E.2` to this spec while in progress, and archive upon completion/release via `documenting-feature-release`.

### 4.5 Future Migration Path to Option 2 (`restic` / Deduplicated Sidecar)

If `/app/public/uploads` grows substantially or client-side encryption becomes desirable:

1. Add the backup sidecar service to `docker-compose.prod.yml` pointing to the **same R2/B2 bucket** under prefix `restic/`.
2. Run initial snapshots and verify a sidecar restore drill.
3. Disable/remove Dokploy's `dokploy/postgres/` and `dokploy/uploads/` schedules and prune old prefixes after the retention overlap window passes.

---

## 5. ADR Compliance Check

| Accepted ADR | Relevance & Compliance Verification                                                                                                                                              | Action Needed                                              |
| :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------- |
| **ADR 0004** | No new npm dependencies or secret literals introduced; `npm run scan:secrets` & `npm run format:check` remain green.                                                             | None                                                       |
| **ADR 0007** | Restored `/app/public/uploads` files preserve `1001:1001` ownership so opportunistic 24h storage pruning continues working without `EACCES`.                                     | None                                                       |
| **ADR 0009** | `pg_restore` preserves `_prisma_migrations` and restore verification runs `./node_modules/.bin/prisma migrate status`.                                                           | None                                                       |
| **ADR 0010** | Uses Dokploy Compose named volumes (`postgres_data`, `uploads_data`) and keeps `runner` minimal (`node server.js`, `UID 1001`); no `BLOB_READ_WRITE_TOKEN` needed.               | None                                                       |
| **ADR 0011** | No `jsdom`, no synthetic regex/YAML/Markdown tests; empirical verification uses real Docker Compose container execution.                                                         | None                                                       |
| **ADR 0013** | Provides post-incident recovery complementing `v2.10.0` preventive anti-abuse rate limiting.                                                                                     | None                                                       |
| **ADR 0014** | Formalizes Dokploy-native S3 backups (`dokploy/postgres/`, `dokploy/uploads/`), named-volume & `turnOff: false` invariants, restore verification, and the Option 2 upgrade path. | Proposed (`docs/adr/0014-automated-dokploy-s3-backups.md`) |

**New-ADR Trigger Evaluation:**

- _(a) New backing service:_ Introduces off-site S3-compatible object storage (Cloudflare R2 / Backblaze B2) for disaster recovery.
- _(b) New operational/deployment invariants:_ Establishes named-volume persistence for `uploads_data` (no bind mounts), write-once asset immutability for `turnOff: false`, S3 delete-scoped tokens for `keepLatestCount`, `gunzip | pg_restore`, and `1001:1001` restore ownership.
- _(c) Persistent multi-option trade-off:_ Records why Dokploy-native backups were chosen now over a Git-managed `restic` Compose sidecar, with `dokploy/` vs. `restic/` prefix isolation so a future ADR can supersede it cleanly.

**Conclusion:** Fully compliant with all accepted ADRs (`0001`–`0013`); **new [`ADR 0014`](../../adr/0014-automated-dokploy-s3-backups.md) created (`Proposed`)** and marked `Accepted` upon `#E.2` verification.

---

## 6. Left to the Implementation Plan

- Document exact Backblaze B2 / Cloudflare R2 setup, Dokploy destination/schedule values, optional Dokploy failure notification channel setup, and DB + volume restore steps in `DEPLOYMENT.md`, `docs/deployment/overview.md`, and `docs/infrastructure/backing-services.md` (and update `docs/infrastructure/overview.md` topology status).
- Execute an isolated local Docker Compose restore verification drill proving both `gunzip | pg_restore` and `tar` volume restore (`1001:1001` ownership + `/uploads/...` HTTP `200`).
- Optionally wire the live Dokploy S3 destination, backup schedules, failure notification channel (if desired), and test backup once the operator creates and provides the R2/B2 bucket credentials (never committed to Git).
- Complete `documenting-feature-release` checklist on completion.

---

## 7. Review Focus & Verification Strategy (Traceability)

1. **Isolated End-to-End Restore Drill (Docker Compose):**
   - Pass `--env-file /dev/null` on **every** `docker compose -p be-quiz-backup-drill -f docker-compose.prod.yml` command so local `.env` overrides never leak `POSTGRES_*` or `UPLOADS_SOURCE`.
   - Boot an isolated test Compose stack: `docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml up -d`.
   - Seed a test parent `Member` + `Quiz` row (including required `updatedAt` timestamp to satisfy `Quiz` schema) and write sample valid image files (e.g., `drill-flyer.png` and `feedback/drill-shot.png`, matching allowed extensions `.jpg`/`.jpeg`/`.png`/`.webp` in `src/app/uploads/[...path]/route.ts`) into `/app/public/uploads` owned by `1001:1001`.
   - Produce backup artifacts matching Dokploy's exact commands: `pg_dump -Fc --no-acl --no-owner -U quiz -d be_quiz | gzip` and `tar -cf` from the volume root (`-C /source .`).
   - Bring down and remove the test stack volumes (`docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml down -v`), pre-create Compose-labeled volumes (`up --no-start`), bring up `postgres` (`up -d postgres`, wait healthy), execute the documented restore commands from `DEPLOYMENT.md` (`gunzip | pg_restore` and `find /target -mindepth 1 -delete && tar -xf ... && chown -R 1001:1001 /target`), run `migrate` (`run --rm migrate ./node_modules/.bin/prisma migrate status` and apply if pending), start `app` (`up -d`), and verify:
     - DB row counts (`Member`, `Quiz`) match pre-backup counts.
     - Inside `app` (since `docker-compose.prod.yml` uses `expose: ["3000"]` without host `ports:`), `docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml exec app node -e "Promise.all(['/uploads/drill-flyer.png','/uploads/feedback/drill-shot.png'].map(p=>fetch('http://127.0.0.1:3000'+p).then(r=>r.ok))).then(ok=>process.exit(ok.every(Boolean)?0:1))"` exits `0`, and `/app/public/uploads` remains writable by `UID 1001`.
   - Tear down the isolated stack (`down -v`) cleanly afterward.
2. **Live Dokploy Smoke Check & Optional Alerting:**
   - Using the verified `backblaze-b2-be-quiz` destination (`KHHv7KfIJHAzrP3xx-YQG`), configure DB + volume backup schedules (`backup-create`, `volumeBackups-create`), optionally attach a failure notification (`notification-create*` with `databaseBackup: true` and `volumeBackup: true`), and trigger one manual DB + one manual volume backup (`backup-manualBackupCompose`, `volumeBackups-runManually`) to confirm objects appear under `dokploy/postgres/` and `dokploy/uploads/` in B2 (verifying exact `prefix` slash handling and `.tar`/`.tar.gz` filename format).
3. **Repository Quality Gates:**
   - Run `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) to confirm docs updates introduce zero formatting or secret-scan issues.
