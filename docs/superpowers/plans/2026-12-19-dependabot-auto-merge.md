# Sonar-Gated Dependabot Auto-Merge & Isolated Sonar CI Job Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Isolate `SonarQube Cloud Scan` into a dedicated CI job (`needs: validate`) with step-scoped `SONAR_TOKEN` and add a Dependabot auto-merge workflow for `npm_and_yarn` `patch`/`minor` PRs targeting `main`.

**Architecture:** `validate` (`Code Quality & Security Verification`) runs `npm run check:all` without `SONAR_TOKEN` and uploads `coverage/lcov.info` as the `coverage-lcov` artifact; a parallel `sonar` job (`needs: validate`) checks token availability, installs dependencies with `--ignore-scripts` + `prisma generate` for SonarJS type resolution, downloads `coverage/lcov.info`, and passes `SONAR_TOKEN` solely to the SHA-pinned Sonar scan step. A separate `pull_request_target` workflow (`dependabot-auto-merge.yml`) checks out zero PR code and enables `gh pr merge --auto --squash` only for `dependabot[bot]` `npm_and_yarn` `semver-patch`/`semver-minor` updates.

**Tech Stack:** GitHub Actions, GitHub CLI (`gh`), `dependabot/fetch-metadata@v3.1.0` (commit-SHA pinned), `SonarSource/sonarqube-scan-action@v8.5.1` (commit-SHA pinned), Prettier, `npm run check:all`.

**Spec:** `docs/superpowers/specs/2026-12-19-dependabot-auto-merge-design.md`

## Global Constraints

- Pin all third-party GitHub Actions (`SonarSource/sonarqube-scan-action`, `dependabot/fetch-metadata`) to full 40-character commit SHAs (`ADR 0015`).
- Never expose `SONAR_TOKEN` inside `validate` (`npm run check:all`) or to `npm ci` / `prisma generate` inside `sonar`.
- Never use `on: pull_request` for Dependabot `gh pr merge --auto` (issues read-only `GITHUB_TOKEN`), and never execute `actions/checkout` or PR code inside `pull_request_target`.
- Restrict Dependabot auto-merge strictly to `package-ecosystem == 'npm_and_yarn'` and `update-type` in `{version-update:semver-patch, version-update:semver-minor}` (no `semver-major`, no `github-actions`, no `gh pr review --approve`).
- Keep `.github/workflows/*.yml` Prettier-compliant (`npm run format:check` checks `.github/`).
- No `git commit` without explicit user consent.

## Review Focus

1. **External fork PRs without `SONAR_TOKEN`:** `sonar` (`SonarQube Cloud Scan`) must complete as `success` via `check-token` skipping steps 2–8 so `main` required checks do not fail on fork PRs.
2. **Artifact path restoration:** `actions/upload-artifact@v4` on `path: coverage/lcov.info` strips `coverage/`, so `sonar` must download `coverage-lcov` to `path: coverage` and assert `test -f coverage/lcov.info`.
3. **Grouped Dependabot PR containing a major bump:** `dependabot/fetch-metadata` outputs the highest bump (`semver-major`), so the `semver-patch || semver-minor` guard safely skips auto-merge.
4. **Dependabot `github-actions` PRs:** `package-ecosystem == 'npm_and_yarn'` excludes `.github/dependabot.yml`'s `github-actions` group so `GITHUB_TOKEN` never attempts an unauthorized workflow merge.
5. **Untrusted `pull_request_target` safety:** `dependabot-auto-merge.yml` must have zero `actions/checkout` steps, gate on `github.event.pull_request.user.login == 'dependabot[bot]'`, and quote `"$PR_URL"`.

---

### Task 1: Isolate `SonarQube Cloud Scan` into Dedicated `sonar` Job in `.github/workflows/ci.yml`

**Files:**

- Modify: `.github/workflows/ci.yml:10-63`

**Interfaces:**

- Produces: CI jobs `validate` (`Code Quality & Security Verification`, uploading artifact `coverage-lcov`) and `sonar` (`SonarQube Cloud Scan`, `needs: validate`, consuming `coverage-lcov` at `coverage/lcov.info`).

- [x] **Step 1: Update `validate` and add `sonar` job in `.github/workflows/ci.yml`**

Edit `.github/workflows/ci.yml`:

1. In `validate`:
   - Remove `SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}` from `validate.env` (keep `DATABASE_URL`).
   - Remove `with: fetch-depth: 0` from `actions/checkout@v7`.
   - Replace the `SonarQube Cloud Scan` step with:
     ```yaml
     - name: Upload coverage artifact
       uses: actions/upload-artifact@v4
       with:
         name: coverage-lcov
         path: coverage/lcov.info
         if-no-files-found: error
         retention-days: 1
     ```
2. Immediately after `validate` (parallel to `e2e` and `docker-smoke`), add:
   ```yaml
   sonar:
     name: SonarQube Cloud Scan
     needs: validate
     runs-on: ubuntu-latest

     steps:
       - name: Check SonarCloud token availability
         id: check-token
         env:
           HAS_SONAR_TOKEN: ${{ secrets.SONAR_TOKEN != '' }}
         run: echo "enabled=${HAS_SONAR_TOKEN}" >> "$GITHUB_OUTPUT"

       - name: Checkout repository
         if: steps.check-token.outputs.enabled == 'true'
         uses: actions/checkout@v7
         with:
           fetch-depth: 0

       - name: Setup Node.js
         if: steps.check-token.outputs.enabled == 'true'
         uses: actions/setup-node@v7
         with:
           node-version: 24
           cache: "npm"

       - name: Install dependencies
         if: steps.check-token.outputs.enabled == 'true'
         run: npm ci --ignore-scripts

       - name: Generate Prisma Client
         if: steps.check-token.outputs.enabled == 'true'
         run: ./node_modules/.bin/prisma generate

       - name: Download coverage artifact
         if: steps.check-token.outputs.enabled == 'true'
         uses: actions/download-artifact@v4
         with:
           name: coverage-lcov
           path: coverage

       - name: Verify coverage report exists
         if: steps.check-token.outputs.enabled == 'true'
         run: test -f coverage/lcov.info

       - name: SonarQube Cloud Scan
         if: steps.check-token.outputs.enabled == 'true'
         uses: SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16 # v8.5.1
         env:
           SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}
   ```

- [x] **Step 2: Validate `.github/workflows/ci.yml` YAML structure, token isolation, and Prettier formatting**

Run:

```bash
python3 -c '
import yaml
with open(".github/workflows/ci.yml") as f:
    wf = yaml.safe_load(f)
jobs = wf["jobs"]
validate = jobs["validate"]
assert "SONAR_TOKEN" not in validate.get("env", {}), "SONAR_TOKEN must not be in validate.env"
assert all("sonarqube-scan-action" not in s.get("uses", "") for s in validate["steps"])
checkout_validate = [s for s in validate["steps"] if "actions/checkout" in s.get("uses", "")][0]
assert "fetch-depth" not in checkout_validate.get("with", {}), "validate checkout should be shallow"
upload_steps = [s for s in validate["steps"] if "actions/upload-artifact" in s.get("uses", "")]
assert len(upload_steps) == 1
assert upload_steps[0]["with"]["name"] == "coverage-lcov"
assert upload_steps[0]["with"]["path"] == "coverage/lcov.info"
assert upload_steps[0]["with"]["if-no-files-found"] == "error"

sonar = jobs["sonar"]
assert sonar["name"] == "SonarQube Cloud Scan"
assert sonar["needs"] == "validate"
assert "SONAR_TOKEN" not in sonar.get("env", {}), "SONAR_TOKEN must not be at sonar job env"
assert len(sonar["steps"]) == 8
gate = sonar["steps"][0]
assert gate["id"] == "check-token"
assert "secrets.SONAR_TOKEN != \x27\x27" in gate["env"]["HAS_SONAR_TOKEN"]
for step in sonar["steps"][1:]:
    assert step.get("if") == "steps.check-token.outputs.enabled == \x27true\x27", f"ungated step: {step}"
runs = [s.get("run", "") for s in sonar["steps"]]
assert "npm ci --ignore-scripts" in runs
assert "./node_modules/.bin/prisma generate" in runs
assert "test -f coverage/lcov.info" in runs
dl = [s for s in sonar["steps"] if "actions/download-artifact" in s.get("uses", "")][0]
assert dl["with"]["name"] == "coverage-lcov"
assert dl["with"]["path"] == "coverage"
scan_steps = [s for s in sonar["steps"] if "sonarqube-scan-action" in s.get("uses", "")]
assert len(scan_steps) == 1
assert "70bad232163b09d998ea0707ee80c0ec80798c16" in scan_steps[0]["uses"]
assert scan_steps[0]["env"]["SONAR_TOKEN"] == "${{ secrets.SONAR_TOKEN }}"
assert all("SONAR_TOKEN" not in s.get("env", {}) for s in sonar["steps"][:-1])
checkout_sonar = [s for s in sonar["steps"] if "actions/checkout" in s.get("uses", "")][0]
assert checkout_sonar["with"]["fetch-depth"] == 0
print("ci.yml ok")
' && npx prettier --check .github/workflows/ci.yml
```

Expected: `ci.yml ok` and Prettier exits `0`.

---

### Task 2: Add Dependabot Auto-Merge Workflow (`.github/workflows/dependabot-auto-merge.yml`)

**Files:**

- Create: `.github/workflows/dependabot-auto-merge.yml`

**Interfaces:**

- Consumes: GitHub PR status checks (`Code Quality & Security Verification`, `SonarQube Cloud Scan`, `Playwright E2E & Axe Smoke`, `Docker Compose Production Smoke`, `CodeQL SAST Analysis`, `Gitleaks Secret Scanning`) configured on `main`.

- [x] **Step 1: Create `.github/workflows/dependabot-auto-merge.yml`**

Write `.github/workflows/dependabot-auto-merge.yml`:

```yaml
name: Dependabot Auto-Merge

on:
  pull_request_target:
    branches: [main]

permissions:
  contents: write
  pull-requests: write

jobs:
  auto-merge:
    name: Auto-Merge npm Patch & Minor Updates
    runs-on: ubuntu-latest
    if: github.event.pull_request.user.login == 'dependabot[bot]'
    steps:
      - name: Fetch Dependabot metadata
        id: metadata
        uses: dependabot/fetch-metadata@25dd0e34f4fe68f24cc83900b1fe3fe149efef98 # v3.1.0
        with:
          github-token: "${{ secrets.GITHUB_TOKEN }}"

      - name: Enable auto-merge for npm patch and minor updates
        if: >-
          steps.metadata.outputs.package-ecosystem == 'npm_and_yarn' &&
          (steps.metadata.outputs.update-type == 'version-update:semver-patch' ||
           steps.metadata.outputs.update-type == 'version-update:semver-minor')
        run: gh pr merge --auto --squash "$PR_URL"
        env:
          PR_URL: ${{ github.event.pull_request.html_url }}
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

- [x] **Step 2: Validate `.github/workflows/dependabot-auto-merge.yml` YAML structure, guards, and Prettier formatting**

Run:

```bash
python3 -c '
import yaml
with open(".github/workflows/dependabot-auto-merge.yml") as f:
    wf = yaml.safe_load(f)
assert "pull_request_target" in wf[True], "must use pull_request_target"
assert wf[True]["pull_request_target"]["branches"] == ["main"]
assert wf["permissions"] == {"contents": "write", "pull-requests": "write"}
job = wf["jobs"]["auto-merge"]
assert "dependabot[bot]" in job["if"]
assert all("checkout" not in s.get("uses", "") for s in job["steps"]), "must not checkout PR code"
meta = [s for s in job["steps"] if "fetch-metadata" in s.get("uses", "")][0]
assert "25dd0e34f4fe68f24cc83900b1fe3fe149efef98" in meta["uses"]
merge_step = job["steps"][1]
for required in ["npm_and_yarn", "semver-patch", "semver-minor"]:
    assert required in merge_step["if"], f"missing {required}"
assert "semver-major" not in merge_step["if"]
assert "gh pr merge --auto --squash \"$PR_URL\"" in merge_step["run"]
print("dependabot-auto-merge.yml ok")
' && npx prettier --check .github/workflows/dependabot-auto-merge.yml
```

Expected: `dependabot-auto-merge.yml ok` and Prettier exits `0`.

---

### Task 3: Sync ADR 0015, Deployment Docs, Changelog & Run `npm run check:all`

**Files:**

- Modify: `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md:72` (append `Amendment (2026-12-19)`, keeping line 50 historical text intact)
- Modify: `docs/deployment/overview.md:27-30,233`
- Modify: `DEPLOYMENT.md:157`
- Modify: `CHANGELOG.md:8` (insert `## [Unreleased]` section above `## [v2.17.0]`)
- Verify: `docs/roadmap.md` (`#E.1` and `v2.17.0` remain accurate)

- [x] **Step 1: Amend `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`**

Append a `> **Amendment (2026-12-19):**` block at the end of `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md` (leaving line 50's original 2026-12-12 invariant intact for historical record) documenting:

- `SonarQube Cloud Scan` moved out of `validate` into a dedicated `sonar` job (`needs: validate`) that downloads `coverage-lcov` (`coverage/lcov.info`), installs `node_modules` with `npm ci --ignore-scripts` + `./node_modules/.bin/prisma generate` for SonarJS type resolution, gates execution on `check-token`, and scopes `SONAR_TOKEN` solely to `SonarSource/sonarqube-scan-action`.
- Dependabot PRs run SonarQube Cloud when `SONAR_TOKEN` is provisioned in Dependabot secrets, while external fork PRs without `SONAR_TOKEN` still skip the scan and complete `sonar` as `success`.
- Added `.github/workflows/dependabot-auto-merge.yml` (`pull_request_target`, SHA-pinned `dependabot/fetch-metadata`) arming `gh pr merge --auto --squash` strictly for `npm_and_yarn` `semver-patch` / `semver-minor` PRs.

- [x] **Step 2: Update `docs/deployment/overview.md` and `DEPLOYMENT.md`**

- In `docs/deployment/overview.md`:
  - Section `1.1`: separate `validate` (`Code Quality & Security Verification`, runs `npm run check:all` and uploads `coverage-lcov`) from `sonar` (`SonarQube Cloud Scan`, `needs: validate`, runs `SonarSource/sonarqube-scan-action` with `sonar.qualitygate.wait=true`), and mention `.github/workflows/dependabot-auto-merge.yml` (`npm` `patch`/`minor` PR auto-merge gated by branch checks; Dokploy production deploys remain manual).
  - Section `5.1`: update `SONAR_TOKEN` description to note Actions secrets + Dependabot secret (`Settings → Secrets and variables → Dependabot`) so Dependabot PRs run `SonarQube Cloud Scan` before auto-merge.
- In `DEPLOYMENT.md` (line 157): update `SONAR_TOKEN` scope to `GitHub Actions & Dependabot Secret Only` and note Dependabot PR scanning.

- [x] **Step 3: Add `## [Unreleased]` entry to `CHANGELOG.md` and check `docs/roadmap.md`**

- Above `## [v2.17.0]` in `CHANGELOG.md`, add `## [Unreleased]` with `### Changed` summarizing the isolated `sonar` CI job (`SonarQube Cloud Scan`), `.github/workflows/dependabot-auto-merge.yml` (`npm` `patch`/`minor` auto-merge), and `ADR 0015` / deployment doc sync.
- Read `docs/roadmap.md` lines 1-5 and 148-155 to confirm `v2.17.0` and `#E.1` (Prisma 7 / TS 7 major ignore) remain accurate and unchanged.

- [x] **Step 4: Verify documentation parity**

Inspect `docs/adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md`, `docs/deployment/overview.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, and `docs/roadmap.md` to confirm:

- `SonarQube Cloud Scan` (`sonar` job, `coverage-lcov`), `dependabot-auto-merge.yml` (`npm_and_yarn` `patch`/`minor`), and `SONAR_TOKEN` (Actions + Dependabot secrets) match `.github/workflows/ci.yml` and `.github/workflows/dependabot-auto-merge.yml` consistently across all 4 updated docs.
- `docs/roadmap.md` keeps `v2.17.0` and `#E.1` accurate.

- [ ] **Step 5: Run complete repository quality gate**

Run: `npm run check:all`
Expected: `typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` all pass with exit code `0`. (If local PostgreSQL is not running, start `docker compose up -d` first so `test:coverage` PostgreSQL integration tests pass.)
_Note (2026-12-19):_ `typecheck`, `test:coverage` (`102` files, `440` tests), `lint`, `format:check`, `scan:secrets`, `knip`, and `knip:prod` all passed; `audit:check` failed solely on a pre-existing upstream critical advisory in transitive `vite@8.3.5` (`GHSA-p4f5-76q4-ffq7`, fixed in `>=8.3.7`) on `main`.

- [x] **Step 6: Hand off manual GitHub Settings & post-push verification checklist (Spec Sections 4.4 & 6.4)**

Provide the exact GitHub UI steps (`SONAR_TOKEN` in Dependabot secrets, `Allow auto-merge`, and required status checks on `main` including `SonarQube Cloud Scan`) so the user can complete the repository settings and verify the next Dependabot PR live.
