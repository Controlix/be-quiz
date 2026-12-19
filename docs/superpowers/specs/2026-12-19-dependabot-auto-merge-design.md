# Design Specification: Sonar-Gated Dependabot Auto-Merge & Isolated Sonar CI Job

**Date:** 2026-12-19  
**Topic:** Infrastructure & CI/CD — Dependabot Auto-Merge (`patch`/`minor`, `npm`) with Isolated SonarQube Cloud Gate  
**Status:** Approved (Implemented)

---

## 1. Intent & The Why

Dependabot is configured in `.github/dependabot.yml` to group non-major `npm` updates (`prisma`, `npm-dependencies`), ignore major upgrades for `prisma`, `@prisma/client`, and `typescript`, and group monthly `github-actions` updates. Currently, however:

1. Every passing `patch` and `minor` Dependabot PR still requires manual merging.
2. In `.github/workflows/ci.yml`, `SonarQube Cloud Scan` runs inside the `validate` job with `SONAR_TOKEN` bound at the job `env:` level, which exposes `SONAR_TOKEN` to `npm run check:all` processes when running newly bumped dependencies. Furthermore, Dependabot PRs currently skip SonarQube Cloud because `SONAR_TOKEN` is only configured in Actions secrets and not in Dependabot secrets.

We want Dependabot `semver-patch` and `semver-minor` npm PRs to auto-merge once all CI, security, and SonarQube Cloud Quality Gate checks pass—while keeping `semver-major` and `github-actions` PRs for manual review and isolating `SONAR_TOKEN` strictly to the SonarQube Cloud scan step.

---

## 2. Goals, Non-Goals & Anti-Goals

### 2.1 Goals

1. **Isolate `SonarQube Cloud Scan` in `.github/workflows/ci.yml`:** Move `SonarQube Cloud Scan` into a dedicated `sonar` job (`needs: validate`) that gates execution via a lightweight `check-token` step, downloads `coverage/lcov.info` from `validate`, runs `npm ci --ignore-scripts` and `./node_modules/.bin/prisma generate` for full TypeScript type resolution, and scopes `SONAR_TOKEN` strictly to the `SonarSource/sonarqube-scan-action` step's `env:`.
2. **Automate `patch` & `minor` Dependabot Auto-Merge (`npm_and_yarn`):** Add `.github/workflows/dependabot-auto-merge.yml` triggered on `pull_request_target` (`branches: [main]`, checking out zero PR code) using `dependabot/fetch-metadata` (pinned by full commit SHA) to arm `gh pr merge --auto --squash` strictly for `npm_and_yarn` updates with `version-update:semver-patch` or `version-update:semver-minor`.
3. **Preserve Existing Quality & Production Safety:** Keep `e2e` and `docker-smoke` running in parallel with `sonar` (`needs: validate`), preserve Dokploy manual deployment (`autoDeploy` disabled), and document the required manual GitHub repository settings (`SONAR_TOKEN` in Dependabot secrets, `Allow auto-merge`, and required status checks on `main`).
4. **Sync ADR, Deployment & Release Docs:** Amend `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`, update `docs/deployment/overview.md` and `DEPLOYMENT.md`, and add an `## [Unreleased]` entry in `CHANGELOG.md` (keeping `v2.17.0` unchanged since no application runtime code changes).

### 2.2 Non-Goals

- Auto-merging `semver-major` Dependabot PRs (these remain open for manual review; grouped PRs containing any major bump report `version-update:semver-major` via `dependabot/fetch-metadata` and are therefore safely skipped).
- Auto-merging `github-actions` Dependabot PRs (`GITHUB_TOKEN` cannot merge PRs modifying `.github/workflows/*.yml`, and workflow changes should be reviewed manually).
- Adding automated PR approval (`gh pr review --approve`), as `main` does not require an approving review.
- Modifying `.github/dependabot.yml` grouping or schedule rules.
- Changing Dokploy's manual deploy trigger (`autoDeploy` stays disabled).

### 2.3 Anti-Goals

- Using `on: pull_request` for `gh pr merge --auto` on Dependabot PRs (GitHub issues a read-only `GITHUB_TOKEN` for Dependabot `pull_request` events, causing HTTP `403`).
- Checking out or executing PR code inside a `pull_request_target` workflow.
- Passing `SONAR_TOKEN` into `validate` (`npm run check:all`) or into `prisma generate` inside `sonar`.
- Using unpinned third-party action tags (`@v2`/`@v3`) in violation of `ADR 0015`.
- Enabling auto-merge without required status checks on `main` (which would merge PRs before CI finishes).

---

## 3. Approaches Evaluated

| Approach                                                                   | Summary                                                                                                                                                                                  | Trade-offs                                                                                                                                                                                   | Decision     |
| :------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- |
| **1. Dedicated `sonar` job (`needs: validate`) + Auto-Merge workflow**     | `validate` uploads `coverage/lcov.info` as an artifact without `SONAR_TOKEN`; `sonar` (`needs: validate`) runs in parallel with `e2e` and `docker-smoke` with step-scoped `SONAR_TOKEN`. | Slightly longer YAML and `npm ci --ignore-scripts` in `sonar` (cached, needed for SonarJS TS type resolution), but isolates `SONAR_TOKEN` strictly to the scan step with zero added latency. | **Selected** |
| **2. Keep `SonarQube Cloud Scan` inside `validate` + Auto-Merge workflow** | Leave `SONAR_TOKEN` at `validate` job `env:` level and add `dependabot-auto-merge.yml`.                                                                                                  | Fewer workflow lines, but exposes `SONAR_TOKEN` in the environment while `npm run check:all` executes newly bumped npm dependencies on Dependabot PRs.                                       | Rejected     |

---

## 4. Detailed Design

### 4.1 `.github/workflows/ci.yml` — Dedicated `sonar` Job

1. **`validate` job (`Code Quality & Security Verification`):**
   - Remove `SONAR_TOKEN` from `validate.env`.
   - Remove the `SonarQube Cloud Scan` step from `validate`.
   - Remove `fetch-depth: 0` from `validate` (shallow clone is sufficient now that SonarQube Cloud runs in `sonar`, while `gitleaks` remains in `.github/workflows/security.yml`).
   - Upload `coverage/lcov.info` at the end of `validate` via `actions/upload-artifact@v4`:
     - `name: coverage-lcov`
     - `path: coverage/lcov.info`
     - `if-no-files-found: error`
     - `retention-days: 1`
2. **New `sonar` job (`SonarQube Cloud Scan`, `needs: validate`):**
   - Runs on `ubuntu-latest` in parallel with `e2e` and `docker-smoke`.
   - Does **not** define `SONAR_TOKEN` at job-level `env:`.
   - Steps:
     1. `Check SonarCloud token availability` (`id: check-token`):
        - `env: HAS_SONAR_TOKEN: ${{ secrets.SONAR_TOKEN != '' }}`
        - `run: echo "enabled=${HAS_SONAR_TOKEN}" >> "$GITHUB_OUTPUT"`
        - When `SONAR_TOKEN` is empty (e.g., external fork PRs), steps 2–8 skip cleanly and the `sonar` job completes as `success` so `main` required status checks do not block fork PRs.
     2. `Checkout repository` (`if: steps.check-token.outputs.enabled == 'true'`, `uses: actions/checkout@v7`, `with: fetch-depth: 0`).
     3. `Setup Node.js` (`if: steps.check-token.outputs.enabled == 'true'`, `uses: actions/setup-node@v7`, `with: node-version: 24, cache: "npm"`).
     4. `Install dependencies` (`if: steps.check-token.outputs.enabled == 'true'`, `run: npm ci --ignore-scripts`).
     5. `Generate Prisma Client` (`if: steps.check-token.outputs.enabled == 'true'`, `run: ./node_modules/.bin/prisma generate`).
     6. `Download coverage artifact` (`if: steps.check-token.outputs.enabled == 'true'`, `uses: actions/download-artifact@v4`, `with: name: coverage-lcov, path: coverage`).
     7. `Verify coverage report exists` (`if: steps.check-token.outputs.enabled == 'true'`, `run: test -f coverage/lcov.info`, failing fast if artifact nesting drifts).
     8. `SonarQube Cloud Scan` (`if: steps.check-token.outputs.enabled == 'true'`, `uses: SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16 # v8.5.1`, `env: SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}`).
   - Because `sonar-project.properties` sets `sonar.qualitygate.wait=true`, the `sonar` job fails automatically if the SonarQube Cloud Quality Gate fails.

### 4.2 `.github/workflows/dependabot-auto-merge.yml`

- Trigger:
  ```yaml
  on:
    pull_request_target:
      branches: [main]
  ```
  _(No `actions/checkout` and no execution of PR code in this workflow.)_
- Permissions:
  ```yaml
  permissions:
    contents: write
    pull-requests: write
  ```
- Job `auto-merge` (`runs-on: ubuntu-latest`, `if: github.event.pull_request.user.login == 'dependabot[bot]'`):
  1. `Fetch Dependabot metadata` (`id: metadata`):
     - `uses: dependabot/fetch-metadata@25dd0e34f4fe68f24cc83900b1fe3fe149efef98 # v3.1.0`
     - `with: github-token: "${{ secrets.GITHUB_TOKEN }}"`
  2. `Enable auto-merge for npm patch and minor updates`:
     - `if: steps.metadata.outputs.package-ecosystem == 'npm_and_yarn' && (steps.metadata.outputs.update-type == 'version-update:semver-patch' || steps.metadata.outputs.update-type == 'version-update:semver-minor')`
     - `run: gh pr merge --auto --squash "$PR_URL"`
     - `env:` `PR_URL: ${{ github.event.pull_request.html_url }}`, `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`

### 4.3 Documentation, ADR & Release Sync

- **Amend `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`:** Document moving `SonarQube Cloud Scan` out of `validate` into the dedicated `sonar` job (`needs: validate`, `check-token` gate, `coverage-lcov` artifact, `npm ci --ignore-scripts` + `prisma generate`, step-scoped `SONAR_TOKEN`) and note that Dependabot PRs run SonarQube Cloud when `SONAR_TOKEN` is provisioned in Dependabot secrets.
- **Update `docs/deployment/overview.md` & `DEPLOYMENT.md`:** Update `docs/deployment/overview.md` (Sections `1.1` and `5.1`) and `DEPLOYMENT.md` (`SONAR_TOKEN` row in the Local Development & CI-Only Variables table) to document the isolated `sonar` job, `dependabot-auto-merge.yml`, and `SONAR_TOKEN` in both Actions secrets and Dependabot secrets.
- **Release bookkeeping (`documenting-feature-release`):** Add an `## [Unreleased]` entry in `CHANGELOG.md` summarizing the CI/Dependabot workflow hardening without bumping `package.json` / `docs/roadmap.md` `v2.17.0` (since no application runtime code changes), and confirm `docs/roadmap.md` `#E.1` remains accurate.

### 4.4 Manual GitHub Repository Prerequisites (User Action in GitHub UI)

Because the local `gh` token lacks repository-admin/secrets scope (`HTTP 403`) and `SONAR_TOKEN` is external to the repo, the following settings must be configured in **GitHub → `Controlix/be-quiz` → Settings**:

1. **Secrets and variables → Dependabot:** Add `SONAR_TOKEN` as a Dependabot repository secret.
2. **General → Pull Requests:** Enable **Allow auto-merge**.
3. **Rules → Rulesets (or Branches → Branch protection rules for `main`):** Enable **Require status checks to pass before merging** and require:
   - `Code Quality & Security Verification`
   - `SonarQube Cloud Scan`
   - `Playwright E2E & Axe Smoke`
   - `Docker Compose Production Smoke`
   - `CodeQL SAST Analysis`
   - `Gitleaks Secret Scanning`

---

## 5. ADR Compliance Check

| Accepted ADR | Relevance & Compliance Verification                                                                                                                         | Action Needed        |
| :----------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------- |
| **ADR 0004** | Preserves all `npm run check:all` checks (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).        | None                 |
| **ADR 0005** | Keeps `validate`, `e2e`, and `docker-smoke` PostgreSQL 17 / Node 24 jobs intact.                                                                            | None                 |
| **ADR 0010** | Preserves manual Dokploy production deploys (`autoDeploy` disabled) so auto-merged Dependabot PRs do not auto-deploy to production.                         | None                 |
| **ADR 0011** | Preserves all 4 testing pyramid layers and Vitest Node runtime boundaries.                                                                                  | None                 |
| **ADR 0015** | Refines Invariant 3 (CI-Only SonarCloud Analysis) by isolating `SonarQube Cloud Scan` into a dedicated `sonar` job and supporting Dependabot `SONAR_TOKEN`. | **Amend `ADR 0015`** |

**New-ADR Trigger Check:** Does not introduce a new runtime dependency or backing mechanism, does not alter app auth/deployment/testing invariants, and refines an existing CI invariant within `ADR 0015`—**no new ADR required** (amend `ADR 0015` directly).

---

## 6. Review Focus & Testing Strategy (Traceability)

1. **Workflow YAML Validity, Pinning & Security Guards:**
   - Parse `.github/workflows/ci.yml` and `.github/workflows/dependabot-auto-merge.yml` with `python3 -c 'import yaml; ...'` (and `actionlint` if available), and verify Prettier formatting via `npm run format:check`.
   - Verify `SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16` and `dependabot/fetch-metadata@25dd0e34f4fe68f24cc83900b1fe3fe149efef98` are pinned to full 40-char commit SHAs.
   - Verify `SONAR_TOKEN` is absent from `validate` and attached solely to the `SonarQube Cloud Scan` step inside `sonar` (gated by `check-token` + `test -f coverage/lcov.info`).
   - Verify `dependabot-auto-merge.yml` uses `pull_request_target` on `main` without checking out PR code, and filters strictly on `dependabot[bot]`, `npm_and_yarn`, and `semver-patch` / `semver-minor`.
2. **Repository Quality Gates:** Run `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) and confirm exit code `0`.
3. **Documentation Parity:** Verify `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`, `docs/deployment/overview.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, and `docs/roadmap.md` accurately reflect the isolated `sonar` job, `SONAR_TOKEN` Dependabot secret requirement, and auto-merge scope.
4. **Live GitHub Verification (Post-Push + Manual Settings):** Confirm on `main` / next Dependabot PR that `SonarQube Cloud Scan` runs rather than skipping and that `npm` `patch`/`minor` PRs auto-merge only after all required checks turn green.
