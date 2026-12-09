# Archive: v2.11.0 Completed Automated Off-Site Backups & Restore Verification

- **Release Version:** `v2.11.0`
- **Release Date:** 2026-12-09
- **Focus:** Automated PostgreSQL & Uploads Backups + Disaster Recovery Verification (`#E.2`) and `ADR 0014`

---

## Completed Items

### #E.2 Automated PostgreSQL & Uploads Backup (+ Restore Verification)

- **Original Backlog Item:** Section E, Item 2 (`#E.2`)
- **Status:** Completed in `v2.11.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-06-automated-backups-design.md`](../specs/2026-12-06-automated-backups-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-09-automated-backups.md`](../plans/2026-12-09-automated-backups.md)
  - ADR: [`docs/adr/0014-automated-dokploy-s3-backups.md`](../../adr/0014-automated-dokploy-s3-backups.md) (`Accepted`)
- **Changes Delivered:**
  - **Off-Site S3 Target & Retention Safeguards:** Configured Backblaze B2 (`be-quiz-backups-mb` in `eu-central`, `SSE-B2` enabled, Object Lock disabled, single-version lifecycle) via Dokploy destination `backblaze-b2-be-quiz` (`KHHv7KfIJHAzrP3xx-YQG`), leaving `restic/` clean for any future deduplicated sidecar upgrade.
  - **Automated Dokploy Schedules:**
    - PostgreSQL (`Lc99t5NKXI_0xi8Am4f_o`): daily `0 3 * * *`, `be_quiz` / `quiz`, prefix `dokploy/postgres`, `keepLatestCount: 30`.
    - Uploads Volume (`GlOb4pu-puOY2JsPro5KE`): daily `15 3 * * *`, `be-quiz-8c0dsm_uploads_data`, prefix `dokploy/uploads`, `keepLatestCount: 14`, `turnOff: false`.
  - **Backup Failure Alerting:** Configured `Resend Backup Alerts` (`JfcLx9npdrcilK4c5qm0a`) on Dokploy using verified subdomain `notify.marcbogaerts.be` (`alerts@notify.marcbogaerts.be`) with both `databaseBackup: true` and `volumeBackup: true`.
  - **Empirical Verification (Local Drill + Live Smoke Backups):**
    - Verified isolated `docker-compose.prod.yml` backup/restore drill (`down -v`, `up --no-start`, `gunzip | pg_restore`, `find /target -mindepth 1 -delete && tar -xf ... && chown -R 1001:1001 /target`, `prisma migrate status`, `1|1` `Member`/`Quiz` counts, HTTP `200` on `/uploads/drill-flyer.png` and `/uploads/feedback/drill-shot.png`, and `UID 1001` write/delete checks).
    - Verified live B2 uploads at `be-quiz-8c0dsm_postgres/dokploy/postgres/2026-12-09T12-57-36-407Z.sql.gz` (`17,818` bytes) and `be-quiz-8c0dsm_app/dokploy/uploads/be-quiz-8c0dsm_uploads_data-2026-12-09T12-35-43-592Z.tar` (`2,734,080` bytes).
  - **Operational & Disaster Recovery Docs:** Updated `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/overview.md`, and `docs/infrastructure/backing-services.md` (including backup-failure notification setup with both `databaseBackup` and `volumeBackup` flags).
