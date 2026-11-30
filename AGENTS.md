<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Documentation & Architecture Guidelines

**<HARD-GATE> Mandatory Docs-First Rule (Always Consult Docs Before Code):**
Before answering questions, exploring the codebase, planning, modifying, or implementing any features, database models, or structural changes, the agent MUST ALWAYS consult the documentation in `docs/` first before searching or reading source code:

- **Roadmap & Feature Backlog (`docs/roadmap.md`):** The single source of truth for **active priorities and future backlog ONLY**. Completed milestones and release notes live in `CHANGELOG.md` and `docs/superpowers/feedback/archive-*.md`—never keep completed release summaries in `roadmap.md`. When picking up or finishing features, keep this document updated with their status. **Immediately track specs and plans:** As soon as a design spec or implementation plan is drafted or approved, update `docs/roadmap.md` to link directly to the spec/plan file and reflect its active state (e.g. `[ ] Spec Ready: docs/superpowers/specs/...`). **Archive Completed Items Immediately:** As soon as a roadmap item or feature is completed and shipped, remove it from `docs/roadmap.md` and archive its details into `docs/superpowers/feedback/archive-<milestone>-completed.md` (e.g. `archive-v1.1-completed.md`), keeping `docs/roadmap.md` strictly clean and free of completed historical clutter.
- **Changelog (`CHANGELOG.md`):** The single source of truth for released versions and historical release notes following the [Keep a Changelog](https://keepachangelog.com/) standard. When a milestone or release is tagged and shipped, summarize its notable user-facing and architectural changes here.
- **User Feedback & Remarks Lifecycle (`docs/superpowers/feedback/`):**
  - **NEVER append endlessly to a single feedback file.**
  - **Intake:** Record new testing remarks or feedback batches in dated files under `docs/superpowers/feedback/inbox/YYYY-MM-DD-<topic>.md`.
  - **Triage:** Distill actionable tasks into `docs/roadmap.md`.
  - **Archive:** When a milestone ships and its items are completed, archive the resolved items into `docs/superpowers/feedback/archive-<milestone>-completed.md` so that `docs/roadmap.md` stays lean, actionable, and free of historical clutter.
- **Architecture Overview (`docs/architecture/overview.md`):** Consult for high-level system design, service layer patterns, subsystem interactions, runtime execution boundaries (Browser vs. Server), and architectural invariants. **Strict Architectural Adherence:** All designs, specs, and plans must strictly adhere to the documented architectural invariants—specifically maintaining a single source of truth for domain state (no duplicate, parallel client state arrays) and node-based deterministic testing without unconfigured browser DOM dependencies.
- **Deployment Models & Hosting Guides (`DEPLOYMENT.md` & `docs/deployment/overview.md`):** Consult root `DEPLOYMENT.md` for step-by-step Vercel production hosting, storage, and secret setup. Consult `docs/deployment/overview.md` for deep compute models (standalone Docker vs. serverless execution), build steps, and migration pipelines. When adding new `process.env` keys or capability flags, update both guides and `.env.example`.
- **Infrastructure & Backing Services (`docs/infrastructure/overview.md`):** Consult for physical/cloud topologies, database connection pooling configurations, dual-mode asset storage (Vercel Blob vs. persistent volume mounts), and networking ingress.
- **API Documentation (`docs/api/openapi.yaml`):** All HTTP route handlers, parameters, payloads, response schemas, and status codes must be maintained directly in the OpenAPI 3.1 specification (`docs/api/openapi.yaml`) as the single source of truth. Avoid creating redundant markdown endpoint documentation.
- **Database Schema & ERD (`docs/database/schema.md`):** Consult for database models, relationships, field types, constraints, and cascading rules before writing Prisma migrations or queries.
- **Architecture Decision Records (`docs/adr/`):** Check existing ADRs to align with established architectural decisions, and document new significant decisions by adding records here. **Always use the template:** New ADRs must strictly follow the Pragmatic MADR format in `docs/adr/template.md`, including an explicit initiation date (`**Date:** YYYY-MM-DD`), deciders, decision drivers, considered options with pros/cons, decision outcome, consequences, and validation confirmation.
- **Maintain Documentation Consistency & Release Closeout:** Whenever making architectural changes, modifying the database schema in `prisma/schema.prisma`, or altering core services, update the corresponding documents (`docs/`, root `DEPLOYMENT.md`, `CHANGELOG.md`, `.env.example`) as part of the task. Before declaring any feature, bugfix, or plan complete, you MUST invoke the `documenting-feature-release` skill and fulfill its 6-gate checklist (including annotated Git release tagging).

## User Communication & Interaction Preferences

- **No Git Commits Without Explicit Consent:**
  - NEVER run `git commit` or create git commits unless the user has explicitly requested or consented to a commit.
  - Doing work, editing files, or running scripts does not imply permission to commit. Always ask first.

- **Skipping Vercel Builds on Non-Vercel Commits (`vercel.json`):**
  - `vercel.json` configures `ignoreCommand` to skip Vercel deployments whenever the latest commit message contains `[vercel skip]`, `[skip deploy]`, `[skip ci]`, or `[ci skip]`.
  - When pushing docs-only, Docker/Dokploy-only, or CI-only changes that should **not** trigger a Vercel build (while keeping GitHub Actions CI active), include **`[vercel skip]`** in the commit message (rather than creating a Git tag).

- **<HARD-GATE> Mandatory Git Pre-Flight & Branch Verification Protocol (Write & Change Tasks Only):**
  - **Scoped Strictly to Making Changes:** Only execute this check when preparing to modify files, write code, create branches, or execute an implementation plan. **NEVER** run git checks or branch verification for read-only inquiries, file reading, documentation reviews, answering questions, or conceptual exploration.
  - When a task requires writing or modifying code:
    1. Run `git status`, `git branch --show-current`, and `git fetch origin`.
    2. Check tracking status against `origin/main`.
    3. **The Branch Mismatch Stop Rule:** If the current branch is NOT `main` and its name does not literally match the user's requested task (or if it was already merged into `origin/main`), the agent is **STRICTLY FORBIDDEN** from proceeding with code or plans.
    4. When a mismatch or doubt exists, the agent MUST immediately halt and ask:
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

- **Mandatory Instant Feedback (WHAT and WHY):**
  - Before taking ANY action or executing ANY tool call (reading files, executing commands, searching, editing code, running tests, or dispatching subagents), you MUST provide instant message feedback to the user.
  - For every single step or action, explicitly state:
    - **WHAT** you are doing (the exact file, tool, command, or check).
    - **WHY** you are doing it (the rationale, objective, and purpose).
  - Never execute silent tool calls or chain multiple actions without prior explanation. The user must have continuous, real-time visibility into what you are doing and why.

- **Remarks Are for Discussion, Not Code:**
  - When the user shares a remark, observation, or critique (e.g., "this feels cheap", "I noticed X"), treat it as an invitation to discuss and explore options. **Never** treat remarks as a wildcard or automatic trigger to write/edit code. Always discuss and confirm intent first.

- **<HARD-GATE> Always Docs Before Code Invariant:**
  - Before inspecting source code, searching the codebase, or reviewing implementation files for ANY inquiry, task, or bugfix, the agent MUST ALWAYS consult the authoritative documentation under `docs/` first (specifically `docs/roadmap.md`, `docs/architecture/overview.md`, `docs/database/schema.md`, `docs/api/openapi.yaml`, `docs/adr/`, etc.).
  - NEVER scour the entire codebase, grep across source files, or inspect raw implementation components/schemas before reviewing the relevant documentation. The documentation is the authoritative single source of truth for high-level requirements and architecture. Code files should only be inspected after consulting docs, when specific low-level implementation details or contracts are not covered in `docs/`.

- **Strict Step-by-Step Plan Checklist Discipline:**
  - Whenever executing an implementation plan with tasks and checkboxes (`- [ ]`), you MUST update the plan markdown file (`docs/superpowers/plans/...`) to mark each step as complete (`- [x]`) **immediately after finishing it**, before proceeding to the next step or task. Never defer marking checkboxes to the end.

- **Uncompromising Architectural Quality & Good Design by Default:**
  - **Highest Engineering Standards Required:** Apply deep software engineering principles, robust domain modeling, and pure functional state management by default.
  - **Single Source of Truth Invariant:** Always design around an authoritative single source of truth (e.g., pure state reducers, unified collections). NEVER introduce duplicate, fragmented, or parallel state arrays/hooks that can diverge or require manual synchronization.
  - **Pure State Derivations:** Any filtered sub-lists, member counts, status badges, or button states must be purely derived functions of the primary state, never stored in separate sync variables.
  - **Root Cause Solutions Only:** Never propose or write superficial quick patches, symptom workarounds, or band-aids that paper over architectural flaws. If a domain or state model is fragmented, refactor it to a clean, unified architecture first.
  - **Zero External/DOM Test Dependencies:** Keep reducers and domain transformations 100% pure TypeScript, tested with high speed and determinism under Node.js in Vitest without relying on browser DOM emulation or mock-heavy harnesses.
  - **High-Value Tests Only (No Filler or Source-Scraping Tests):** Only write tests that verify real observable behavior, domain invariants, edge cases, failure modes, or critical config/gate contracts. NEVER write tautological tests, mock-everything tests, or brittle `fs.readFileSync`/regex assertions that merely check source code text or duplicate checks already enforced by `tsc`, `eslint`, `knip`, or `prettier`.
  - **Cross-Chunk In-Process Singletons:** In Next.js server runtimes, never use naive file-level singletons (`export const bus = new Bus()`) for shared in-memory infrastructure (such as event brokers or connection pools). Always anchor process-level brokers to `globalThis` to prevent silent instance divergence across Next.js Webpack chunk closures.
  - **Environment-Accurate Execution:** Never assume or hallucinate test libraries, runners, or dependencies; always inspect the actual repository configuration (`package.json`, test configs, and established codebase patterns) before drafting plans or writing code.
  - **Error-Safe Optimistic Updates:** Never dispatch an optimistic client state/reducer update before a Server Action resolves unless the failure path (`!res.success` or thrown error) explicitly rolls back the state. For low-frequency admin or dialog mutations, prefer awaiting `{ success: true }` before dispatching.
  - **Async Dialog & Submission Invariants:** Every UI component or handler tracking an in-flight submission flag (`isSubmitting`, `pendingId`, etc.) MUST reset it inside a `finally` block (never only on success), disable or guard close/cancel controls while in-flight, and reset transient validation/error state on every close path.
  - **Non-Fatal Cache Revalidation Isolation:** In Server Actions, keep `revalidatePath` / `revalidateTag` calls inside a dedicated inner `try { ... } catch {}` block—never inside the action's outer `try/catch` that converts exceptions into `{ success: false }`—so Vitest (`environment: "node"`) runs outside a Next.js request context do not fail falsely.
  - **Dependency Vulnerability & Zero-Allowlist Discipline:** Security advisories must never be prematurely hidden behind security scanner allowlists. Always attempt transitive package overrides (`package.json#overrides`) or non-breaking bumps first. The `audit-ci.json` allowlist must remain strictly empty by default. Any exception must be approved by the human partner, treated as temporary technical debt, and re-evaluated during every audit.

- **Mandatory Fresh-Context Subagent Reviews (Specs, Plans, Implementation):**
  - NEVER rely solely on same-session self-review for design specs, implementation plans, or completed implementations. Always dispatch a **fresh-context `general` subagent** to independently review the artifact against the actual repository before declaring a spec/plan ready or claiming implementation is complete.
  - Every spec and plan review (and final/per-task implementation review) MUST verify: (1) environment and dependencies (e.g. `package.json`, `vitest.config.ts`, `tsconfig.json`), (2) single-source-of-truth domain invariants, (3) unambiguous test steps with exact assertions/code, (4) type consistency across tasks, (5) edge case coverage, and (6) 1:1 traceability from every item in `Review Focus` and `Testing Strategy` to an explicit verification step (a behavioral or config-gate `it(...)` test where applicable, or the authoritative static gate such as `typecheck`, `lint`, `format:check`, or `knip`—never synthetic source-text regex tests). Explicitly confirm the fresh-context review findings to the user before starting implementation or closing out work.
