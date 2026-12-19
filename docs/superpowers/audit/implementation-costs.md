# Implementation Effort & AI Cost Ledger

This ledger tracks **estimated vs. actual implementation effort and AI token costs** (baselined on **Google Gemini 4 Hydrogen** at `$1.50` / 1M input tokens and `$7.50` / 1M output tokens) organized **by feature**, so completed features retain their full estimate-vs-actual history after leaving [`docs/roadmap.md`](../../roadmap.md).

Actual OpenCode session costs across shipped releases can also be audited locally via `npm run stats:costs` (`scripts/changelog-costs.ts`).

---

## Summary at a Glance

| Feature                                                 | Status / Release                                                | Initial Est. | Updated Scope Est.                         | Actual (OpenCode API Equiv.)             |
| :------------------------------------------------------ | :-------------------------------------------------------------- | :----------- | :----------------------------------------- | :--------------------------------------- |
| **[#F.6] Responsive Tablet & Rotation Layout**          | Shipped ([`v2.17.0`](../feedback/archive-v2.17.0-completed.md)) | ~$0.60–$0.90 | ~$1.70–$2.75                               | **~$7.42** _(controller + 13 subagents)_ |
| **[#F.4] External PocketBase Feedback & Resend Alerts** | Shipped ([`v2.18.0`](../feedback/archive-v2.18.0-completed.md)) | ~$0.25–$0.45 | ~$1.50–$2.50 _(ADR 0016 + 1-step DB drop)_ | _Pending final `stats:costs` audit_      |
| **[#A.3] Venue Maps & Address Separation**              | Open (Tier 1)                                                   | ~$1.40–$2.25 | _Pending brainstorm_                       | _Not yet started_                        |

---

## By Feature

### #F.6 — Responsive Tablet, Landscape & Desktop Layout (`v2.17.0`)

- **Archive:** [`docs/superpowers/feedback/archive-v2.17.0-completed.md`](../feedback/archive-v2.17.0-completed.md)
- **Spec & Plan:** [`2026-12-13-responsive-layout-design.md`](../specs/2026-12-13-responsive-layout-design.md) · [`2026-12-13-responsive-layout.md`](../plans/2026-12-13-responsive-layout.md)

| Stage                           | Scope                                                                                                                            | Elapsed Time | Sessions / Turns            | Cost (USD Equiv.) |
| :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------- | :----------- | :-------------------------- | :---------------- |
| **Initial Roadmap Est.**        | 4 scoped UI files, single-session assumption                                                                                     | ~20–30 min   | 10–14 turns                 | ~$0.60–$0.90      |
| **Updated Scope Est.**          | App-wide (~14 UI files) + 4-viewport E2E + reviews                                                                               | ~45–65 min   | 25–35 turns                 | ~$1.70–$2.75      |
| **Actual — Controller Session** | Brainstorming (with visual mockups), planning, SDD coordination, release docs & live-test polish                                 | ~75 min      | 1 session (`Implement #F6`) | **$3.48**         |
| **Actual — Subagents (13)**     | Spec review (`$0.45`), plan review (`$0.51`), Tasks 1–4 impl (`$1.29`) + reviews (`$0.75`), final review/fix/re-review (`$0.73`) | —            | 13 fresh subagent sessions  | **$3.94**         |
| **Actual — Total**              | **Complete end-to-end delivery (`feat/responsive-layout`)**                                                                      | **~75 min**  | **14 sessions total**       | **$7.42**         |

- **Variance Notes:**
  - Expanding from 4 scoped files to an app-wide responsive architecture (14+ UI files, `@custom-variant landscape-short`, 4-viewport/9-route Playwright bounding-box geometry, 6 Axe-surfaced WCAG AA contrast fixes, and full-width tab polish after live review) increased implementation volume.
  - Subagent-driven execution with fresh-context reviews at every gate (spec, plan, Tasks 1–4, whole-branch, and fix-wave re-review) accounted for `$3.94` (53%) of total cost across 13 isolated context windows—higher than single-session token assumptions, and a useful calibration baseline for future multi-gate features.

---

### #F.4 — External PocketBase Feedback & Resend Alerts (`v2.18.0`)

- **Archive:** [`docs/superpowers/feedback/archive-v2.18.0-completed.md`](../feedback/archive-v2.18.0-completed.md)
- **ADR, Spec & Plan:** [`ADR 0016`](../../adr/0016-external-pocketbase-feedback-backend.md) · [`2026-12-15-pocketbase-feedback-design.md`](../specs/2026-12-15-pocketbase-feedback-design.md) · [`2026-12-15-pocketbase-feedback.md`](../plans/2026-12-15-pocketbase-feedback.md)

| Stage                    | Scope                                                                                                 | Elapsed Time | Turns / Sessions                          | Cost (USD Equiv.)                   |
| :----------------------- | :---------------------------------------------------------------------------------------------------- | :----------- | :---------------------------------------- | :---------------------------------- |
| **Initial Roadmap Est.** | Self-contained Action + Resend email helper                                                           | ~10–15 min   | 6–8                                       | ~$0.25–$0.45                        |
| **Updated Scope Est.**   | External PocketBase architecture (`ADR 0016`), 1-step DB drop, 17+ test updates, Dokploy setup & docs | ~45–60 min   | 1 controller + SDD implementers/reviewers | ~$1.50–$2.50                        |
| **Actual**               | Delivered via SDD (`Tasks 1–6`, 10+ fresh-context subagents) + live Dokploy PocketBase provisioning   | —            | _Run `npm run stats:costs` post-commit_   | _Pending final `stats:costs` audit_ |

---

### #A.3 — Venue Maps Integration & Physical Address Separation

- **Status:** `[ ] Open` (Tier 1)
- **Scope:** `schema.prisma`, `QuizCard.tsx`, `QuizDetailClient.tsx`, `QuizEntryForm.tsx`, `calendarService.ts`.

| Stage                    | Scope                                                                | Elapsed Time | Turns | Tokens (In / Out)   | Cost (USD Equiv.) |
| :----------------------- | :------------------------------------------------------------------- | :----------- | :---- | :------------------ | :---------------- |
| **Initial Roadmap Est.** | Full-stack (Prisma migration, AI prompts, Calendar sync, Maps links) | ~35–50 min   | 20–25 | 800k–1.3M / 25k–40k | ~$1.40–$2.25      |
| **Updated Scope Est.**   | _Pending brainstorm_                                                 | —            | —     | —                   | —                 |
| **Actual**               | _Not yet started_                                                    | —            | —     | —                   | —                 |
