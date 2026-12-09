# Feedback Intake: On-Demand Penetration Testing (Strix Open Source)

- **Date:** 2026-12-09
- **Source:** Roadmap / security testing discussion
- **Reporter:** Marc
- **Status:** Triaged into [`docs/roadmap.md`](../../roadmap.md) (`#E.9 On-Demand Penetration Testing (Strix Open Source)` in Tier 5; aligned with [`ADR 0011`](../../adr/0011-testing-strategy-and-scope-boundaries.md))

---

## Objective & Motivation

Complement existing static security gates (`CodeQL`, `Gitleaks`, `secretlint`, `audit-ci`), unit/integration authorization tests, and the `v2.10.0` hardening (`#C.5` / `#C.6`) with **dynamic, AI-assisted penetration testing** using the Apache-2.0 open-source **Strix** agent (`usestrix/strix`).

Whereas `#E.7` (_Autonomous AI Exploratory Testing Agent_) focuses on functional UX/regression discovery, `#E.9` focuses specifically on adversarial security probing—testing authentication boundaries, PIN cooldowns, BOLA/IDOR, file upload validation, SSRF, and injection across Next.js App Router pages, Server Actions, and `docs/api/openapi.yaml` endpoints.

---

## Key Requirements & Safety Constraints

1. **Tooling & Zero Production App Bloat:**
   - Use `usestrix/strix` (`pip install strix-agent` + isolated Docker sandbox) externally with BYO model credentials (OpenAI, Gemini, Anthropic, or local Ollama/vLLM).
   - Add **zero** runtime or dev npm dependencies to `package.json` and zero footprint to the production `Dockerfile` image.
2. **Alignment with `ADR 0011` (On-Demand / Pre-Release, Not Blocking PR CI):**
   - Per `ADR 0011`, GitHub Actions CI remains deterministic and `$0` (excluding recurring LLM API calls). `#E.9` runs as an **on-demand local/pre-release workflow** (with `$0` deterministic scanners like Nuclei/OWASP ZAP optional if a CI DAST step is ever desired later).
3. **Isolated Test Target Only (Never Production):**
   - Target a **disposable local or Docker Compose test instance** (`http://localhost:3000` with dedicated test DB and `/uploads` volume)—never live `be-quiz.marcbogaerts.be`—so probes do not pollute production data, trigger Traefik `be-quiz-ratelimit` / `RateLimiterPrisma` lockouts for teammates, or consume production AI Vision quota.
   - Because Strix mounts local repository directories **writable**, run against a clean Git worktree/copy or pair URL + `docs/api/openapi.yaml` without leaving unreviewed workspace edits.
4. **Deliverable Scope (When Spec'd):**
   - Document a repeatable runbook / isolated Compose test profile and wrapper script (e.g. `docs/deployment/` or `scripts/`) for running Strix against `be-quiz`, redacting secrets, and triaging findings into deterministic Vitest/Playwright regression tests.
