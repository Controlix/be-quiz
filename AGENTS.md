<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Documentation & Architecture Guidelines

**<HARD-GATE> Mandatory Docs-First Rule (Always Consult Docs Before Code):**
Before answering questions, exploring the codebase, planning, modifying, or implementing ANY inquiry, feature, bugfix, database model, or structural change, the agent MUST ALWAYS consult the authoritative documentation under `docs/` first (specifically `docs/roadmap.md`, `docs/architecture/overview.md`, `docs/database/schema.md`, `docs/api/openapi.yaml`, `docs/adr/`, etc.). NEVER scour or grep the codebase or inspect raw implementation files before reviewing the relevant docs; inspect code only after consulting `docs/` for low-level implementation details or contracts not covered there.

- **<HARD-GATE> Mandatory Off-the-Shelf & Adopt-First Rule (Adopt Before Build):**
  - Whenever exploring, brainstorming, architecting, or proposing solutions for ANY new feature, operational capability, diagnostic tool, or cross-cutting requirement (e.g., dashboards, analytics, monitoring, logging, rate limiting, authentication, feedback, queueing, storage):
  - The agent **MUST ALWAYS evaluate existing, battle-tested off-the-shelf tools, libraries, or standalone companion services FIRST** (e.g., Grafana, Metabase, PocketBase, Redis, established npm packages, Docker companion services) before proposing or writing custom application code. Adopting an off-the-shelf solution is the primary root-cause architectural pattern; bespoke domain code is reserved strictly for unique core quiz logic.
  - **Proposing custom in-app code or custom UI as the initial or sole option is STRICTLY FORBIDDEN.** The agent must first ask: _"Does a mature off-the-shelf tool or library already solve this without us having to build and maintain custom UI, queries, API endpoints, and tests?"_
  - Only propose custom in-app implementations if an off-the-shelf solution has been explicitly evaluated and shown to be demonstrably unsuitable, excessively resource-heavy for the VPS, or incompatible with the project's architectural invariants.

- **Documentation Folder & Archive Convention (`docs/`):**
  - `docs/` separates **current** documentation from **history**:
    - **Active / Current:** `docs/roadmap.md` (active backlog only), `docs/architecture/`, `docs/database/`, `docs/api/`, `docs/infrastructure/`, `docs/deployment/`, and `docs/adr/`.
    - **Historical / Superseded (`archive/`):** Any `docs/<topic>/archive/` subfolder (e.g., `docs/deployment/archive/`) holds retired or superseded documents for historical reference only—**never** treat files inside an `archive/` folder as current requirements or active setup instructions.
    - **Superpowers Lifecycle (`docs/superpowers/`):** `specs/`, `plans/`, `reviews/`, `audit/`, and `feedback/` (`inbox/` for raw intake, `archive-*.md` for completed or retired roadmap/feedback items).
- **Roadmap & Feature Backlog (`docs/roadmap.md`):** The single source of truth for **active priorities and future backlog ONLY**. Completed milestones and release notes live in `CHANGELOG.md` and `docs/superpowers/feedback/archive-*.md`. Keep `docs/roadmap.md` updated with active work, link specs/plans immediately once drafted or approved (e.g. `[ ] Spec Ready: docs/superpowers/specs/...`), and archive completed items immediately upon shipping.
- **Changelog (`CHANGELOG.md`):** The single source of truth for released versions and historical release notes following the [Keep a Changelog](https://keepachangelog.com/) standard. Summarize notable user-facing and architectural changes here when a release ships.
- **User Feedback & Remarks Lifecycle (`docs/superpowers/feedback/`):**
  - **NEVER append endlessly to a single feedback file.** Record new feedback batches under `docs/superpowers/feedback/inbox/YYYY-MM-DD-<topic>.md`, triage actionable items into `docs/roadmap.md`, and archive completed milestone items into `docs/superpowers/feedback/archive-<milestone>-completed.md`.
- **Architecture Overview (`docs/architecture/overview.md`):** Consult for high-level system design, service layer patterns, subsystem interactions, runtime execution boundaries (Browser vs. Server), and architectural invariants. All designs, specs, and plans must adhere to these invariants.
- **Deployment Models & Hosting Guides (`DEPLOYMENT.md` & `docs/deployment/overview.md`):** Consult root `DEPLOYMENT.md` for step-by-step Dokploy / Docker Compose production hosting, storage, and secret setup (the preferred production strategy). Consult `docs/deployment/overview.md` for deep compute models (standalone Docker vs. serverless preview execution), build steps, and migration pipelines. When adding new `process.env` keys or capability flags, update `DEPLOYMENT.md`, `docs/deployment/overview.md`, and `.env.example`.
- **Infrastructure & Backing Services (`docs/infrastructure/overview.md` & `docs/infrastructure/backing-services.md`):** Consult `overview.md` for the live production provider/DNS topology schematic; consult `backing-services.md` for database connection pooling, rate-limit persistence, dual-mode asset storage, ingress, and outbound egress hosts. Update both whenever hosting, DNS, storage, backups, rate limiting, or egress dependencies change.
- **API Documentation (`docs/api/openapi.yaml`):** Maintain all HTTP route handlers, parameters, payloads, response schemas, and status codes directly in `docs/api/openapi.yaml` as the single source of truth. Avoid creating redundant markdown endpoint documentation.
- **Database Schema & ERD (`docs/database/schema.md`):** Consult for database models, relationships, field types, constraints, and cascading rules before writing Prisma migrations or queries.
- **Architecture Decision Records (`docs/adr/`):** Always consult existing ADRs before designing or implementing features to verify alignment with established architectural invariants. **Every design spec (`docs/superpowers/specs/*.md`) MUST include an `ADR Compliance` check** listing the relevant accepted ADRs verified against the proposal and explicitly evaluating whether a new, amended, or superseding ADR is required. A **new ADR is required** whenever a proposal: (a) introduces a new cross-cutting runtime dependency or backing mechanism (e.g., rate limiter, parser, cache/storage layer), (b) establishes or changes a system-wide security, auth, deployment, or testing invariant, or (c) decides among competing architectural options whose trade-offs persist across future features. Never contradict an accepted ADR silently—when a decision changes or a trigger applies, create or update an ADR using the Pragmatic MADR format in `docs/adr/template.md` (including explicit `**Date:** YYYY-MM-DD`, deciders, decision drivers, options with pros/cons, outcome, consequences, and validation confirmation).
- **Maintain Documentation Consistency & Release Closeout:** Whenever making architectural changes, modifying `prisma/schema.prisma`, or altering core services or deployment/infrastructure topology, update the corresponding documents (`docs/architecture/overview.md`, `docs/infrastructure/`, `docs/deployment/`, `docs/database/schema.md`, `docs/api/openapi.yaml`, `docs/adr/`, root `DEPLOYMENT.md`, `CHANGELOG.md`, `.env.example`) as part of the task. Before declaring any feature, bugfix, or plan complete, invoke the `documenting-feature-release` skill and fulfill its 6-gate checklist (always obtaining explicit user confirmation before executing Git release tags or commits per global user preferences).

## Project Workflow & Engineering Invariants

- **<HARD-GATE> Mandatory Git Pre-Flight & Branch Verification Protocol (Write & Change Tasks Only):**
  - **Scoped Strictly to Making Changes:** Only execute this check when preparing to modify files, write code, create branches, or execute an implementation plan. **NEVER** run git checks or branch verification for read-only inquiries, file reading, documentation reviews, answering questions, or conceptual exploration.
  - When a task requires writing or modifying code:
    1. Run `git status`, `git branch --show-current`, and `git fetch origin`.
    2. Check tracking status against `origin/main`.
    3. **The Branch Mismatch Stop Rule:** If the current branch is NOT `main` and its name does not literally match the user's requested task (or if it was already merged into `origin/main`), the agent is **STRICTLY FORBIDDEN** from proceeding with code or plans.
    4. When a mismatch or doubt exists, immediately halt and ask:
       ```
       ⚠️ Git Pre-Flight Check:
       - Active Branch: [branch-name] (remote status: [synced/ahead/behind])
       - Requested Task: [user task]
       - Mismatch Warning: Active branch does not match requested task.

       How should we proceed?
       1. Switch to main (pulling latest)
       2. Create a new branch: feat/[task-name]
       3. Continue on [branch-name]
       ```
    5. **Zero Assumptions on Git State:** NEVER assume an existing checked-out branch is intended. When in doubt, ALWAYS ask before doing any work.

- **Remarks Are for Discussion, Not Code:**
  - When the user shares a remark, observation, or critique (e.g., "this feels cheap", "I noticed X"), treat it as an invitation to discuss and explore options. **Never** treat remarks as an automatic trigger to write/edit code. Always discuss and confirm intent first.

- **Strict Step-by-Step Plan Checklist Discipline:**
  - Whenever executing an implementation plan with tasks and checkboxes (`- [ ]`), update the plan markdown file (`docs/superpowers/plans/...`) to mark each step as complete (`- [x]`) **immediately after finishing it**, before proceeding to the next step or task.

- **Codebase-Specific Engineering & Testing Standards:**
  - **Vitest Node Runtime & Static-Gate Boundaries:** Keep reducers and domain transformations 100% pure TypeScript tested in Vitest under Node.js (`environment: "node"`). Verify UI markup with `renderToStaticMarkup` rather than `fs.readFileSync` source-scraping, and do not write tests that duplicate checks already enforced by `tsc`, `eslint`, `knip`, or `prettier`. Local/operational CLI utility scripts under `scripts/` do NOT require unit tests and remain excluded from Vitest and SonarQube Cloud coverage (`sonar.coverage.exclusions`).
  - **Environment-Accurate Execution:** Never assume test libraries, runners, or dependencies; inspect `package.json`, `vitest.config.ts`, and `tsconfig.json` before drafting plans or writing code.
  - **Error-Safe Optimistic Updates:** Never dispatch an optimistic client state/reducer update before a Server Action resolves unless the failure path (`!res.success` or thrown error) explicitly rolls back the state. For low-frequency admin or dialog mutations, prefer awaiting `{ success: true }` before dispatching.
  - **Async Dialog & Submission Invariants:** Every UI component or handler tracking an in-flight submission flag (`isSubmitting`, `pendingId`, etc.) MUST reset it inside a `finally` block (never only on success), disable or guard close/cancel controls while in-flight, and reset transient validation/error state on every close path.
  - **Non-Fatal Cache Revalidation Isolation:** In Server Actions, keep `revalidatePath` / `revalidateTag` calls inside a dedicated inner `try { ... } catch {}` block—never inside the action's outer `try/catch` that converts exceptions into `{ success: false }`—so Vitest (`environment: "node"`) runs outside a Next.js request context do not fail falsely.
  - **Dependency Vulnerability & Zero-Allowlist Discipline:** Attempt transitive package overrides (`package.json#overrides`) or non-breaking bumps before allowlisting advisories. Keep `audit-ci.json` `allowlist: []` strictly empty unless explicitly approved by the human partner.

- **Mandatory Fresh-Context Subagent Reviews (Specs, Plans, Implementation):**
  - NEVER rely solely on same-session self-review for design specs, implementation plans, or completed implementations. Always dispatch a **fresh-context `general` subagent** to independently review the artifact against the actual repository before declaring a spec/plan ready or claiming implementation is complete.
  - Every spec and plan review (and final/per-task implementation review) MUST verify: (1) environment and dependencies (`package.json`, `vitest.config.ts`, `tsconfig.json`), (2) single-source-of-truth domain invariants, (3) alignment with accepted ADRs in `docs/adr/` **and** explicit evaluation against the New-ADR Triggers (new runtime dependency/backing mechanism, system-wide security/auth/deployment/testing invariant, or lasting multi-option architectural trade-off), (4) unambiguous test steps with exact assertions/code, (5) type consistency across tasks, (6) edge case coverage, and (7) 1:1 traceability from every item in `Review Focus` and `Testing Strategy` to an explicit verification step (a behavioral or config-gate `it(...)` test where applicable, or the authoritative static gate such as `typecheck`, `lint`, `format:check`, or `knip`—never synthetic source-text regex tests). Explicitly confirm the fresh-context review findings to the user before starting implementation or closing out work.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
