# Design Specification: Docker Image Size & Build-Time Optimization

**Date:** 2026-12-24  
**Branch:** `perf/docker-image-optimization`  
**Topic:** Infrastructure & Deployment — Docker Build Speed & Image Size Reduction (`app` & `migrate`)  
**Status:** Implemented & Verified (Pending Final Whole-Branch Review)

---

## 1. Intent & The Why

Production deployment (`docker-compose.prod.yml` per `ADR 0010` and `ADR 0017`) builds two images from `Dockerfile`:

- **`app` (`target: runner`):** Currently **289 MB**. Next.js standalone file tracing (`@vercel/nft`) bundles `~55.6 MB` of unused Prisma WASM/multi-database engines (`cockroachdb`, `mysql`, `sqlite`, `sqlserver`, `postgresql` edge WASM) alongside `~18.5 MB` of `sharp` + `libvips` even though all four `<Image>` components in `src/components/` already pass `unoptimized`.
- **`migrate` (`target: migrator`):** Currently **957 MB**. `Dockerfile` copies the entire `deps/node_modules` directory (`865.7 MB` unpacked), shipping `next`, `@next/swc-linux-x64-musl`, `playwright`, `eslint`, `typescript`, `vitest`, `lucide-react`, `date-fns`, and other obsolete packages when `prisma migrate deploy` / `migrate status` only requires `prisma` + `schema-engine`.

In addition, `Dockerfile` currently invalidates the `deps` `npm ci` layer whenever `prisma/schema.prisma` changes, rebuilds `migrator` serially behind the full `deps` install, and runs `npm ci` and `next build` without BuildKit cache mounts.

---

## 2. Goals, Non-Goals & Anti-Goals

### 2.1 Goals

1. **Measure Baseline First:** Create `scripts/docker-measure.sh` and record empirical "Before" image sizes, unpacked `/app` breakdowns, and build timings on the unmodified branch before changing any build configuration.
2. **Isolate `migrator` Dependencies:** Give `migrator` a dedicated `migrator-deps` stage installing only the exact `prisma` version resolved in `package-lock.json` (staying automatically synchronized with Dependabot bumps) plus its Alpine `schema-engine` binary, removing `libquery_engine-*`.
3. **Eliminate Unused Standalone Runtime Baggage (`runner`):** Configure `images: { unoptimized: true }` and `outputFileTracingExcludes` in `next.config.ts` to drop `sharp` / `libvips`, and prune unused Prisma WASM/compiler files from `.next/standalone` in `builder` (since Turbopack's `instrumentation.js.nft.json` trace bypasses `outputFileTracingExcludes`).
4. **Accelerate Repeat Builds:** Add BuildKit cache mounts (`--mount=type=cache`) for `/root/.npm` and `/app/.next/cache`, remove `COPY prisma/schema.prisma` from `deps`, and exclude `.github/`, `.husky/`, `scripts/`, and markdown (`*.md`) from `.dockerignore`.
5. **Empirical Delta & Full Smoke Verification:** Re-run `scripts/docker-measure.sh` after optimization to document exact before/after deltas, pass `./scripts/docker-smoke.sh`, and pass `npm run check:all`.

### 2.2 Non-Goals

- Switching base OS away from `node:24-alpine` to distroless or custom-compiled Node binaries.
- Modifying `docker-compose.prod.yml` services, ports, volumes, or `UID 1001` ownership invariants.
- Changing `<Image>` component markup or introducing server-side `/_next/image` resizing.

### 2.3 Anti-Goals

- Hardcoding a `prisma` version string inside `Dockerfile` that could drift out of sync when Dependabot updates `package-lock.json`.
- Deleting internal `prisma/build/*.wasm` files blindly if doing so breaks `prisma migrate deploy` or `prisma migrate status`.
- Skipping TypeScript or Next.js build checks during `next build`.

---

## 3. Approaches Evaluated

| Approach                                          | Summary                                                                                                                                                                                                                                                 | Trade-offs                                                                                                                                                                | Decision     |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------- |
| **1. `migrator` Split + BuildKit Cache Only**     | Isolate `migrator` and add `--mount=type=cache`; leave `next.config.ts` and `runner` untouched.                                                                                                                                                         | Minimal surface change, but leaves `~74 MB` of unused Prisma WASM and `sharp` inside `app`.                                                                               | Rejected     |
| **2. Full Safe Optimization on `node:24-alpine`** | Isolate `migrator-deps` pinned via `package-lock.json`, add BuildKit cache mounts, tighten `.dockerignore`, configure `images: { unoptimized: true }` + `outputFileTracingExcludes`, and prune unused Prisma WASM from `.next/standalone` in `builder`. | ~60% combined size reduction (`~1.25 GB → ~490 MB`) and faster repeat builds while keeping `node:24-alpine` base layers, `UID 1001`, and all operational commands intact. | **Selected** |
| **3. Bare `alpine:3.21` + Copied `node` Binary**  | Replace `node:24-alpine` in `runner` with bare `alpine:3.21` and manually copied `node` + `libstdc++` + `libgcc`.                                                                                                                                       | Saves only a few extra MB over stripping `node:24-alpine` while adding fragile manual shared-library tracking across Node upgrades.                                       | Rejected     |

---

## 4. Detailed Design

### 4.1 Measurement Tooling (`scripts/docker-measure.sh`)

- Builds `migrator` and `runner` targets from `Dockerfile` (supporting `--no-cache` or cached warm timing modes, or measuring clean build + warm cached rebuild cleanly) and captures:
  - Image sizes (`docker image inspect --format '{{.Size}}'`),
  - Unpacked `/app` and `/app/node_modules` top-level sizes inside each container,
  - Layer count and build elapsed seconds.
- Cleans up its temporary measurement tags cleanly on exit (without touching production volumes).
- Registered in `scripts/README.md` (operational shell script under `scripts/`, excluded from Vitest/Sonar/Knip per `ADR 0011` and `knip.json`).

### 4.2 `.dockerignore` Tightening

Add non-runtime repository files not needed by `next build` or `migrator` (`src/` and `prisma/` have zero imports or runtime references to `scripts/`, `.github/`, or markdown files):

- `.github/`
- `.husky/`
- `scripts/`
- `*.md` (replaces individual `README.md`, `CHANGELOG.md`, `DEPLOYMENT.md`, `AGENTS.md` entries cleanly; verified no `.md` files exist in `src/`, `prisma/`, or `public/`)
- `.prettierrc*`, `.prettierignore`, `.secretlintrc*`

### 4.3 `next.config.ts` Standalone Trace & Image Config

- Set `images: { unoptimized: true }` matching the `unoptimized` prop already passed by all 4 `<Image>` components (`FeedbackWidget.tsx`, `QuizEntryForm.tsx`, `FlyerLightbox.tsx`, `QuizDetailClient.tsx`), ensuring Next.js never invokes lazy `getSharp()` at runtime.
- Set `outputFileTracingExcludes` using `"**/*"` (which matches route traces `"/*"`, `"instrumentation"`, and `"next-server"` in Next.js 16.5.1's `collect-build-traces.js`, since `src/instrumentation.ts` transitively traces `@prisma/client` and `next-server` unconditionally traces `sharp`) to exclude unused multi-DB/WASM Prisma engine files and `sharp` / `@img/*` while keeping `libquery_engine-linux-musl-openssl-3.0.x.so.node` and JS client runtimes:
  - `./node_modules/@prisma/client/runtime/query_engine_bg.*.wasm-base64.*`
  - `./node_modules/@prisma/client/runtime/query_compiler_bg.*.wasm-base64.*`
  - `./node_modules/.prisma/client/query_engine_bg.wasm`
  - `./node_modules/sharp/**/*`
  - `./node_modules/@img/**/*`

### 4.4 `Dockerfile` Multi-Stage Optimizations

1. **`deps` stage:**
   - Remove `COPY prisma/schema.prisma ./prisma/schema.prisma` (not read by `npm ci --ignore-scripts` or `@prisma/engines/scripts/postinstall.js`), so schema changes do not invalidate the full `npm ci` layer.
   - Add `RUN --mount=type=cache,target=/root/.npm HUSKY=0 npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js`.
2. **`builder` stage:**
   - Add `--mount=type=cache,target=/app/.next/cache` on the `next build` step (`./node_modules/.bin/prisma generate && ./node_modules/.bin/next build`) to preserve incremental Next.js build cache across builds.
   - Prune `.next/standalone/node_modules/@prisma/client/runtime/query_*_bg.*.wasm-base64.*` and `.next/standalone/node_modules/.prisma/client/query_engine_bg.wasm` in the same `RUN` step (empirically required because Next.js 16.5.1 Turbopack's `instrumentation.js.nft.json` does not apply `outputFileTracingExcludes`).
   - Combine `COPY --from=deps /app/node_modules ./node_modules` and `COPY . .` cleanly as before.
3. **`migrator-deps` & `migrator` stages:**
   - New `migrator-deps` stage (`FROM base AS migrator-deps`): declares `WORKDIR /app`, copies **only** `package-lock.json` to `/tmp/package-lock.json` (with **no** `package.json` in `/app` so npm does not reconcile all 337 project dependencies), resolves the exact locked `prisma` version via `node -p "require('/tmp/package-lock.json').packages['node_modules/prisma'].version"`, installs only `prisma@${PRISMA_VER}` with `--mount=type=cache,target=/root/.npm --no-save --ignore-scripts`, runs `node node_modules/@prisma/engines/scripts/postinstall.js`, removes `/tmp/package-lock.json`, and deletes `node_modules/@prisma/engines/libquery_engine-*` and `node_modules/prisma/libquery_engine-*` (unused by `migrate deploy` / `migrate status`).
   - `migrator` stage copies `/app/node_modules` from `migrator-deps` (instead of `deps`), plus `package.json` and `prisma/`.
4. **`runner` stage:**
   - Combine `addgroup`/`adduser` and `mkdir -p .next /app/public/uploads` + `chown -R nextjs:nodejs` cleanly while preserving `node:24-alpine`, `libc6-compat`, `openssl`, `nextjs:nodejs` (`1001:1001`), and `CMD ["node", "server.js"]`. (Avoids no-op `rm -rf` on lower `base` OverlayFS layers, which would only add whiteout metadata without shrinking image size.)

---

## 5. ADR Compliance Check

| Accepted ADR | Relevance & Compliance Verification                                                                                                                                                             | Action Needed |
| :----------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------ |
| **ADR 0004** | Preserves ESLint, Prettier, Secretlint, `audit-ci`, and Knip checks (`npm run check:all`).                                                                                                      | None          |
| **ADR 0009** | Preserves checked-in `prisma/migrations/` applied by `migrator` via `./node_modules/.bin/prisma migrate deploy`.                                                                                | None          |
| **ADR 0010** | Preserves `node:24-alpine`, Next.js `output: "standalone"`, `CMD ["node", "server.js"]`, `UID 1001` (`nextjs`), `/app/public/uploads` runtime serving, and `docker-compose.prod.yml` structure. | None          |
| **ADR 0011** | Container smoke testing (`./scripts/docker-smoke.sh`) and CLI measurement script under `scripts/` comply with Layer 2 & tooling exclusion boundaries.                                           | None          |
| **ADR 0017** | Aligns with Dokploy Standalone Docker as the exclusive production runtime and minimizes bundle weight.                                                                                          | None          |

**New-ADR Trigger Check:** No new runtime dependencies, no new backing services, and no change to system-wide security, auth, deployment, or testing invariants (`images: { unoptimized: true }` merely matches existing per-component `unoptimized` usage, and `Dockerfile` keeps `node:24-alpine`, `UID 1001`, and `migrator` behavior intact). **No new ADR required.**

---

## 6. Review Focus & Testing Strategy (Traceability)

1. **Baseline Measurement First:** Execute `scripts/docker-measure.sh` before modifying `.dockerignore`, `next.config.ts`, or `Dockerfile` and record exact Before metrics.
2. **Delta Measurement After Optimization:** Re-run `scripts/docker-measure.sh` after implementing changes and verify significant MB/% reduction in both `app` (`runner`) and `migrate` (`migrator`), confirming unused Prisma WASM files and `sharp` are absent from `/app/node_modules` inside `app`, and obsolete devDependencies/Next.js files are absent from `migrate`.
3. **End-to-End Container Smoke Verification:** Run `./scripts/docker-smoke.sh` (verifying `migrator` `exited:0`, `prisma migrate deploy` against `postgres:17-alpine`, `app` healthcheck `healthy`, `GET /auth/login` HTTP `200`, `UID 1001` write to `/app/public/uploads`, and `GET /uploads/smoke-check.png` HTTP `200`), plus test `prisma migrate status` against a `migrator` container.
4. **Full Repository Quality Gates:** Run `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) and confirm exit `0`.
