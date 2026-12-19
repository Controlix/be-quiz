# ADR 0015: Hybrid Type-Aware ESLint, Vitest V8 Coverage, and SonarQube Cloud CI Quality Gates

**Date:** 2026-12-12  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

Following the adoption of local-first quality gates ([ADR 0004](0004-code-quality-and-security-tooling.md)), GitHub Actions PostgreSQL CI ([ADR 0005](0005-ci-postgresql-service-container.md)), and the 4-layer testing pyramid ([ADR 0011](0011-testing-strategy-and-scope-boundaries.md)), `npm run check:all` enforced TypeScript compilation, Vitest tests, Prettier formatting, syntax-only ESLint (`tseslint.configs.recommended`), Knip dead-code analysis, `secretlint`, and `audit-ci`.

However, running **SonarQube Cloud** (`Controlix_be-quiz`, Automatic Analysis on `main`) surfaced **33 open issues** (`Reliability: C`, `Security: C`), **5.0% code duplication**, and **0% reported test coverage**. Specifically:

1. Syntax-only ESLint missed floating/unhandled promises, unsafe `any` propagation, ReDoS regex patterns, and JSX accessibility defects until post-push SonarCloud analysis.
2. Vitest had no coverage provider or minimum thresholds wired into `npm run check:all`, and no `lcov.info` artifact was uploaded to SonarQube Cloud.
3. SonarCloud Automatic Analysis runs without build/test artifacts and is mutually exclusive with CI-based scanning (`SonarSource/sonarqube-scan-action`).
4. Container/CI dependency installation (`npm ci`) and unpinned workflow action tags (`gitleaks/gitleaks-action@v3`) left supply-chain hardening findings open.

We needed a unified quality-gate architecture (`#E.8`) that catches reliability, security, and accessibility defects locally before push while giving SonarQube Cloud real test coverage and Quality Gate authority on pull requests.

## Decision Drivers

- **Local-First Shift-Left Feedback (`ADR 0004`):** Catch floating promises, unsafe types, ReDoS patterns, JSX accessibility issues, and coverage regressions during `npm run check:all` and pre-commit hooks—not only after pushing to GitHub.
- **Node-Native Ergonomics & Zero Peer Conflicts:** Stay 100% Node-native locally without Docker/Go/Rust linter binaries (`shellcheck`, `hadolint`), without ESLint 10 peer dependency conflicts (`eslint@^10.16.0`), and without populating `audit-ci.json` `allowlist: []`.
- **Keep Vitest Fast & Pure Node (`ADR 0003`, `ADR 0011`):** Maintain `environment: "node"` without introducing `jsdom` or `@testing-library/react`, and exclude App Router SSR shells (`page`, `layout`, `loading`, `error`, `not-found`) already guarded by `docker-smoke` and planned Playwright flows (`#E.4`).
- **Free, Low-Overhead Duplication & Multi-Language Scanning:** Avoid self-hosting a 2–4 GB SonarQube Community container on the Dokploy VPS (`ADR 0010`) or maintaining duplicate local `jscpd` rules alongside SonarQube Cloud.
- **Untrusted Fork / Dependabot PR Safety:** Never break Dependabot or fork PR builds when repository secrets (`SONAR_TOKEN`) are absent.

## Considered Options

1. **Option 1: Node-Native Local-Only Gates (`recommendedTypeChecked` + `eslint-plugin-sonarjs` + `@vitest/coverage-v8` + `jscpd`, No SonarCloud CI)**
   - _Pros:_ Zero external CI tokens or SonarCloud settings changes; all checks run offline.
   - _Cons:_ Leaves SonarQube Cloud (`Controlix_be-quiz`) showing 0% coverage without PR Quality Gate decoration, misses multi-language scanning for `Dockerfile`/shell/YAML, and requires maintaining a separate local `jscpd` threshold config.
2. **Option 2: Coverage-Only SonarCloud CI Upload (Keep Syntax-Only ESLint)**
   - _Pros:_ Minimal changes to `eslint.config.mjs` and existing `src/` code.
   - _Cons:_ Violates local-first shift-left verification (`ADR 0004`); developers would still discover unhandled promises, ReDoS regexes, and JSX accessibility defects only after CI pushes to SonarCloud.
3. **Option 3: Hybrid Type-Aware ESLint + `eslint-plugin-sonarjs` + Vitest V8 Coverage + SonarQube Cloud CI (Selected)**
   - _Pros:_ Enforces `tseslint.configs.recommendedTypeChecked` + `eslint-plugin-sonarjs` + `@vitest/coverage-v8` (`lcov.info` + calibrated thresholds) locally in `npm run check:all` while delegating cross-file duplication, `Dockerfile`/shell/YAML scanning, and PR Quality Gate enforcement (`sonar.qualitygate.wait=true`) to CI-based `SonarSource/sonarqube-scan-action`. Zero ESLint 10 peer conflicts and zero extra VPS infrastructure.
   - _Cons:_ Requires fixing existing `src/`/`scripts/` `no-unsafe-*` and Sonar baseline findings upfront, maintaining `sonar-project.properties` coverage exclusion parity with `vitest.config.ts`, storing `SONAR_TOKEN` in GitHub Actions secrets, and disabling SonarCloud Automatic Analysis in repository administration.

## Decision Outcome

We chose **Option 3 (Hybrid Type-Aware ESLint + `eslint-plugin-sonarjs` + Vitest V8 Coverage + SonarQube Cloud CI)** because it delivers fast, Node-native shift-left enforcement in `npm run check:all` while feeding deterministic `coverage/lcov.info` into SonarQube Cloud for PR Quality Gates and multi-language SAST/duplication analysis at `$0` hosting cost.

### Key Architectural & Operational Invariants Established

1. **Type-Aware ESLint Scope Split (`eslint.config.mjs`):** `tseslint.configs.recommendedTypeChecked` (with `projectService: true`) and `sonarjs.configs.recommended` are enforced strictly across `src/**` and `scripts/**`. Only `@typescript-eslint/no-unsafe-*` and `@typescript-eslint/unbound-method` are relaxed in `tests/**/*.{ts,tsx}` (keeping `no-floating-promises` and `no-misused-promises` active everywhere), and `**/*.{js,mjs}` uses `disableTypeChecked`.
2. **Coverage & Exclusion Parity (`vitest.config.ts` ↔ `sonar-project.properties`):** `npm run test:coverage` runs inside `npm run check:all` using `@vitest/coverage-v8` (`environment: "node"`, emitting `coverage/lcov.info`) with calibrated baseline thresholds (`lines: 60`, `statements: 59`, `functions: 49`, `branches: 58`). Both `vitest.config.ts` and `sonar-project.properties` (`sonar.coverage.exclusions`) exclude non-unit SSR entrypoints (`src/**/*.d.ts`, `src/app/**/{page,layout,loading,error,not-found}.tsx`, `src/instrumentation.ts`); `sonar.coverage.exclusions` additionally excludes browser-interaction client components (`src/components/**`) and middleware (`src/proxy.ts`) whose interactive/HTTP behavior is verified by `docker-smoke` and planned Playwright flows (`#E.4`, `ADR 0011`) rather than Vitest `node` tests—allowing the SonarCloud Free plan's fixed `Sonar way` (`>= 80%` New Code coverage) gate to enforce `>= 80%` across all backend/domain/service/action/API layers while `src/components/**` and `src/proxy.ts` remain fully analyzed in `sonar.sources` for bugs, security, accessibility, complexity, and duplication (and locally gated in `vitest.config.ts`). `sonar.cpd.exclusions=tests/**` isolates repetitive test fixtures from production duplication metrics.
3. **CI-Only SonarCloud Analysis & Fork Safety (`.github/workflows/ci.yml`):** SonarQube Cloud runs via `SonarSource/sonarqube-scan-action` (pinned by full commit SHA) inside the `validate` job with `fetch-depth: 0`, job-level `SONAR_TOKEN`, and `if: ${{ env.SONAR_TOKEN != '' }}` so Dependabot/fork PRs without secrets skip the scan cleanly instead of failing CI. SonarCloud **Automatic Analysis** must remain disabled (`Administration -> Analysis Method`) because it is mutually exclusive with CI-based scanning.
4. **Hardened Dependency Install & Pinned Actions (`Dockerfile`, `.github/workflows/`):** Both CI and `Dockerfile` `deps` run `npm ci --ignore-scripts`. `Dockerfile` `deps` explicitly invokes `node node_modules/@prisma/engines/scripts/postinstall.js` so the offline `migrator` stage retains `schema-engine` without executing arbitrary third-party install scripts, while `Dockerfile` `builder` and CI invoke `./node_modules/.bin/*` directly (`prisma`, `next`, `tsx`) instead of `npx`. Third-party security/SAST GitHub Actions (`sonarqube-scan-action`, `gitleaks-action`) are pinned to full commit SHAs.
5. **No Hardcoded Local LAN Origins (`src/lib/devOrigins.ts`, `next.config.ts`):** Development `allowedDevOrigins` merges fixed safe defaults (`["tinyx.local", "*.local", "localhost"]`) with optional comma-separated `DEV_ALLOWED_ORIGINS` from the environment rather than committing private LAN IP addresses.

## Consequences

- **Positive:**
  - Floating promises, ReDoS regexes, JSX accessibility issues, unsafe `any` handling, and coverage regressions fail fast locally in `npm run check:all`.
  - SonarQube Cloud (`Controlix_be-quiz`) receives deterministic Vitest `lcov.info` coverage, enforces `sonar.qualitygate.wait=true` on PRs/pushes, and scans `Dockerfile`, shell scripts, and workflows.
  - All 33 baseline SonarCloud issues and top `src/` duplication hotspots (`rsvpActions.ts`, `upload-flyer` / `extract` routes) were resolved at root cause while preserving `ADR 0002` core isolation (`upload-flyer` has zero `@/features/vision` imports) and keeping `audit-ci.json` `allowlist: []` empty.
- **Negative / Trade-offs:**
  - `npm run lint` and `npm run check:all` require slightly more runtime (`projectService` type checking + V8 coverage collection), while inner-loop `npm run test` stays fast without coverage overhead.
  - Coverage exclusions in `vitest.config.ts` and `sonar-project.properties` must be updated together whenever new App Router convention files or instrumentation entrypoints are added.
  - Requires one-time manual repository configuration (`SONAR_TOKEN` GitHub Actions secret and disabling SonarCloud Automatic Analysis).

## Validation & Confirmation

- Validated on 2026-12-12 during `#E.8` (`v2.14.0`) implementation via:
  - Empirical baseline measurement and threshold calibration in `vitest.config.ts` (`lines: 60`, `statements: 59`, `functions: 49`, `branches: 58`) emitting `coverage/lcov.info`.
  - Regression unit, API, and `renderToStaticMarkup` tests covering linear-time ReDoS resistance (`tests/ui/formValidation.test.ts`, `tests/services/visionService.test.ts`), rejection-safe `after()` promise handling (`tests/unit/rateLimit.test.ts`, `tests/lib/events-serverless.test.ts`), `parseAllowedDevOrigins` (`tests/unit/devOrigins.test.ts`), `extract` capability-before-quota ordering (`tests/api/extract.test.ts`), `upload-flyer` core isolation (`tests/api/upload-flyer.test.ts`), and accessible labels/buttons/no-`autoFocus` (`tests/components/AuthPinAccessibility.test.tsx`, `tests/components/AddGuestDialog.test.tsx`, `tests/ui/adminFeedbackView.test.tsx`).
  - `./scripts/docker-smoke.sh` verifying multi-stage `Dockerfile` (`npm ci --ignore-scripts` + `@prisma/engines` postinstall), `migrator`, `app` healthcheck, and runtime `/uploads/` serving.
  - `npm run check:all` passing cleanly (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
  - Full design specification and implementation plan tracked in [`docs/superpowers/specs/2026-12-12-sonar-gates-and-coverage-design.md`](../superpowers/specs/2026-12-12-sonar-gates-and-coverage-design.md) and [`docs/superpowers/plans/2026-12-12-sonar-gates-and-coverage.md`](../superpowers/plans/2026-12-12-sonar-gates-and-coverage.md).

> **Amendment (2026-12-19):** Isolated `SonarQube Cloud Scan` out of `validate` into a dedicated `sonar` job (`needs: validate`, running in parallel with `e2e` and `docker-smoke`) in `.github/workflows/ci.yml`:
>
> - `validate` runs `npm run check:all` without `SONAR_TOKEN` in its environment and uploads `coverage/lcov.info` as the `coverage-lcov` artifact.
> - `sonar` checks token presence in a `check-token` step (`HAS_SONAR_TOKEN: ${{ secrets.SONAR_TOKEN != '' }}`), runs `npm ci --ignore-scripts` and `./node_modules/.bin/prisma generate` for full SonarJS TypeScript type resolution, downloads `coverage-lcov` into `coverage/lcov.info` (asserting `test -f coverage/lcov.info`), and passes `SONAR_TOKEN` solely to the SHA-pinned `SonarSource/sonarqube-scan-action` step.
> - Dependabot PRs run `SonarQube Cloud Scan` when `SONAR_TOKEN` is provisioned in repository **Dependabot secrets** (`Settings → Secrets and variables → Dependabot`), while external fork PRs lacking `SONAR_TOKEN` skip steps 2–8 and finish `sonar` as `success`.
> - Added `.github/workflows/dependabot-auto-merge.yml` (`pull_request_target` targeting `main`, zero PR code checkout, SHA-pinned `dependabot/fetch-metadata`) arming `gh pr merge --auto --squash` strictly for `npm_and_yarn` `semver-patch` and `semver-minor` updates (leaving `semver-major` and `github-actions` PRs for manual review). Tracked in [`docs/superpowers/specs/2026-12-19-dependabot-auto-merge-design.md`](../superpowers/specs/2026-12-19-dependabot-auto-merge-design.md).
