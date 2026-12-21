# Implementation Effort & AI Cost Ledger

This ledger tracks **estimated vs. actual implementation effort and AI token costs** (baselined on **Google Gemini 4 Hydrogen** at `$1.50` / 1M input tokens and `$7.50` / 1M output tokens) organized **by feature**, so completed features retain their full estimate-vs-actual history after leaving [`docs/roadmap.md`](../../roadmap.md).

Actual OpenCode session costs across shipped releases can also be audited locally via `npm run stats:costs` (`scripts/changelog-costs.ts`).

---

## Estimation Methodology: Dual-Track Projections & Selection Guidelines

To ensure realistic, actionable budgeting across the backlog, **all future feature cost estimates MUST provide a two-track execution projection** and an **explicit approach recommendation**:

1. **Track A — Full Subagent-Driven Development (`subagent-driven-development`):**
   - **Execution Model:** Controller delegates each individual plan task to an isolated `general` subagent implementer, runs per-task reviewer subagents, and finishes with a whole-branch review subagent.
   - **When to Use:** Broad surface areas, multi-file UI/CSS refactors (e.g. `#F.6`), external container/infrastructure provisioning (e.g. `#F.4`), or tasks with parallelizable, independent workstreams.
   - **Cost Profile:** Higher token spend (~6–15+ sessions) due to repeated subagent context boots and prompt serialization, but prevents controller context pollution on massive features.

2. **Track B — Inline Main Agent Execution (`executing-plans`) + Fresh-Context Gate Subagents:**
   - **Execution Model:** Controller directly executes the sequential TDD tasks in the working tree, but **strictly retains mandatory fresh-context `general` subagent reviews at the 3 critical quality gates**: (1) Design Spec & ADR Review, (2) Implementation Plan Review, and (3) Final Whole-Branch Code Review.
   - **When to Use:** Compact, tightly coupled backend or domain features (< 5 files), zero UI/viewport complexity, zero new external containers, and strictly sequential dependencies.
   - **Cost Profile:** ~35–45% lower token and session count (~3–4 sessions total) by eliminating intermediate task dispatch overhead, while maintaining 100% of independent architectural and security verification.

3. **Mandatory Recommendation Invariant:**
   - Every future roadmap estimate must evaluate file count, UI surface, dependency chain, and infrastructure scope to recommend either Track A or Track B with an explicit technical justification.

---

## Summary at a Glance

| Feature                                                 | Status / Release                                                | Initial Est.                                                      | Updated Scope Est.                         | Actual (OpenCode API Equiv.)                                                           |
| :------------------------------------------------------ | :-------------------------------------------------------------- | :---------------------------------------------------------------- | :----------------------------------------- | :------------------------------------------------------------------------------------- |
| **[#F.6] Responsive Tablet & Rotation Layout**          | Shipped ([`v2.17.0`](../feedback/archive-v2.17.0-completed.md)) | ~$0.60–$0.90                                                      | ~$1.70–$2.75                               | **~$7.42** _(controller + 13 subagents)_                                               |
| **[#F.4] External PocketBase Feedback & Resend Alerts** | Shipped ([`v2.18.0`](../feedback/archive-v2.18.0-completed.md)) | ~$0.25–$0.45                                                      | ~$1.50–$2.50 _(ADR 0016 + 1-step DB drop)_ | **~$18.60 / €17.18** _(`v2.18.0` release total: `$25.81 / €23.85` across 25 sessions)_ |
| **[#A.3] Venue Maps & Address Separation**              | Open (Tier 1)                                                   | ~$1.40–$2.25                                                      | _Pending brainstorm_                       | _Not yet started_                                                                      |
| **[#C.1] Secure PIN Storage Upgrade**                   | Open (Tier 2)                                                   | **~$2.20–$3.20** _(Inline, Rec.)_ / **~$3.80–$5.50** _(Full SDD)_ | _Pending brainstorm_                       | _Not yet started_                                                                      |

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

| Stage                                       | Scope                                                                                                                         | Elapsed Time          | Sessions / Turns                  | Cost (USD / EUR Equiv.)   |
| :------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------- | :-------------------- | :-------------------------------- | :------------------------ |
| **Initial Roadmap Est.**                    | Self-contained Action + Resend email helper                                                                                   | ~10–15 min            | 6–8 turns                         | ~$0.25–$0.45              |
| **Updated Scope Est.**                      | External PocketBase architecture (`ADR 0016`), 1-step DB drop, 17+ test updates, Dokploy setup & docs                         | ~45–60 min            | 1 controller + SDD subagents      | ~$1.50–$2.50              |
| **Actual (`v2.18.0` Release Total)**        | All 3 `v2.18.0` changelog items (`#F.4` external PocketBase + Sonar/Dependabot CI split) via `npm run stats:costs`            | Multi-day (Dec 15–19) | 25 sessions/subagents             | **$25.81** (**€23.85**)   |
| **Actual (`#F.4` Proportional + Post-Tag)** | `#F.4` 2/3 share of `v2.18.0` (`~$17.21 / €15.90`) + post-`v2.18.0` CI Node 24 bump & B2 backup walkthrough (`$1.39 / €1.28`) | Multi-day (Dec 15–19) | Controller + SDD + post-tag check | **~$18.60** (**~€17.18**) |

- **Variance Notes:**
  - The initial `$0.25–$0.45` estimate assumed keeping `Feedback` in PostgreSQL with a simple `Resend` helper inside `be-quiz`.
  - Architectural brainstorming (`ADR 0016`), live Dokploy + PocketBase `v0.43.1` provisioning & JSVM hook debugging across multiple days, 14+ fresh-context SDD subagent implementers and reviewers (Tasks 1–5, spec, plan, whole-branch review, fix wave, and re-review), Gitleaks CI remediation, and Backblaze B2 backup configuration drove the actual session count and token spend.

---

### #A.3 — Venue Maps Integration & Physical Address Separation

- **Status:** `[ ] Open` (Tier 1)
- **Scope:** `schema.prisma`, `QuizCard.tsx`, `QuizDetailClient.tsx`, `QuizEntryForm.tsx`, `calendarService.ts`.

| Stage                    | Scope                                                                | Elapsed Time | Turns | Tokens (In / Out)   | Cost (USD Equiv.) |
| :----------------------- | :------------------------------------------------------------------- | :----------- | :---- | :------------------ | :---------------- |
| **Initial Roadmap Est.** | Full-stack (Prisma migration, AI prompts, Calendar sync, Maps links) | ~35–50 min   | 20–25 | 800k–1.3M / 25k–40k | ~$1.40–$2.25      |
| **Updated Scope Est.**   | _Pending brainstorm_                                                 | —            | —     | —                   | —                 |
| **Actual**               | _Not yet started_                                                    | —            | —     | —                   | —                 |

---

### #C.1 — Secure PIN Storage Upgrade & Seamless Migration

- **Status:** `[ ] Open` (Tier 2 Quality Gate)
- **Scope:** `src/lib/crypto.ts`, `src/lib/auth.ts`, `src/actions/authActions.ts`, tests (`tests/auth/pinAuth.test.ts`, `tests/integration/authHardening.test.ts`), `docs/adr/0018-salted-scrypt-pin-storage.md`.

| Execution Track                                                      | Scope & Workflow                                                                                              | Elapsed Time | Sessions / Subagents                           | Tokens (In / Out)   | Cost (USD / EUR Equiv.)         |
| :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :----------- | :--------------------------------------------- | :------------------ | :------------------------------ |
| **Track A — Full SDD** (`subagent-driven-development`)               | Controller delegates Tasks 1–3 to isolated subagent implementers + per-task subagent reviewers + gate reviews | ~40–55 min   | 6–8 sessions (controller + 5–7 subagents)      | 2.2M–3.2M / 40k–60k | **~$3.80–$5.50 / ~€3.50–€5.00** |
| **Track B — Inline Main Agent** (`executing-plans`, **Recommended**) | Controller executes TDD tasks inline; fresh-context `general` subagents review Spec, Plan, and Final Branch   | ~25–35 min   | 3–4 sessions (controller + 2–3 gate subagents) | 1.3M–1.8M / 35k–48k | **~$2.20–$3.20 / ~€2.00–€2.95** |

- **Approach Recommendation & Rationale: Track B (Inline Main Agent)**
  - **Why Track B is Optimal for #C.1:**
    1. **Strictly Sequential Dependency Chain:** The implementation is a direct waterfall ($\text{pure } scrypt \text{ helper} \to \text{auth service} \to \text{server action} \to \text{integration tests}$) with no parallel workstreams. Spawning separate subagents adds serialization friction without concurrency benefits.
    2. **Zero UI / Layout Footprint:** Unlike `#F.6` (14 UI files, multi-viewport CSS, Axe WCAG fixes), `#C.1` has 0 UI components and touches only ~3 source files and 2 test files (~200 LOC total).
    3. **Zero External Infrastructure:** Unlike `#F.4` (multi-day PocketBase/Dokploy provisioning), `#C.1` uses standard `node:crypto` with 0 new containers and 0 DB migrations.
    4. **Uncompromised Quality Gates:** Retaining mandatory fresh-context `general` subagents for (1) Spec/ADR review, (2) Plan review, and (3) Final Whole-Branch code review guarantees independent multi-agent scrutiny while saving ~40% in cost and time.
