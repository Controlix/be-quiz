# Archive: v2.18.0 Completed External Feedback & Maintainer Alerts (`#F.4`)

- **Release Version:** `v2.18.0`
- **Release Date:** 2026-12-19
- **Focus:** Externalize Feedback Persistence, Screenshots, Maintainer Triage & Resend Alerts to Self-Hosted PocketBase (`#F.4`, `ADR 0016`)

---

## Completed Items

### #F.4 App Maintainer Feedback Alert via Resend & Externalization to PocketBase

- **Original Backlog Item:** Section F, Item 4 (`#F.4`)
- **Status:** Completed in `v2.18.0`
- **Artifacts:**
  - ADR: [`docs/adr/0016-external-pocketbase-feedback-backend.md`](../../adr/0016-external-pocketbase-feedback-backend.md)
  - Spec: [`docs/superpowers/specs/2026-12-15-pocketbase-feedback-design.md`](../specs/2026-12-15-pocketbase-feedback-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-15-pocketbase-feedback.md`](../plans/2026-12-15-pocketbase-feedback.md)
  - Deployment Guide: [`docs/deployment/pocketbase-feedback.md`](../../deployment/pocketbase-feedback.md)
  - Cost Ledger: [`docs/superpowers/audit/implementation-costs.md`](../audit/implementation-costs.md)
- **Changes Delivered:**
  - **Capability-Gated Widget & Intake Proxy (`src/features/capabilities/`, `src/app/layout.tsx`, `src/lib/pocketbaseFeedback.ts`, `src/actions/feedbackActions.ts`):** Added `AppCapabilities.feedback` (`ENABLE_FEEDBACK === "true"` with `POCKETBASE_FEEDBACK_URL` and `POCKETBASE_FEEDBACK_TOKEN`), gated `<FeedbackWidget />` in `RootLayout`, and refactored `submitFeedbackAction` into a stateless server-side proxy preserving `ADR 0013` rate limits (`feedback_member`, `feedback_ip`, `feedback_ip_unidentified`), `2 MB`/`5 MB` caps, `detectImageMimeType` magic-byte checks, and `getAppOriginFromHeaders()`.
  - **Complete Legacy Removal & Prisma Migration (`prisma/schema.prisma`, `prisma/migrations/20261219113648_remove_feedback_model/`, `src/lib/db.ts`, `src/app/admin/page.tsx`, `src/lib/storagePruner.ts`, `src/lib/events/types.ts`):** Dropped `Feedback` and `FeedbackCategory`, deleted `/admin/feedback`, `AdminFeedbackClient.tsx`, `src/lib/feedbackStorage.ts`, `toggleFeedbackResolvedAction`, and `deleteFeedbackAction`, narrowed `asset.uploaded` to `category: "flyer"`, and cleaned up `/admin` into a 2-column Team Captain hub (`Vrienden & PIN Beheer` + `Teaminstellingen`).
  - **External PocketBase (`v0.43.1`) & Resend Alerts (`docs/deployment/pocketbase-feedback.md`):** Provisioned standalone PocketBase on Dokploy (`feedback.marcbogaerts.be`) with append-only `X-Feedback-Token` validation and `onRecordAfterCreateSuccess` Resend email delivery (`alerts@notify.marcbogaerts.be`), keeping zero Resend or maintenance DB credentials inside `be-quiz`.
  - **Verification:** Passed `npm run check:all` (101 Vitest files / 450 tests, `typecheck`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`), `./scripts/docker-smoke.sh`, `next build && npm run test:e2e` (14/14 Playwright tests across 4 viewports), and live PocketBase `403` / `200` + Resend email delivery checks.
