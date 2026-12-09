# ADR 0014: Automated Dokploy S3 Backups & Restore Verification Architecture

**Date:** 2026-12-06  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

Following the migration to self-hosted Dokploy Compose (`ADR 0010`), both persistent production stores—the PostgreSQL 17 database (`be_quiz` in `postgres_data`, currently ~`49.6 MB`) and local user-uploaded assets (`uploads_data` mounted at `/app/public/uploads`, currently ~`2.7 MB`)—reside on a single VPS with only manual `pg_dump` commands documented in `DEPLOYMENT.md`.

While `v2.10.0` (`ADR 0013`) mitigates online PIN brute-forcing and flooding, a VPS disk failure, accidental deletion, or destructive change still risks permanent data or flyer loss. We need an automated off-site backup and verified disaster-recovery architecture tailored to our current scale (`$0/month` budget, minimal operational overhead) without blocking a future move to deduplicated, client-side-encrypted backups if `/app/public/uploads` grows substantially.

## Decision Drivers

- **Zero Monthly Infrastructure Cost & Minimal Complexity:** Keep hosting free (`$0/month`) within S3 10 GB free tiers without adding extra long-running containers or custom cron plumbing to `docker-compose.prod.yml` while volumes remain small.
- **Full Stack Coverage (24h RPO):** Protect both PostgreSQL (`be_quiz`) and uploaded assets (`/app/public/uploads`) on an automated daily schedule with bounded retention.
- **Verified Recoverability:** Document exact DB and volume restore procedures (including non-root `1001:1001` ownership and Prisma migration status verification) and validate them empirically in an isolated Docker Compose drill.
- **Zero-Lock-In Upgrade Path:** Keep backup formats and S3 key prefixes decoupled so switching later to a Git-managed `restic`/`rclone` Compose sidecar requires zero application or schema changes.

## Considered Options

1. **Option 1: Dokploy-Native Scheduled Backups → Backblaze B2 / Cloudflare R2 (Selected)**
   - _Pros:_ Zero changes to `docker-compose.prod.yml` or `Dockerfile`, built-in Dokploy UI triggers/file inspection/failure notifications, `$0/month` within B2/R2's 10 GB free tier (`<100 MB` total at current sizes with `30` daily DB dumps + `14` daily upload archives, no card required upfront on B2 and free egress up to `3×` stored data/month).
   - _Cons:_ Uploads full snapshots daily regardless of whether data changed, relies on S3 server-side encryption rather than client-side `restic` encryption, and stores backup schedule state in Dokploy rather than Git.
2. **Option 2: Change-Aware Compose Backup Sidecar (`restic` / `rclone` in `docker-compose.prod.yml`)**
   - _Pros:_ Deduplicates unchanged files (`0` duplicate bytes on quiet days), provides client-side encryption, and keeps schedules version-controlled in Git.
   - _Cons:_ Adds a fourth container and extra S3/`RESTIC_PASSWORD` secrets to `docker-compose.prod.yml`, requires safeguarding the encryption key against permanent backup loss, and lacks Dokploy's built-in Backups UI and failure alerts.
3. **Option 3: VPS Host `cron` / `systemd` Script (`restic` or `rsync`)**
   - _Pros:_ Deduplicated/encrypted host-level snapshots.
   - _Cons:_ Lives outside both Git and Dokploy's UI, increasing maintenance friction on VPS rebuilds.

## Decision Outcome

We chose **Option 1 (Dokploy-Native Scheduled Backups → Backblaze B2 / Cloudflare R2)** because current production volumes (`~50 MB` Postgres data directory, `2.7 MB` uploads) fit comfortably inside 10 GB free tiers with full daily snapshots, giving immediate off-site protection, built-in Dokploy UI/alerting, and zero Compose maintenance—while keeping S3 prefixes cleanly separated for a seamless future upgrade to Option 2.

### Key Architectural & Operational Invariants Established

1. **Named Volume Requirement for Uploads:** `uploads_data` in `docker-compose.prod.yml` MUST remain a Compose **named volume** (never a host bind mount), because Dokploy volume backups only support Docker named volumes.
2. **Write-Once Asset Immutability (`turnOff: false`):** Zero-downtime live archiving of `/app/public/uploads` relies on `src/lib/storage.ts` and `src/lib/feedbackStorage.ts` writing unique UUID-named files once without in-place mutation.
3. **Bucket Prefix Isolation & Scoped Delete Permission:** Dokploy backups MUST write under `dokploy/postgres/` and `dokploy/uploads/` (reserving `restic/` for any future Option 2 migration), and the S3 API token MUST include object delete permission (with Backblaze B2 Object Lock disabled and Lifecycle set to "Keep only the last version of the file") so `keepLatestCount` retention pruning reclaims space cleanly.
4. **Dokploy Archive Format & Non-Root Restore Ownership:** PostgreSQL restores from Dokploy `.sql.gz` files MUST use `gunzip` piped to `pg_restore` (not `psql`) with `app` stopped, followed by `prisma migrate status` (and `docker compose run --rm migrate` if pending). On fresh stacks or after `down -v`, pre-create Compose-labeled volumes (`docker compose ... up --no-start`) before restoring `uploads_data`; volume restores MUST wipe dotfiles safely (`find /target -mindepth 1 -delete`), avoid nested `/app/public/uploads/uploads/` paths, and enforce `chown -R 1001:1001` (`ADR 0007`, `ADR 0010`).

## Consequences

- **Positive:**
  - Both PostgreSQL and `/app/public/uploads` receive automated daily off-site backups (`03:00` DB keeping `30`, `03:15` uploads keeping `14`) at `$0/month`.
  - `docker-compose.prod.yml` and `Dockerfile` remain minimal and unchanged.
  - Future migration to Option 2 (`restic` sidecar) is non-breaking: deploy the sidecar under `restic/` in the same R2/B2 bucket, verify restores, then retire the `dokploy/` schedules (superseding this ADR).
- **Negative / Trade-offs:**
  - Backup schedule metadata lives in Dokploy configuration rather than Git, requiring documentation sync in `DEPLOYMENT.md`.
  - If `/app/public/uploads` grows substantially (hundreds of MBs/GBs), full daily `.tar` snapshots will eventually motivate superseding this ADR with Option 2 (`restic`).
- **Invariants Introduced:**
  - All production restore runbooks and disaster-recovery drills MUST test both `gunzip | pg_restore` + `prisma migrate status` and `tar` volume restoration with `1001:1001` ownership verification.

## Validation & Confirmation

- Validated on 2026-12-09 during `#E.2` implementation via:
  - **Isolated end-to-end Docker Compose restore drill** (`docker compose --env-file /dev/null -p be-quiz-backup-drill -f docker-compose.prod.yml`): produced `pg_dump -Fc --no-acl --no-owner -U quiz -d be_quiz | gzip` and root-relative `tar -cf` archives, wiped volumes (`down -v`), pre-created Compose-labeled volumes (`up --no-start`), restored both DB and uploads (`chown -R 1001:1001`), confirmed `prisma migrate status` (`Database schema is up to date!`), verified `Member`/`Quiz` row-count parity (`1|1`), HTTP `200` on `/uploads/drill-flyer.png` and `/uploads/feedback/drill-shot.png`, and `UID 1001` write/delete checks under `/app/public/uploads` and `/app/public/uploads/feedback`.
  - **Live Dokploy & Backblaze B2 smoke verification** (`backblaze-b2-be-quiz`, destination `KHHv7KfIJHAzrP3xx-YQG`): configured daily schedules (`0 3 * * *` DB keeping `30`, `15 3 * * *` uploads keeping `14`, `turnOff: false`), wired `Resend Backup Alerts` (`JfcLx9npdrcilK4c5qm0a`, `alerts@notify.marcbogaerts.be`) with `databaseBackup: true` and `volumeBackup: true`, and verified manual uploads in B2 at `be-quiz-8c0dsm_postgres/dokploy/postgres/2026-12-09T12-57-36-407Z.sql.gz` (`17,818` bytes) and `be-quiz-8c0dsm_app/dokploy/uploads/be-quiz-8c0dsm_uploads_data-2026-12-09T12-35-43-592Z.tar` (`2,734,080` bytes).
  - Repository static/security gates (`npm run check:all`, confirming `typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` pass cleanly).
  - Full design specification tracked in [`docs/superpowers/specs/2026-12-06-automated-backups-design.md`](../superpowers/specs/2026-12-06-automated-backups-design.md).
