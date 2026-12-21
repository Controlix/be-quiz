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
   - **When to Use:** Compact, tightly coupled backend or domain features (< 5 core source files), zero UI/viewport complexity, zero new external containers, and strictly sequential dependencies.
   - **Cost Profile:** Eliminates intermediate task-implementer and per-task-reviewer dispatches while retaining full independent gate scrutiny (`~$0.40–$0.65` per gate subagent, `~$1.40–$1.80` total for 3 gates). However, a single full-lifecycle controller session (Docs-First reads + skills + brainstorming Q&A + TDD + `check:all`/`test:e2e`/`docker-smoke` + `documenting-feature-release`) typically runs **`~$4.50–$7.50`** on its own (`~$6.00–$9.00` total with gate subagents), unless brainstorming and execution are split into two fresh controller sessions.

3. **Mandatory Recommendation Invariant:**
   - Every future roadmap estimate must evaluate file count, UI surface, dependency chain, and infrastructure scope to recommend either Track A or Track B with an explicit technical justification.

4. **Empirical Calibration Rules (Learned from `#F.6`, `#F.4`, `#C.7` & `#C.1`):**
   - **Budget Controller Context Growth (`3×–4×` Naive Token Math):** Long-lived controller sessions accumulate `10M–15M` total input tokens (`~3M` uncached + `~10M` cached) because every tool turn re-sends Docs-First reads, loaded skills, Q&A, and test outputs across 40–50+ turns. Never estimate a full-lifecycle feature under `$5.00` unless it is a small, non-interactive patch skipping brainstorming/ADR/release closeout.
   - **Multiply "Core Files" by `3×–4×` for Full Blast Radius:** Any change touching env vars, runtime invariants, schema, or routes ripples into `docker-compose.prod.yml`, `docker-smoke.sh`, `playwright.config.ts`, `e2eDb.ts`, `.env.example`, `DEPLOYMENT.md`, `docs/deployment/`, `docs/infrastructure/`, `docs/architecture/`, `ADR`, `CHANGELOG.md`, `roadmap.md`, and `archive-vX.Y.Z-completed.md`. Budget `~$1.50–$2.00` explicitly for `documenting-feature-release` and final verification loops (`check:all`, `next build`, `test:e2e`, `docker-smoke.sh`).
   - **Split Brainstorming/Planning from Execution on Medium+ Features:** Starting a fresh controller session at `executing-plans` (reading only the approved spec + plan) avoids paying input-token overhead on earlier brainstorming Q&A during every implementation and verification turn (~30–40% controller savings).
   - **Never Cut the 3 Gate Subagents to Save Cost:** At `~$0.40–$0.65` each (`~$1.40` total on `#C.1`), fresh-context gate reviews are cheap (~18% of `#C.1` spend) and reliably catch subtle production bugs (`e2eDb` worker env drift, OpenSSL `maxmem` boundary).
   - **Attribute Multi-Change Release Windows Directly:** `npm run stats:costs` groups all sessions in `(prevTagTime, tagTime]`. When multiple initiatives land between two tags (e.g., Vercel decommission + `#C.1` after `v2.19.0`), sum the feature's own OpenCode parent + child sessions directly so calibration baselines stay clean.

---

## Summary at a Glance

| Feature                                                 | Status / Release                                                  | Initial Est.                                                      | Updated Scope Est.                                                               | Actual (OpenCode API Equiv.)                                                                         |
| :------------------------------------------------------ | :---------------------------------------------------------------- | :---------------------------------------------------------------- | :------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **[#F.6] Responsive Tablet & Rotation Layout**          | Shipped ([`v2.17.0`](../feedback/archive-v2.17.0-completed.md))   | ~$0.60–$0.90                                                      | ~$1.70–$2.75                                                                     | **~$7.42** _(controller + 13 subagents)_                                                             |
| **[#F.4] External PocketBase Feedback & Resend Alerts** | Shipped ([`v2.18.0`](../feedback/archive-v2.18.0-completed.md))   | ~$0.25–$0.45                                                      | ~$1.50–$2.50 _(ADR 0016 + 1-step DB drop)_                                       | **~$18.60 / €17.18** _(`v2.18.0` release total: `$25.81 / €23.85` across 25 sessions)_               |
| **[#A.3] Venue Maps & Address Separation**              | Completed ([`v2.21.0`](../feedback/archive-v2.21.0-completed.md)) | ~$1.40–$2.25                                                      | **~$6.40–$8.60** _(Track B, Rec.)_ / **~$8.50–$12.00** _(Track A)_               | **~$12.15+ / €11.23+** _(2 split controllers `$9.55+` + 4 gate subagents `$2.60`; `+$0.30` re-est.)_ |
| **[#C.1] Secure PIN Storage Upgrade**                   | Completed ([`v2.20.0`](../feedback/archive-v2.20.0-completed.md)) | **~$2.20–$3.20** _(Track B, Rec.)_ / **~$3.80–$5.50** _(Track A)_ | **~$4.50–$6.50** _(Fail-closed `PIN_PEPPER` + session upgrade + Docker/E2E/ADR)_ | **~$7.94 / €7.34** _(controller `$6.54` + 3 subagents `$1.40`; `+$0.96` pre-estimate)_               |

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

### #A.3 — Venue Maps Integration & Physical Address Separation (`v2.21.0`)

- **Archive:** [`docs/superpowers/feedback/archive-v2.21.0-completed.md`](../feedback/archive-v2.21.0-completed.md)
- **ADR, Spec & Plan:** [`ADR 0019`](../../adr/0019-gemini-search-grounding-for-address-lookup.md) · [`2026-12-21-venue-maps-address-separation-design.md`](../specs/2026-12-21-venue-maps-address-separation-design.md) · [`2026-12-21-venue-maps-address-separation.md`](../plans/2026-12-21-venue-maps-address-separation.md)
- **Blast Radius & Scope:** ~48 files touched/created (Schema + SQL migration, 2 pure `src/lib/` helpers + client lookup helper, `quizService` + `quizActions`, `addressLookupService` + `/api/locations/lookup`, Vision OCR + `/api/quizzes/extract`, calendar/WhatsApp formatters, 8 UI components, OpenAPI/schema/infra/deployment docs, and 44 test files)

| Stage / Track                                    | Scope & Workflow                                                                                                                                | Elapsed Time | Sessions / Subagents                          | Tokens (Uncached In / Cached / Out + Reasoning) | Cost (USD / EUR Equiv.)                   |
| :----------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :-------------------------------------------- | :---------------------------------------------- | :---------------------------------------- |
| **Initial Roadmap Est. (Deprecated)**            | Naive token projection (Prisma migration, AI prompts, Calendar sync, Maps links)                                                                | ~35–50 min   | 1 session / 20–25 turns                       | 800k–1.3M / — / 25k–40k                         | ~$1.40–$2.25 _(severely underestimated)_  |
| **Track A Est. (Full SDD)**                      | Controller delegates 4–5 tasks to subagent implementers + per-task reviewers + 3 gate reviews                                                   | ~60–80 min   | 11–13 sessions (controller + 10–12 subagents) | ~4.5M–6.0M uncached / ~80k–110k out             | **~$8.50–$12.00** / **~€7.80–€11.00**     |
| **Track B Est. (Inline + 3 Gates, Rec.)**        | Controller executes sequential TDD slice + 3 fresh-context gate reviews (Spec/ADR, Plan, Whole-Branch) + release closeout                       | ~50–65 min   | 4 sessions (controller + 3 gate subagents)    | ~3.2M uncached / ~9.5M cached / ~70k out        | **~$6.40–$8.60** / **~€5.90–€7.90**       |
| **Track B Optimized (Session Split)**            | Session 1: Brainstorming + Spec + ADR + Plan + Gates 1 & 2 (~$2.50). Session 2: TDD execution + Verification + Gate 3 + Release Docs (~$4.50).  | ~50–65 min   | 5 sessions (2 controllers + 3 subagents)      | ~2.4M uncached / ~6.5M cached / ~65k out        | **~$6.00–$8.20** / **~€5.50–€7.60**       |
| **Actual — Controller 1 (Design & Plan)**        | Brainstorming, live `curl` evaluation (Google Places vs. Gemini Search Grounding on 6 venues), Spec, `ADR 0019`, Plan                           | ~113 min     | 1 session (`Roadmap item A.3`)                | —                                               | **$5.99** (**€5.54**)                     |
| **Actual — Controller 2 (Execution & Closeout)** | Fresh-session inline TDD Tasks 1–8, Sonar/Lint refactoring, Gate 3 fix pass (`addressLookupClient`), `next build`, Playwright E2E, release docs | ~25+ min     | 1 session (`Roadmap item A.3 implementation`) | —                                               | **~$3.56+** (**~€3.29+**) _(in progress)_ |
| **Actual — Gate Subagents (4)**                  | Spec review (`$0.53`), Spec re-review (`$0.59`), Plan audit (`$0.69`), Gate 3 whole-branch review (`$0.79`)                                     | ~8 min       | 4 fresh `general` subagent sessions           | —                                               | **$2.60** (**€2.40**)                     |
| **Actual — `#A.3` Run Total**                    | **End-to-end Track B (Session Split) delivery (`#A.3`, `v2.21.0`)**                                                                             | **~140 min** | **6 sessions total**                          | —                                               | **~$12.15+** (**~€11.23+**)               |
| **Pre-Impl Re-Est. Session** _(optional)_        | Prior cost re-estimation session (`Cost re-estimation for item #A.3`)                                                                           | —            | 1 session                                     | —                                               | **$0.30** (**€0.28**)                     |

- **Variance Notes:**
  1. **Session Split Saved Execution Context, While Live Research Expanded Controller 1 (`$5.99`):** Splitting implementation into a fresh controller session kept Tasks 1–8 + Gate 3 fix + Playwright E2E + release closeout lean (`~$3.56+` vs. `#C.1`'s `$6.54` single-session controller), whereas Controller 1 spent `$5.99` evaluating Google Places vs. Gemini Search Grounding live against 6 real Belgian venues, drafting `ADR 0019`, and iterating through two spec review gates (`$0.53 + $0.59`) plus the plan audit (`$0.69`).
  2. **48-File Refactor Radius:** Updating every existing `Quiz.location` and `AppCapabilities` caller across services, actions, calendar sync, 8 UI components, OpenAPI, deployment docs, and 44 test files was significantly broader than a typical 15–20 file slice, yet remained cheaper and cleaner in a single inline execution session than spawning 10+ Track A subagents.

---

### #C.1 — Secure PIN Storage Upgrade & Seamless Migration (`v2.20.0`)

- **Archive:** [`docs/superpowers/feedback/archive-v2.20.0-completed.md`](../feedback/archive-v2.20.0-completed.md)
- **ADR, Spec & Plan:** [`ADR 0018`](../../adr/0018-salted-scrypt-pin-storage-and-pepper.md) · [`2026-12-21-secure-pin-storage-upgrade-design.md`](../specs/2026-12-21-secure-pin-storage-upgrade-design.md) · [`2026-12-21-secure-pin-storage-upgrade.md`](../plans/2026-12-21-secure-pin-storage-upgrade.md)

| Stage / Track                              | Scope & Workflow                                                                                                                        | Elapsed Time | Sessions / Subagents                         | Tokens (Uncached In / Cached / Out + Reasoning) | Cost (USD / EUR Equiv.)               |
| :----------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :------------------------------------------- | :---------------------------------------------- | :------------------------------------ |
| **Track A Est. (Full SDD)**                | Controller delegates Tasks 1–3 to subagent implementers + per-task reviewers + gate reviews                                             | ~40–55 min   | 6–8 sessions (controller + 5–7 subagents)    | 2.2M–3.2M / — / 40k–60k                         | ~$3.80–$5.50 / ~€3.50–€5.00           |
| **Track B Est. (Inline, Rec.)**            | Assumed ~3 source files + 2 test files (~200 LOC), zero infra/Docker/E2E wiring, 3 gate subagents                                       | ~25–35 min   | 3–4 sessions (controller + 2–3 subagents)    | 1.3M–1.8M / — / 35k–48k                         | ~$2.20–$3.20 / ~€2.00–€2.95           |
| **Actual — Controller Session**            | Brainstorming + Q&A (`pepper` & session upgrade), spec, plan, Tasks 1–4 TDD, `next build`, Playwright E2E, `docker-smoke`, release docs | ~62 min      | 1 session (`Roadmap item #C.1 PIN security`) | 3.34M / 9.66M / 65.6k + 35.7k                   | **$6.54** (**€6.04**)                 |
| **Actual — Gate Subagents (3)**            | Spec review (`$0.40`), Plan review (`$0.61`), Final whole-branch review (`$0.39`)                                                       | ~8 min       | 3 fresh `general` subagent sessions          | 531k / 2.39M / 13.4k + 43.6k                    | **$1.40** (**€1.29**)                 |
| **Actual — `#C.1` Run Total**              | **End-to-end Track B delivery (`#C.1` + `#C.8` backlog item)**                                                                          | **~62 min**  | **4 sessions total**                         | **3.88M / 12.05M / 79.0k + 79.3k**              | **~$7.94** (**~€7.34**)               |
| **Pre-Impl Estimate Session** _(optional)_ | Prior effort-estimation session (`Roadmap item #C.1 effort estimate`)                                                                   | —            | 1 session                                    | —                                               | **$0.96** (**€0.89**) _(total $8.90)_ |

_(Note: Running `npm run stats:costs` prior to tagging `v2.20.0` attributes `$24.71 / €22.84` across 29 sessions to the untagged `v2.20.0` window because it also includes earlier post-`v2.19.0` sessions such as the Vercel decommission.)_

- **Approach Evaluation & Variance Notes (Why Actual `~$7.94` Exceeded the `$2.20–$3.20` Track B Estimate):**
  1. **Controller Context Accumulation (`$6.54` = 82% of `#C.1` spend):** The `$2.20–$3.20` baseline assumed `1.3M–1.8M` total input tokens. In practice, the single controller session accumulated **`3.34M` uncached + `9.66M` cached input tokens (~`13.0M` total)** across ~45+ tool turns because every turn re-sent a growing prefix: `AGENTS.md` mandatory Docs-First reads (`roadmap.md`, `overview.md`, `schema.md`, `roles-and-permissions.md`, 4 ADRs, `DEPLOYMENT.md`, `ci.yml`), 6 skill loads (`brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`, `documenting-feature-release`, `requesting-code-review`), interactive brainstorming/educational Q&A (pepper explanation, `"0123"` flow, already-logged-in session upgrade design), and multiple full verification runs (`check:all` × 3, `next build` × 2, `test:e2e` × 2, `docker-smoke.sh`).
  2. **Scope Expansion Beyond "3 Files / Zero Infra" (19 files touched, `+449 / -32` tracked LOC + 5 new files):** Choosing **Approach 2 (Fail-Closed Mandatory Production `PIN_PEPPER`)** plus **one-time legacy SHA-256 session invalidation** and **full release closeout** expanded the footprint far beyond `crypto.ts` + `auth.ts`: it required wiring `docker-compose.prod.yml`, `scripts/docker-smoke.sh`, `playwright.config.ts`, `e2eDb.ts`, `ADR 0018`, `.env.example`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/backing-services.md`, `docs/architecture/`, `CHANGELOG.md`, `archive-v2.20.0-completed.md`, and adding `#C.8` to `docs/roadmap.md`.
  3. **Gate Subagents Stayed Cheap & High-ROI (`$1.40` total):** The 3 fresh-context reviews (`$0.40 + $0.61 + $0.39 = $1.40`) matched the expected subagent budget while catching two real bugs (`e2eDb.ts` worker vs. `webServer` `PIN_PEPPER` drift and the OpenSSL `128 * r * (N + p + 2)` `maxmem` `RangeError` boundary).
  4. **Calibration Takeaway for Future Track B Estimates:** Budget Track B controller sessions at **`~$5.00–$8.00`** (reflecting ~10M+ cached/uncached input tokens from Docs-First reads, multi-skill ceremony, and repeated `check:all` / `test:e2e` loops) rather than `$2–$3`, reserving `$2–$3` strictly for tiny, non-interactive patches with zero docs/infra/release-closeout ceremony.
