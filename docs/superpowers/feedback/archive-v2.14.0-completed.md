# Archive: v2.14.0 Completed Quality Gates, Vitest Coverage & SonarQube Cloud Integration

- **Release Version:** `v2.14.0`
- **Release Date:** 2026-12-12
- **Focus:** Tightened Type-Aware ESLint, `@vitest/coverage-v8` Thresholds, SonarQube Cloud CI Integration, Baseline Issue Resolution & Supply-Chain Hardening (`#E.8`)

---

## Completed Items

### #E.8 Sonar-Equivalent Code Quality, Coverage & Complexity Gates

- **Original Backlog Item:** Part 2, Section E, Item 6 (`#E.8`)
- **Status:** Completed in `v2.14.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-12-sonar-gates-and-coverage-design.md`](../specs/2026-12-12-sonar-gates-and-coverage-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-12-sonar-gates-and-coverage.md`](../plans/2026-12-12-sonar-gates-and-coverage.md)
  - ADR: [`docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`](../../adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md) (with amendments to [`ADR 0004`](../../adr/0004-code-quality-and-security-tooling.md) and [`ADR 0011`](../../adr/0011-testing-strategy-and-scope-boundaries.md))
- **Changes Delivered:**
  - **Vitest V8 Coverage (`vitest.config.ts`, `package.json`):** Installed `@vitest/coverage-v8@^5.1.2`, added `npm run test:coverage` (`lcov` + `text-summary`) inside `npm run check:all`, excluded App Router SSR entrypoints (`page`/`layout`/`loading`/`error`/`not-found`) and `src/instrumentation.ts`, calibrated baseline thresholds (`lines: 60`, `statements: 59`, `functions: 49`, `branches: 58`), and ignored `coverage/` in `.gitignore`, `.prettierignore`, and `.dockerignore`.
  - **Type-Aware ESLint & SonarJS (`eslint.config.mjs`):** Upgraded to `tseslint.configs.recommendedTypeChecked` (`projectService: true`, strict `no-unsafe-*` across `src/**` and `scripts/**`; relaxed only for `no-unsafe-*` and `unbound-method` in `tests/**/*.{ts,tsx}`) and `eslint-plugin-sonarjs` (`sonarjs.configs.recommended`), resolving all `src/` and `scripts/` `unknown`/type-safety findings cleanly (adding `src/lib/errors.ts`).
  - **SonarQube Cloud CI & Config (`sonar-project.properties`, `.github/workflows/ci.yml`, `.github/workflows/security.yml`, `Dockerfile`):** Configured `Controlix_be-quiz` (`sonar.qualitygate.wait=true`, `sonar.coverage.exclusions` parity, `sonar.cpd.exclusions=tests/**`), added `fetch-depth: 0` + job-level `SONAR_TOKEN`-guarded `SonarSource/sonarqube-scan-action` (SHA-pinned `v8.5.1`), pinned `gitleaks/gitleaks-action` by commit SHA, and hardened CI and `Dockerfile` `deps` installs to `npm ci --ignore-scripts` (with `@prisma/engines` postinstall for offline `migrator`, verified via `./scripts/docker-smoke.sh`).
  - **Root-Cause Fixes for Baseline Issues & Production Duplication:** Eliminated ReDoS regexes (`src/lib/quizValidation.ts`, `src/services/visionService.ts`), guarded floating/after() promises (`src/lib/rateLimit.ts`, `src/lib/events/bus.ts`, `src/components/TeamLineup.tsx`, `src/components/FlyerUploader.tsx`), fixed JSX accessibility labels/native buttons/`autoFocus`/`Number.isNaN` across 9 UI components, parameterized `DEV_ALLOWED_ORIGINS` (`src/lib/devOrigins.ts`, `next.config.ts`), converted `scripts/release-stats.ts` to `execFileSync("git", ...)` and `scripts/stop-dev.sh` to `[[ ... ]]`, and extracted shared helpers `updateRsvpAction` (`src/actions/rsvpActions.ts`) and `parseAndValidateFlyerUpload` (`src/lib/flyerUploadRequest.ts`, decoupling `upload-flyer/route.ts` from `@/features/vision` per `ADR 0002`).
  - **Infrastructure, Deployment & Architecture Documentation:** Updated `docs/infrastructure/overview.md`, `docs/infrastructure/backing-services.md`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, and `docs/architecture/overview.md`.
