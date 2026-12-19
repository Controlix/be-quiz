# ADR 0016: Externalize User Feedback Persistence and Alerts to Self-Hosted PocketBase

**Date:** 2026-12-15  
**Status:** Accepted  
**Deciders:** Marc

---

## Context & Problem Statement

**be-quiz** currently captures user bug reports, ideas, and questions through `FeedbackWidget.tsx` (`submitFeedbackAction`), stores them inside the quiz team's PostgreSQL database (`Feedback` table in `prisma/schema.prisma`), writes attached screenshots to the application's upload volume (`public/uploads/feedback/` or Vercel Blob via `src/lib/feedbackStorage.ts`), and exposes triage controls at `/admin/feedback`.

Operational experience and architectural review (`#F.4`) surfaced three tensions with this design:

1. **Role & Responsibility Mismatch (`ADR 0008`):** Regular `ADMIN` members are active playing teammates ("Team Captains") who manage lineups, member PINs, and team settings—not technical operators. They do not proactively monitor `/admin/feedback` and should not see technical browser diagnostics (`userAgent`, `pageUrl`) or device screenshots.
2. **Quiz Domain vs. Maintenance Boundary (`ADR 0002`, `ADR 0012`):** Developer feedback, diagnostic screenshots, and maintainer alerting are application-ops concerns rather than quiz coordination domain concepts. Keeping `Feedback` in the quiz database couples developer telemetry to team backups and schema migrations, and does not scale cleanly if multiple isolated team stacks are deployed per `ADR 0012`. Similarly, `be-quiz`'s in-process `domainEvents` bus (`src/lib/events/`) exists strictly for quiz domain events and should not be burdened with maintenance email pub/sub, nor should `be-quiz` hold write-capable SQL credentials to a shared maintenance database.
3. **Mobile-First Capture & Zero-Cost Hosting (`ADR 0010`, `ADR 0014`):** Quiz players primarily use mobile phones (`FeedbackWidget.tsx` provides tailored Dutch `Bug` / `Idee` / `Vraag` categories, automatic `html2canvas-pro` viewport snapshots on mobile and desktop, and phone gallery uploads), and hosting must remain `$0/month` on the existing Hostinger/Dokploy VPS with off-site Backblaze B2 backups.

We need an architecture that moves feedback storage, screenshot hosting, maintainer triage, and Resend email alerts completely outside **be-quiz**'s quiz database, quiz event bus, and Team Admin hub—while giving **be-quiz** only append-only submission capability.

## Decision Drivers

- **Zero Maintenance DB Access in `be-quiz`:** Remove feedback tables and SQL credentials from `be-quiz`; ensure the quiz app can never read, list, modify, or delete persisted feedback records.
- **Keep Quiz Domain & Event Bus Pure (`ADR 0002`):** Do not emit maintenance alert events on `be-quiz`'s quiz `domainEvents` bus and do not store Resend credentials inside the quiz app.
- **Alert on Maintenance Persistence:** Trigger immediate Resend email notifications directly when a feedback record is persisted in the maintenance store.
- **Preserve Mobile-Friendly Dutch UX & Anti-Abuse Controls (`ADR 0013`):** Keep `FeedbackWidget.tsx` (Dutch UI, mobile `html2canvas-pro` snapshots, mobile file upload) and `be-quiz`'s server-side rate limiting (`feedback_member`, `feedback_ip`) and magic-byte image validation (`detectImageMimeType`).
- **Maintainer-Only Triage Without Granular RBAC (`ADR 0008`):** Provide a dedicated maintainer-only inspection UI without introducing `MAINTAINER` roles or granular permission tables into `be-quiz`.
- **$0/Month Self-Hosted Footprint & Backup Parity (`ADR 0010`, `ADR 0014`):** Keep VPS CPU/RAM/disk usage minimal and back up data to the existing `backblaze-b2-be-quiz` S3 destination.

## Considered Options

1. **Option 1: Keep `Feedback` in Quiz PostgreSQL + Quiz `domainEvents` Resend Subscriber**
   - _Pros:_ No extra container or external service to provision.
   - _Cons:_ Keeps developer diagnostics and screenshots inside the team's quiz database, couples Resend notifications to `be-quiz`'s quiz `domainEvents` bus, and still requires building and guarding a separate maintainer portal inside `be-quiz`.
2. **Option 2: Second PostgreSQL Database (`MAINTENANCE_DATABASE_URL`) Inside `be-quiz`**
   - _Pros:_ Separates feedback rows from quiz tables while staying inside one repository and deployment pipeline.
   - _Cons:_ Still gives `be-quiz` direct SQL write access and schema coupling to the maintenance database, requires a second Prisma schema/migration workflow in `be-quiz`, embeds Resend keys in `be-quiz`, and still requires building a custom maintainer UI.
3. **Option 3: Sentry Free Developer Plan (Hosted SaaS)**
   - _Pros:_ Zero VPS containers or backups, strictly write-only public DSN, built-in triage dashboard and email alerts, plus bonus crash/error monitoring.
   - _Cons:_ 30-day data retention cap on the free Developer plan, external SaaS data residency, built-in widget hides screenshots on mobile devices, and keeping custom `FeedbackWidget` screenshots requires adding the `@sentry/nextjs` client SDK (~40–100 KB client JS).
4. **Option 4: Self-Hosted PocketBase on Dokploy as External Append-Only Feedback Backend (Selected)**
   - _Pros:_ Single Go binary container with embedded SQLite (`~15–35 MB` idle RAM, `~50–80 MB` image), built-in screenshot file storage (`/pb_data`), built-in maintainer-only admin dashboard (`/_/`), native `onRecordAfterCreateSuccess` JavaScript hook that sends Resend alerts (`smtp.resend.com` or Resend REST API) the instant a record is committed, strictly append-only collection API rules (`createRule` for intake, `list`/`view`/`update`/`delete` locked to PocketBase superuser), unlimited retention on our Paris VPS, native S3/volume backups compatible with Backblaze B2 (`ADR 0014`), zero extra client JS in `be-quiz`, and ready for multi-team stacks (`ADR 0012`).
   - _Cons:_ Introduces one lightweight standalone PocketBase service and persistent `/pb_data` volume on Dokploy plus a small `pb_hooks` JavaScript file for formatting and sending Resend emails.

## Decision Outcome

We chose **Option 4 (Self-Hosted PocketBase on Dokploy as External Append-Only Feedback Backend)** because it cleanly decouples maintenance persistence, screenshots, triage, and Resend alerting from **be-quiz**'s database and event bus at `$0/month` and negligible VPS resource overhead, while preserving our mobile-friendly Dutch `FeedbackWidget` and `ADR 0013` intake protections.

### Key Architectural & Operational Invariants Established

1. **Server-to-Server Append-Only Intake Boundary:** `FeedbackWidget.tsx` continues submitting to `submitFeedbackAction` so **be-quiz** enforces `ADR 0013` tiered rate limits (`feedback_member`, `feedback_ip`) and `detectImageMimeType` magic-byte checks before forwarding validated multipart payloads (`category`, `message`, `pageUrl`, `userAgent`, `memberName`, optional `screenshot`, optional `appOrigin`) server-to-server to PocketBase. PocketBase collection API rules MUST enforce `listRule = null`, `viewRule = null`, `updateRule = null`, and `deleteRule = null` (superuser-only), while `createRule` validates a dedicated write-only intake header/secret so **be-quiz** has zero read, update, or delete capability on stored feedback.
2. **Quiz Domain, Event Bus & Secret Isolation (`ADR 0002`):** **be-quiz** MUST NOT route feedback alerts through `domainEvents` (`src/lib/events/`), MUST NOT store `RESEND_API_KEY` or maintenance database credentials, and MUST remove the `Feedback` Prisma model, `src/lib/feedbackStorage.ts`, and `/admin/feedback` once existing records (if any) are transitioned.
3. **Notification Executed on Maintenance DB Commit:** Resend alert emails (via `notify.marcbogaerts.be`) MUST be triggered inside PocketBase's `onRecordAfterCreateSuccess` hook upon successful persistence of the feedback record in PocketBase's SQLite database—guaranteeing alerts only fire for persisted records and keeping `be-quiz` free of email provider dependencies.
4. **Role & Admin Hub Separation (`ADR 0008`):** Team Admins (`Member.role === "ADMIN"`) remain strictly scoped to team logistics (`/admin/members`, `/admin/settings`, quiz/lineup overrides). Maintainer inspection and resolution happen exclusively in PocketBase's authenticated superuser dashboard (`/_/`), without adding a `MAINTAINER` role or granular permissions to `be-quiz`.
5. **Dokploy Hosting & Backblaze B2 Backup Parity (`ADR 0010`, `ADR 0014`):** PocketBase runs as an isolated Dokploy service with a Docker Compose named volume mounted at `/pb_data` (holding `data.db`, uploaded `storage/`, and optional `backups/`), backed up daily to `backblaze-b2-be-quiz` (leveraging PocketBase's SQLite online backup `.zip` snapshots and/or Dokploy volume backups).

## Consequences

- **Positive:**
  - **be-quiz**'s PostgreSQL database, Prisma schema, and Team Admin hub become strictly focused on quiz coordination.
  - Least-privilege security: compromising the quiz app cannot expose historical user feedback, device metadata, or screenshots stored in PocketBase.
  - Immediate Resend email alerts fire reliably whenever a feedback record is saved in PocketBase, independent of **be-quiz**'s request lifecycle.
  - Naturally aggregates feedback from multiple **be-quiz** team deployments (`ADR 0012`) into one central maintainer inbox and dashboard.
- **Negative / Trade-offs:**
  - Adds one additional lightweight container (`~15–35 MB` RAM) and `/pb_data` backup schedule to manage in Dokploy outside the `be-quiz` repository.
  - Requires maintaining a small PocketBase configuration (`feedback` collection schema, append-only API rules, and `pb_hooks` Resend email script) independently of the main Next.js runtime.
  - Dropping the legacy `Feedback` model and `/admin/feedback` route in a single release permanently discards any prior feedback rows stored in `be-quiz` PostgreSQL (explicitly accepted by Deciders).

## Validation & Confirmation

**Verified on `2026-12-19`:**

- **Unit, Action & Quality Gate (`be-quiz`):** `npm run check:all` passed, confirming `submitFeedbackAction` retains `ADR 0013` rate limiting and magic-byte validation, clamps `memberName` (`100`) and `appOrigin` (`255`), forwards validated multipart submissions to PocketBase with `X-Feedback-Token`, and fails gracefully without leaking secrets when PocketBase is unconfigured or unreachable.
- **Container & End-to-End Verification:** `./scripts/docker-smoke.sh` and `./node_modules/.bin/next build && npm run test:e2e` passed against the externalized feedback architecture (with the `Feedback` Prisma model, `src/lib/feedbackStorage.ts`, and `/admin/feedback` removed).
- **Live Dokploy PocketBase `v0.43.1` Security & Hook Verification:** Verified directly against the provisioned PocketBase `v0.43.1` instance on Dokploy: unauthenticated `GET` and tokenless `POST` requests returned HTTP `403`, tokenized `POST` with `X-Feedback-Token` returned HTTP `200`, and `onRecordAfterCreateSuccess` delivered the Resend alert email via `notify.marcbogaerts.be` to the maintainer inbox.
- **Backup Strategy (`ADR 0014`):** Automated PocketBase SQLite `.zip` snapshots and Dokploy `pocketbase-data` volume backups targeting `backblaze-b2-be-quiz` are documented in `docs/deployment/pocketbase-feedback.md` for ongoing operations.
