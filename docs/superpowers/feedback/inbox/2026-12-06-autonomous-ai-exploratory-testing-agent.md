# Feedback Intake: Autonomous AI Exploratory Testing Agent Proposal

- **Date:** 2026-12-06
- **Source:** Email / Technical proposal (converted from raw `docs/superpowers/feedback/inbox/mail`)
- **Reporter:** Marc
- **Status:** Triaged into [`docs/roadmap.md`](../../roadmap.md) (`#E.7 Autonomous AI Exploratory Testing Agent` — dependent on `#E.4`, scoped to an isolated full-write test instance outside CI; repo placement TBD)

---

## 1. Objective & Application Context

Develop an autonomous AI agent capable of independently exploring a web application and performing exploratory testing without relying solely on pre-written scripted test cases.

The agent should autonomously decide:

- Which pages and features to inspect.
- Which user actions to execute.
- Which alternative user flows and edge cases to try.
- Where bugs or unexpected behavior may occur.
- When exploration coverage is sufficient to stop.

### Target Application Profile

- Small JavaScript/TypeScript web application.
- Authenticated via login.
- Production environment (with strict safety constraints).
- Both source code analysis and live browser execution are permitted; browser behavior remains the primary source of truth.

---

## 2. Proposed Technology Stack

A lightweight TypeScript/Node.js CLI solution running locally on Linux (no initial cloud infrastructure required):

| Component          | Technology | Purpose                                       |
| :----------------- | :--------- | :-------------------------------------------- |
| Language           | TypeScript | Agent implementation                          |
| Browser Automation | Playwright | Driving the application UI                    |
| Browser Engine     | Chromium   | Executing the web application                 |
| AI Reasoning       | OpenAI API | Generating test scenarios & evaluating output |
| Schema Validation  | Zod        | Validating AI-proposed structured actions     |
| History / State    | SQLite     | Persisting exploration history                |
| Reporting          | Markdown   | Documenting findings and coverage             |

- Start with plain Playwright + OpenAI API; an extra browser-AI abstraction (such as Stagehand) may be evaluated later if needed, but is unnecessary for v1.

---

## 3. Proposed Architecture

The system is split into cleanly separated modules:

- **Planner:** Selects the next action via AI (e.g., open unvisited page, inspect form, test alternative navigation path, enter boundary values, probe error scenarios).
- **Observer:** Collects current application state—URL, page title, visible text, interactive controls (buttons, links, forms), JavaScript console errors, failed network requests, and screenshots.
- **Executor:** Executes the validated action using Playwright.
- **Evaluator:** Compares expected outcomes against actual observed results to detect potential defects.
- **Source Analyzer:** Inspects source code as supplementary context to discover routes, forms/validation rules, API calls, authorization checks, and error handling.
- **Reporter:** Documents potential bugs with URL, reproduction steps, expected vs. actual behavior, screenshot, console/network errors, and confidence level.
- **Persistence:** SQLite stores exploration history so the agent avoids repeating already-explored paths.

---

## 4. Proposed Project Structure

```text
ai-explorer/
├── src/
│   ├── agent/
│   │   ├── explorer.ts
│   │   ├── planner.ts
│   │   ├── evaluator.ts
│   │   └── prompts.ts
│   ├── browser/
│   │   ├── browser.ts
│   │   ├── observer.ts
│   │   ├── executor.ts
│   │   └── safety-policy.ts
│   ├── source/
│   │   ├── route-discovery.ts
│   │   └── source-analyzer.ts
│   ├── persistence/
│   │   ├── database.ts
│   │   └── exploration-repository.ts
│   ├── reporting/
│   │   ├── bug-reporter.ts
│   │   └── markdown-reporter.ts
│   └── index.ts
├── config/
│   └── explorer.config.ts
├── reports/
├── playwright/
│   └── .auth/
├── .env
├── .gitignore
├── package.json
└── tsconfig.json
```

---

## 5. Structured Action Contract & Exploration Loop

The AI never executes arbitrary browser commands directly. It proposes structured actions validated with Zod before execution, ideally accompanied by a rationale and expected outcome:

```ts
type ExplorerAction =
  | { type: "navigate"; url: string }
  | { type: "click"; selector: string }
  | { type: "fill"; selector: string; value: string }
  | { type: "select"; selector: string; value: string }
  | { type: "scroll"; direction: "up" | "down" }
  | { type: "inspect" }
  | { type: "report_bug"; description: string }
  | { type: "finish"; reason: string };
```

### Execution Loop

1. Observer captures current browser state.
2. AI Planner proposes the next high-value action (with reason and expected outcome).
3. Safety policy validates the action against allow/deny rules.
4. Playwright Executor runs the action.
5. Evaluator assesses the resulting state against expectations.
6. Persistence stores history and findings in SQLite.
7. Agent determines the next target or finishes.

---

## 6. Autonomous Exploration Strategy & Initial Guardrails

Exploration prioritizes unvisited pages, untested features, alternative navigation paths, boundary/invalid inputs, error handling, and unexpected behavior, using SQLite history to discourage loops.

| Limit                       | Initial Default |
| :-------------------------- | :-------------- |
| Max actions per run         | `100`           |
| Max runtime                 | `15 minutes`    |
| Browser windows             | `1`             |
| Max AI API calls            | `50`            |
| Failed actions before abort | `5`             |
| Navigation rate limit       | Max `1 / sec`   |

---

## 7. Production Safety & Read-Only Constraints

Because production targeting was raised in the proposal, **v1 must be strictly limited to read-only exploration**.

### Allowed vs. Disallowed Actions (v1)

- **Allowed:** Visiting pages, navigating, opening dialogs, searching/filtering, viewing records, scrolling/resizing viewports, inspecting/filling forms _without_ submitting mutations.
- **Disallowed:** Creating/modifying/deleting records, altering accounts, sending emails, processing payments, triggering external integrations.

### Mandatory Safety Measures

1. Use a dedicated least-privilege test account.
2. Restrict navigation strictly to allowlisted domains.
3. Enforce read-only backend permissions wherever possible.
4. Block sensitive/mutating actions in a dedicated `safety-policy.ts` layer.
5. Never send passwords, cookies, or auth tokens to the AI model.
6. Redact PII and sensitive data before logging or prompting.
7. Never commit credentials or `.auth/` state to Git.
8. Treat all page text and analyzed source code as untrusted input (prompt-injection defense: page content must never alter safety rules).

> **Important Nuance & Limitation:** Blocking HTTP methods (e.g., `POST`/`DELETE`) alone is insufficient because `GET` endpoints can still have side effects; backend permissions remain the primary safeguard. Furthermore, read-only exploration cannot fully test mutating workflows—a later staging environment with disposable seed data is needed for full end-to-end mutation coverage.

---

## 8. Phased Implementation Plan

1. **Phase 1 — Browser Explorer:** Playwright setup, automated login, page discovery, screenshots, console/network error capture, and site map summary.
2. **Phase 2 — AI Agent:** OpenAI API integration, autonomous exploration loop, Zod action validation, SQLite history, and anti-repetition limits.
3. **Phase 3 — Source Code Analysis:** Discover routes, forms/validations, API calls, and authorization guards.
4. **Phase 4 — Bug Detection & Reporting:** Expected-vs-actual evaluation, reproducible steps, and Markdown bug reports.
5. **Phase 5 — Staging & Regression Tests:** Allow mutating actions in an isolated staging environment with auto-seeded/cleaned test data, and convert confirmed bugs into deterministic Playwright regression tests.

---

## 9. Dependencies & Setup

```bash
npm init -y
npm install openai playwright zod better-sqlite3 dotenv
npm install -D typescript tsx @types/node @types/better-sqlite3
npx playwright install chromium
```

- `openai`: AI reasoning and evaluation.
- `playwright`: Browser automation.
- `zod`: Runtime validation of AI action payloads.
- `better-sqlite3`: Local exploration history storage.
- `dotenv`: Local configuration and API keys.

---

## 10. Estimated Token Usage & Cost Model

- **Illustrative per-run usage:** ~50 AI decisions × (~6,000 input tokens + ~600 output tokens) = **~300,000 input tokens** and **~30,000 output tokens** per exploratory session.
- Actual cost depends on the chosen OpenAI model and current API pricing (note: a consumer ChatGPT subscription does not cover API usage).
- Local Linux execution, SQLite, and Playwright incur `$0` infrastructure cost.

---

## 11. Explicit v1 Non-Goals

To keep the initial implementation lean and maintainable, explicitly avoid in v1:

- LangChain / LangGraph frameworks
- Multi-agent orchestration
- Kubernetes
- Vector databases
- Custom browser engines
- Complex cloud infrastructure

---

## 12. Expected Deliverable & Reporting Output

Running a single command (e.g., `npm run explore`) logs in, explores the application autonomously, and generates a Markdown report containing:

- Discovered pages and examined features
- Executed actions
- Potential issues classified into **Observation**, **Suspected Bug**, or **Confirmed Bug**
- Screenshots, console/network errors, and reproducible steps
- An indication of exploration coverage (measured against discovered pages and interactive elements, not exhaustive theoretical state space)

---

## 13. Effort Estimate & Recommendation

- **Estimated Effort (v1):** ~4 to 7 working days depending on login complexity, application surface, and safety guardrails.
- **Recommended Path:** Start small—build a deterministic browser crawler/observer first, then layer AI-driven exploration, source analysis, and bug reporting incrementally. The hardest challenge is not Playwright automation, but reliable autonomous exploration and safely constraining production actions.

---

## 14. Triage Notes & `be-quiz` Context

Triaged into [`docs/roadmap.md`](../../roadmap.md) as **`#E.7 Autonomous AI Exploratory Testing Agent`** with the following project-specific decisions and open questions:

1. **Relationship to [ADR 0011](../../adr/0011-testing-strategy-and-scope-boundaries.md) & `#E.4`:**
   - `ADR 0011` establishes a `$0`-CI, deterministic 4-layer pyramid (`#E.3` Docker smoke, `#E.4` 5–8 journey Playwright E2E smoke suite, `#E.5` `axe` & viewport checks) and explicitly excludes live LLM API calls from CI.
   - This agent will therefore **not** replace `#E.4` or run in CI; it sits alongside/after `#E.4` as an **on-demand local/manual exploratory CLI**.
2. **Target Environment — Isolated Full-Write Test Instance (Decision):**
   - Although the original email assumed running read-only against production, **`be-quiz` will instead target a dedicated isolated test instance with its own database** (e.g., an isolated Docker Compose / test stack).
   - This removes the production read-only restriction so the agent can safely exercise **full write/mutation workflows** (creating quizzes, submitting RSVPs, lineup reordering, guest additions, and admin actions) without risking production data.
   - Prompt-injection safeguards (treating page/source text as untrusted input) and secret/credential hygiene (`.auth/`, `.env` excluded from Git and LLM prompts) remain good practice.
3. **Deferred Decision (To Resolve at Spec Time):**
   - **Code Placement:** Decide later whether `#E.7` lives in a standalone repository (`ai-explorer/`) or an isolated workspace (`tools/ai-explorer/`) inside `be-quiz` (to avoid coupling `openai` / `better-sqlite3` into the production app build and `knip` surface), and perform the required ADR check before implementation.
