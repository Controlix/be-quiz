# Archive: v2.9.1 Completed Maintenance & Dependency Hygiene

- **Release Version:** `v2.9.1`
- **Release Date:** 2026-12-05
- **Focus:** Dependabot Grouping & Major-Upgrade Guardrails (`#E.1` Part 1), Security Overrides, and Consolidated Dependency Updates

---

## Completed Items

### #E.1 (Part 1) Dependabot Configuration Polish & Open PR Consolidation

- **Original Backlog Item:** Part 2, Section E, Item 1 (Dependabot Configuration Polish)
- **Status:** Completed in `v2.9.1`
- **Changes Delivered:**
  - **Dependabot Grouping & Ignores (`.github/dependabot.yml`):**
    - Grouped `prisma` and `@prisma/client` together under `groups.prisma`.
    - Grouped remaining non-ignored `npm` updates under `groups.npm-dependencies` (`patterns: ["*"]`, excluding `prisma`, `@prisma/client`, and `typescript`) and monthly Actions updates under `groups.github-actions`.
    - Configured `ignore` rules for `version-update:semver-major` on `prisma`, `@prisma/client`, and `typescript` until scheduled migrations.
  - **Consolidated Updates & Workflow Bump (`package.json`, `package-lock.json`, `.github/workflows/security.yml`):**
    - Applied `@vercel/blob` `2.9.0`, `html2canvas-pro` `2.6.5`, `@tailwindcss/postcss` `4.3.5`, `@types/react` `19.3.3`, `eslint-config-prettier` `10.1.9`, `knip` `6.49.0`, `lint-staged` `17.6.3`, `postcss` `8.5.34`, and `github/codeql-action` `v4`.
  - **Transitive Security Overrides (`package.json#overrides`):**
    - Patched `cross-spawn` (`^7.1.1`) and `minimatch` (`^11.0.8`) while keeping `audit-ci.json` `allowlist: []` empty.
  - **Open PR Cleanup:** Closed PRs `#7`, `#13`, `#15`, and `#25`–`#33` on GitHub.
