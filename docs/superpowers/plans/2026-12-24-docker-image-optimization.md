# Docker Image Size & Build-Time Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Update checkboxes immediately after completing each step. Never run `git commit` without explicit user consent.

**Goal:** Reduce `app` (`runner`) and `migrate` (`migrator`) Docker image sizes and accelerate repeat Docker builds on `node:24-alpine` without altering runtime behavior or breaking Dokploy/CI invariants.

**Architecture:** Capture an empirical baseline via `scripts/docker-measure.sh` before any build-config edits; isolate `migrator` to a locked `prisma`-only `migrator-deps` stage; enable BuildKit cache mounts and tighten `.dockerignore`; configure `next.config.ts` (`images: { unoptimized: true }` and `outputFileTracingExcludes`) and strip unused package-manager/header tooling in `runner` and `migrator`. Re-run `scripts/docker-measure.sh` to compute exact Before/After deltas and verify end-to-end with `./scripts/docker-smoke.sh` and `npm run check:all`.

**Tech Stack:** Docker / BuildKit, `node:24-alpine`, Next.js `16.5.1` (`output: "standalone"`), Prisma `6.19.3`, Bash, `docker-compose.prod.yml`.

**Spec:** `docs/superpowers/specs/2026-12-24-docker-image-optimization-design.md`

## Global Constraints

- Base image remains `node:24-alpine` with `libc6-compat` and `openssl` (`ADR 0010`, `ADR 0017`).
- Non-root runtime user remains `nextjs:nodejs` (`UID/GID 1001:1001`) with `/app/public/uploads` writable at runtime and `CMD ["node", "server.js"]`.
- `migrator` must resolve the exact `prisma` version from `package-lock.json` (never hardcode a drifting version string) and support both `prisma migrate deploy` and `prisma migrate status`.
- Local CLI/shell scripts under `scripts/` remain excluded from Vitest/SonarQube coverage (`ADR 0011`) and `knip.json` (`scripts/**/*.ts`).
- `docker-compose.prod.yml` must remain structurally compatible (`target: migrator`, `target: runner`, internal `expose: ["3000"]`, `node` healthcheck).
- No `git commit` without explicit user consent.

## Review Focus

1. **Next.js 16 `outputFileTracingExcludes` scope (`"**/*"`):** Standalone output copies route traces (`"/*"`), the `instrumentation` trace (from `src/instrumentation.ts` transitively importing `@prisma/client`), and `"next-server"` (`.next/next-server.js.nft.json`, which unconditionally traces `sharp`). Using `"**/*"` covers all three; verified in Task 3 by inspecting `/app/node_modules/@prisma/client/runtime`, `/app/node_modules/.prisma/client`, and verifying `sharp` / `@img` absence inside `runner`.
2. **Prisma `migrator` dependency isolation & runtime completeness:** `migrator-deps` must install without `package.json` in `/app` (resolving `prisma` from `/tmp/package-lock.json`), and stripping `libquery_engine-*` must not break `prisma migrate deploy` or `prisma migrate status`. Verified in Task 3 by confirming `next`/`vitest`/`playwright` are absent in `migrator`, running `./scripts/docker-smoke.sh`, and running `prisma migrate status` against a live `postgres:17-alpine` Compose service.
3. **Standalone `sharp` exclusion:** Removing `sharp` via `images: { unoptimized: true }` plus `outputFileTracingExcludes` must not break `/auth/login`, flyer rendering, or `GET /uploads/[...path]`. Verified in Task 3 by passing `./scripts/docker-smoke.sh` and `npm run check:all`.
4. **Runtime `node` healthcheck integrity:** `docker-compose.prod.yml` executes `node -e "fetch(...)"` inside `runner`; `runner` keeps `node:24-alpine` (`node` + `fetch`) untouched (avoiding no-op lower-layer `rm -rf`). Verified in Task 3 by `app` reaching `healthy` in `./scripts/docker-smoke.sh`.
5. **Dependabot / `package-lock.json` version sync:** Reading `require('/tmp/package-lock.json').packages['node_modules/prisma'].version` inside `Dockerfile` must match `package-lock.json` (`6.19.3`) cleanly without `package-lock.json` syntax/path issues. Verified in Task 2/3 during `docker build --target migrator`.

---

### Task 1: Create Measurement Script & Record Empirical Baseline ("Before")

**Files:**

- Create: `scripts/docker-measure.sh`

**Interfaces:**

- Produces: Executable `./scripts/docker-measure.sh` outputting exact bytes/MB image sizes, cold (`--no-cache`) and warm cached build times (seconds), and top `/app/node_modules` directory sizes for `migrator` and `runner`, plus an `EXIT` trap cleaning up temporary tags.

- [x] **Step 1: Write `scripts/docker-measure.sh`**

Create `scripts/docker-measure.sh` (`chmod +x`) that:

- Uses unique temporary tags `be-quiz-measure-migrator:$$` and `be-quiz-measure-app:$$` and removes those tags on `EXIT`.
- Supports `--skip-nocache` (optional flag, default runs cold `--no-cache` build for both targets, then a warm no-op cached build to measure cache hit time).
- Prints:
  - Cold build duration (seconds) for `migrator` and `runner`
  - Warm cached build duration (seconds) for `migrator` and `runner`
  - Exact image sizes in MB and bytes (`docker image inspect --format '{{.Size}}'`)
  - Layer count (`docker history -q "$img" | wc -l`)
  - Unpacked `/app` and top 15 `/app/node_modules` entries inside both containers (`docker run --rm --entrypoint sh "$img" -c "du -sh ..."`)

- [x] **Step 2: Run `./scripts/docker-measure.sh` on the unmodified branch**

Run: `./scripts/docker-measure.sh`
Expected: Exits `0` and records the exact empirical **Before** baseline sizes, layer counts, and cold/warm build times for `migrator` and `runner`.

---

### Task 2: Implement Docker, Ignore & Next.js Optimizations

**Files:**

- Modify: `.dockerignore`
- Modify: `next.config.ts`
- Modify: `Dockerfile`

**Interfaces:**

- Consumes: Baseline metrics from Task 1.
- Produces: Optimized `.dockerignore`, `next.config.ts` (`images: { unoptimized: true }`, `outputFileTracingExcludes`), and multi-stage `Dockerfile` (`deps`, `builder`, `migrator-deps`, `migrator`, `runner`).

- [x] **Step 1: Tighten `.dockerignore`**

Update `.dockerignore` to additionally exclude `.github/`, `.husky/`, `scripts/`, `*.md` (replacing individual root markdown entries), `.prettierrc*`, `.prettierignore`, and `.secretlintrc*` while preserving all existing exclusions.

- [x] **Step 2: Update `next.config.ts`**

Update `next.config.ts` to add:

- `images: { unoptimized: true }`
- `outputFileTracingExcludes` under `"**/*"` (matching route traces, `instrumentation`, and `next-server`) for:
  - `./node_modules/@prisma/client/runtime/query_engine_bg.*.wasm-base64.*`
  - `./node_modules/@prisma/client/runtime/query_compiler_bg.*.wasm-base64.*`
  - `./node_modules/.prisma/client/query_engine_bg.wasm`
  - `./node_modules/sharp/**/*`
  - `./node_modules/@img/**/*`

- [x] **Step 3: Refactor `Dockerfile` multi-stage build**

Update `Dockerfile`:

- `deps`: remove `COPY prisma/schema.prisma ./prisma/schema.prisma`; add `--mount=type=cache,target=/root/.npm` on `HUSKY=0 npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js`.
- `builder`: add `--mount=type=cache,target=/app/.next/cache` on `./node_modules/.bin/prisma generate && ./node_modules/.bin/next build` and prune `.next/standalone/node_modules/@prisma/client/runtime/query_*_bg.*.wasm-base64.*` + `.next/standalone/node_modules/.prisma/client/query_engine_bg.wasm` in the same `RUN` step (Turbopack's `instrumentation.js.nft.json` does not apply `outputFileTracingExcludes`).
- `migrator-deps`: new stage `FROM base AS migrator-deps` (`WORKDIR /app`) copying **only** `package-lock.json` to `/tmp/package-lock.json` (no `package.json` in `/app`), installing only `prisma@$(node -p "require('/tmp/package-lock.json').packages['node_modules/prisma'].version")` with `--mount=type=cache,target=/root/.npm --no-save --ignore-scripts`, running `node node_modules/@prisma/engines/scripts/postinstall.js`, removing `/tmp/package-lock.json`, and deleting `node_modules/@prisma/engines/libquery_engine-*` and `node_modules/prisma/libquery_engine-*`.
- `migrator`: copy `node_modules` from `migrator-deps` (instead of `deps`), copy `package.json` and `prisma/`.
- `runner`: combine `addgroup`/`adduser` and `mkdir -p .next /app/public/uploads` + `chown -R nextjs:nodejs` cleanly while preserving `node`, `libc6-compat`, `openssl`, and `nextjs:nodejs` (`1001:1001`). (Ruling: omit no-op `rm -rf` on lower `base` OverlayFS layers since it adds whiteout metadata without reclaiming space.)

- [x] **Step 4: Verify TypeScript & Next.js build locally**

Run: `npm run typecheck && npm run build`
Expected: Both exit `0` with no `next.config.ts` type or trace warnings/errors.

---

### Task 3: Measure Optimized Delta & Run Production Smoke Verification

**Files:**

- None (verification & empirical comparison against Task 1 baseline)

**Interfaces:**

- Consumes: `./scripts/docker-measure.sh` (Task 1) and optimized build files (Task 2).
- Produces: Empirical Before vs. After comparison table + verified `migrator` and `runner` runtime tests.

- [x] **Step 1: Re-run `./scripts/docker-measure.sh` ("After")**

Run: `./scripts/docker-measure.sh`
Expected: Exits `0`; record exact After sizes, layer counts, cold/warm build times, and `/app/node_modules` breakdown, and build the side-by-side Before vs. After comparison table.

- [x] **Step 2: Verify unused Prisma WASM & `sharp` removal, `migrator` isolation, and `prisma migrate status`**

Run targeted verification against freshly built `runner` and `migrator` images:

- In `runner`: assert `find /app/node_modules/@prisma/client/runtime -name '*wasm-base64*'` is empty, `/app/node_modules/.prisma/client/query_engine_bg.wasm` does not exist, and `/app/node_modules/sharp` and `/app/node_modules/@img` do not exist.
- In `migrator`: assert `/app/node_modules/next`, `/app/node_modules/vitest`, and `/app/node_modules/playwright` do not exist, and boot a temporary Compose stack (`postgres` + `migrate`) to run `docker compose -p be-quiz-migstatus-$$ --env-file /dev/null -f docker-compose.prod.yml run --rm migrate ./node_modules/.bin/prisma migrate status` (cleaning up with `down -v`).

- [x] **Step 3: Run `./scripts/docker-smoke.sh`**

Run: `./scripts/docker-smoke.sh`
Expected: Exits `0` (`migrate` `exited:0`, `app` `healthy`, `GET /auth/login` `200`, `UID 1001` runtime upload write, `GET /uploads/smoke-check.png` `200` with `image/png` and `nosniff`, clean teardown).

---

### Task 4: Sync Documentation, Run Full Quality Gates & Release Closeout

**Files:**

- Modify: `docs/deployment/overview.md`
- Modify: `scripts/README.md`
- Modify: `CHANGELOG.md`
- Modify: `docs/superpowers/specs/2026-12-24-docker-image-optimization-design.md` (status update)

**Interfaces:**

- Consumes: Empirical Before/After figures from Task 3.
- Produces: Synchronized docs, passing `npm run check:all`, `documenting-feature-release` checklist completion, and fresh-context implementation review.

- [x] **Step 1: Update `docs/deployment/overview.md`, `scripts/README.md`, and `CHANGELOG.md`**

- Update `docs/deployment/overview.md` Section 2.1 (`Multi-Stage Build Architecture`) to document `migrator-deps`, BuildKit caching, `next.config.ts` trace exclusions, and stripped runtime binaries accurately.
- Update `scripts/README.md` to document `scripts/docker-measure.sh`.
- Update `CHANGELOG.md` (`## [Unreleased]`) summarizing the Docker image size and build-time optimization with verified numbers.
- Check `DEPLOYMENT.md` (note if `deps` stage reference in Step 4 line 68 still holds—`deps` still exists and has `tsx`, so it stays accurate!).

- [x] **Step 2: Run full repository quality gates (`npm run check:all`)**

Run: `npm run check:all`
Expected: `typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` all exit `0`.

- [x] **Step 3: Complete `documenting-feature-release` skill & fresh-context implementation review**

Invoke `documenting-feature-release` to verify all 6 release documentation gates, dispatch a fresh-context `general` subagent to independently review the entire branch diff and test/measurement evidence against `docs/superpowers/specs/2026-12-24-docker-image-optimization-design.md`, and report findings to the user without running `git commit`.
