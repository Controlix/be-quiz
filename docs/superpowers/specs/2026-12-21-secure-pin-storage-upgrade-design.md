# Design Specification: Secure PIN Storage Upgrade & Seamless Migration (`#C.1`)

**Date:** 2026-12-21  
**Roadmap Item:** `#C.1` (`docs/roadmap.md`)  
**Topic:** Authentication Cryptography, Offline Dump Protection & Production Secret Enforcement  
**Status:** Approved — Ready for Implementation Planning

---

## 1. Intent & Why

Currently, **be-quiz** hashes member 4-digit PINs (`0000–9999`) using unsalted SHA-256 (`hashToken(pin)` in `src/lib/crypto.ts`) and stores the resulting 64-character hex digest in `Member.pinHash`.

While online brute-force attempts are already throttled by `RateLimiterPrisma` (`ADR 0013`), an offline PostgreSQL database dump or off-site backup (`ADR 0014`) exposing unsalted SHA-256 digests allows instant rainbow-table lookup—and even salted hashing alone leaves 4-digit PINs vulnerable to exhaustive offline enumeration of all 10,000 combinations.

We want to upgrade PIN storage to **salted `scrypt` combined with a server-side secret (`PIN_PEPPER`)**, enforcing `PIN_PEPPER` strictly (fail-closed) in production, while **transparently migrating** existing members' hashes on their next successful login so zero teammates are locked out or forced through a PIN reset.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals

- **Salted Memory-Hard PIN Hashing:** Hash 4-digit PINs using Node.js built-in async `crypto.scrypt` with a per-PIN 16-byte random salt (`crypto.randomBytes(16)`), 64-byte derived key, and `HMAC-SHA256(pepper, pin)` input mixing.
- **Strict Fail-Closed Production Pepper (`PIN_PEPPER`):** When `NODE_ENV === "production"`, PIN hashing and verification MUST fail closed if `PIN_PEPPER` is missing, empty, or shorter than 16 characters after trimming.
- **Zero-Disruption Pepper Rotation (`PIN_PEPPER_PREVIOUS`):** Support an optional `PIN_PEPPER_PREVIOUS` environment variable so rotating `PIN_PEPPER` verifies existing logins against the previous pepper and transparently re-hashes them under the new `PIN_PEPPER`.
- **Seamless Transparent Login Migration & One-Time Session Upgrade:** On successful login, automatically upgrade any legacy unsalted SHA-256 hash (`^[0-9a-f]{64}$`) or outdated `scrypt` parameter/pepper version to the current `scrypt$v1$...` format without changing any member's PIN. Furthermore, in `validateSession()`, invalidate any existing 90-day rolling session whose member still holds a legacy SHA-256 `pinHash` so already-logged-in devices are prompted once on `/auth/login` when they next open the app and immediately upgrade their database hash (while preserving `pinHash === null` onboarding sessions and `scrypt$v1$...` sessions).
- **Follow-Up Cleanup Task (`#C.8`):** Add a Tier 4/5 cleanup item (`#C.8 Retire Legacy Unsalted SHA-256 PIN Migration Fallback`) to `docs/roadmap.md` so the legacy SHA-256 verification and session-invalidation code can be cleanly removed once all active members have logged in and migrated to `scrypt$v1$...`.
- **Zero Database Migration:** Store the versioned self-describing hash string (`scrypt$v1$<N>$<r>$<p>$<saltHex>$<keyHex>`) inside the existing `Member.pinHash` (`String?` / `TEXT`) column.
- **Production, CI & E2E Parity:** Wire `PIN_PEPPER` cleanly into `docker-compose.prod.yml`, `scripts/docker-smoke.sh`, `playwright.config.ts`, `tests/e2e-browser/helpers/e2eDb.ts`, `.env.example`, and deployment documentation.

### Non-Goals

- **Changing PIN Length or Login UX:** Teammates continue using personal 4-digit numeric PINs (`LoginPinClient`, `/auth/set-pin`, `/auth/join`).
- **Changing Session or Invite Token Hashing:** `Session.tokenHash` and `Invite.tokenHash` hold 256-bit random tokens (`generateSecureToken()`) looked up by unique DB index (`where: { tokenHash }`); `hashToken()` remains fast SHA-256 strictly for high-entropy tokens.
- **Offline Batch Re-Hashing of Existing DB Rows:** Legacy SHA-256 hashes are upgraded lazily upon each member's next login (no standalone migration script required).

### Anti-Goals

- **Silent Unpeppered Production Fallback:** Production must never silently hash or verify PINs without a valid `PIN_PEPPER`.
- **Blocking the Event Loop:** Never use synchronous `crypto.scryptSync` inside Next.js server handlers or actions.
- **Breaking `next build` or Healthchecks:** Never validate `PIN_PEPPER` at module import time or during `next build` (which runs under `NODE_ENV=production` inside Docker `builder` and CI without runtime secrets), and keep `GET /auth/login` (healthcheck) operational without calling PIN crypto.
- **Race-Unsafe Migration Overwrites:** Never overwrite `Member.pinHash` unconditionally during login migration if an admin concurrently reset the member's PIN to `null`.

---

## 3. Considered Approaches

1. **Approach 1: Versioned `scrypt` format in `Member.pinHash` + optional `PIN_PEPPER`**
   - Distinguishes unpeppered `scrypt` from peppered `scrypt` so deployments without `PIN_PEPPER` fall back to salted `scrypt`.
   - _Trade-off:_ Avoids fail-closed errors if `PIN_PEPPER` is forgotten, but allows production to run without offline 10,000-PIN brute-force protection.
2. **Approach 2: Versioned `scrypt` format in `Member.pinHash` + Strict Mandatory `PIN_PEPPER` in Production _(Selected)_**
   - Uses Node.js 24 built-in async `crypto.scrypt` + `HMAC-SHA256(PIN_PEPPER, pin)` in `Member.pinHash`, failing closed in `NODE_ENV === "production"` when `PIN_PEPPER` is absent or `< 16` chars, with transparent migration from legacy SHA-256 and `PIN_PEPPER_PREVIOUS` rotation support.
   - _Trade-off:_ Guarantees every production PIN check enforces the server-side pepper; requires configuring `PIN_PEPPER` in Dokploy's Environment tab and injecting test peppers in Playwright E2E (`next start`) and `scripts/docker-smoke.sh` (both run with `NODE_ENV=production`).
3. **Approach 3: Third-party `argon2` / `bcryptjs` package + separate `pinSalt` / `pinVersion` DB columns**
   - Adds an npm dependency and a Prisma schema migration.
   - _Trade-off:_ `argon2` introduces native Alpine `linux-musl` build complexity and CVE surface (`audit-ci` empty-allowlist policy), and extra DB columns add migration ceremony with no security advantage over Node's built-in `crypto.scrypt`.

---

## 4. Architecture & Detailed Design

### 4.1 Cryptographic Design & Hash Format (`src/lib/crypto.ts`)

Keep `hashToken(token: string)` and `generateSecureToken()` unchanged for `Session` and `Invite` tokens, and add dedicated async PIN hashing and verification functions in `src/lib/crypto.ts` (keep internal constants/helpers such as `PIN_SCRYPT_PARAMS`, `DEV_TEST_PIN_PEPPER`, and `resolvePinPeppers` unexported so `npm run knip:prod` sees zero unused production exports):

- **Algorithm & Cost Parameters:**
  - `PIN_SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keyLen: 64, saltBytes: 16 }` (16 MiB memory per derivation, well within Node's default 32 MiB `maxmem` limit, taking ~25–60 ms asynchronously in Node 24 OpenSSL).
  - Wrap `crypto.scrypt` in an explicit `new Promise<Buffer>(...)` helper rather than `util.promisify` to keep TypeScript overload typing clean under `recommendedTypeChecked`.
  - Stored string format (7 `$`-delimited fields):
    `scrypt$v1$<N>$<r>$<p>$<saltHex>$<derivedKeyHex>`
- **Peppering (`HMAC-SHA256`):**
  - Before calling `crypto.scrypt`, derive `pepperedInput = crypto.createHmac("sha256", pepper).update(pin, "utf8").digest()`.
  - Pass `pepperedInput` (32-byte `Buffer`) and the random 16-byte `salt` (`Buffer`) to `crypto.scrypt`.
  - Why HMAC-SHA256: cleanly binds `pepper` as a cryptographic key with fixed-length output and avoids concatenation/delimiter ambiguity.
- **Lazy Runtime Pepper Resolution (`resolvePinPeppers()`):**
  - Reads `process.env.PIN_PEPPER?.trim() ?? ""` and `process.env.PIN_PEPPER_PREVIOUS?.trim() ?? ""` on each `hashPin` / `verifyPin` invocation (never at module top-level so `next build` and `GET /auth/login` never fail when runtime secrets are absent).
  - **When `process.env.NODE_ENV === "production"` (Fail-Closed):**
    - If `current.length < 16`, throw `new Error("Serverconfiguratiefout: PIN_PEPPER ontbreekt of is te kort (minimaal 16 tekens).")` (never include secret material in error text).
    - If `previous` is non-empty and `previous.length < 16`, ignore `previous` (set to `""` so short rotation values never verify or throw).
  - **When `process.env.NODE_ENV !== "production"` (`development` / `test`):**
    - If `current` is non-empty, use it as `current`; otherwise fall back to a deterministic non-production constant (`DEV_TEST_PIN_PEPPER = "be-quiz-dev-test-pepper-not-for-production"`) so `npm run dev` and Vitest (`environment: "node"`) work out of the box while allowing tests to override `PIN_PEPPER` and `NODE_ENV` via `vi.stubEnv`.
- **`hashPin(pin: string): Promise<string>`:**
  - Validate `/^\d{4}$/.test(pin)` (throw `"PIN moet exact 4 cijfers bevatten"` if invalid).
  - Resolve `current` pepper via `resolvePinPeppers()`.
  - Generate `salt = crypto.randomBytes(16)`.
  - Derive 64-byte `derivedKey` via the Promise-wrapped `crypto.scrypt`.
  - Return `` `scrypt$v1$${N}$${r}$${p}$${salt.toString("hex")}$${derivedKey.toString("hex")}` ``.
- **`verifyPin(pin: string, storedHash: string): Promise<{ valid: boolean; needsRehash: boolean }>`:**
  - Pure cryptographic verification (zero Prisma calls inside `crypto.ts`).
  - Always call `resolvePinPeppers()` **first** (even before inspecting `storedHash` format) so a production deployment without a valid `PIN_PEPPER` fails closed on every verification attempt rather than accepting or partially verifying hashes.
  - Validate `/^\d{4}$/.test(pin)` → if false, return `{ valid: false, needsRehash: false }`.
  - **Path A — Versioned `scrypt` (`storedHash.startsWith("scrypt$")`):**
    - Parse 7 `$`-separated parts: `prefix === "scrypt"`, `version === "v1"`, positive integers `N` (power of two, `1024 <= N <= 32768`), `r` (`1 <= r <= 32`), `p` (`1 <= p <= 16`), memory cap `128 * N * r * p <= 32 * 1024 * 1024` (staying strictly within Node's 32 MiB default `maxmem`), `saltHex` matching `/^[0-9a-f]{32,}$/i` with even length, and `keyHex` matching `/^[0-9a-f]{128}$/i` (strict hex validation before `Buffer.from(..., "hex")` so non-hex chars never truncate and cause `timingSafeEqual` `RangeError`). If malformed or out of bounds, return `{ valid: false, needsRehash: false }`.
    - Derive candidate key with `current` pepper and parsed `(salt, N, r, p)` and compare using `crypto.timingSafeEqual`.
    - If matched: `needsRehash = N !== CURRENT_N || r !== CURRENT_R || p !== CURRENT_P`; return `{ valid: true, needsRehash }`.
    - If not matched and `previous` pepper is non-empty and `previous !== current`: derive candidate key with `previous` pepper and compare via `crypto.timingSafeEqual`. If matched, return `{ valid: true, needsRehash: true }`.
    - Otherwise return `{ valid: false, needsRehash: false }`.
  - **Path B — Legacy Unsalted SHA-256 (`/^[0-9a-f]{64}$/i.test(storedHash)`):**
    - Compute `candidateDigest = Buffer.from(hashToken(pin), "hex")` and `storedDigest = Buffer.from(storedHash, "hex")`.
    - Compare with `crypto.timingSafeEqual`.
    - If matched, return `{ valid: true, needsRehash: true }`; otherwise `{ valid: false, needsRehash: false }`.
  - **Path C — Any other unrecognized string:**
    - Return `{ valid: false, needsRehash: false }`.

### 4.2 Auth Layer & Race-Safe Transparent Migration (`src/lib/auth.ts` & `src/actions/authActions.ts`)

- **`isLegacySha256PinHash(pinHash: string | null | undefined): boolean` (`src/lib/crypto.ts`):**
  - Exported pure helper returning `typeof pinHash === "string" && /^[0-9a-f]{64}$/i.test(pinHash)`.
  - Specifically matches legacy 64-character hex SHA-256 digests without matching `null` (onboarding/reset accounts) or `scrypt$v1$...` hashes.
- **`validateSession(token: string)` (`src/lib/auth.ts`):**
  - After confirming the session exists and is not expired, check `if (isLegacySha256PinHash(session.member.pinHash))`:
    - Delete the stale session row (`await prisma.session.delete({ where: { id: session.id } }).catch(() => {})`) and return `null`.
    - Result: the next time an already-logged-in user opens the app (across `/quizzes`, `/quizzes/[id]`, `/quizzes/new`, `/quizzes/[id]/edit`, `/admin`, Server Actions, or API routes), they are cleanly routed to `/auth/login`, enter their existing 4-digit PIN once, upgrade `Member.pinHash` to `scrypt$v1$...`, and receive a fresh 90-day rolling session.
    - Sessions with `pinHash === null` (invite/reset onboarding to `/auth/set-pin`) and already-upgraded `scrypt$v1$...` sessions remain completely unaffected.
- **`setMemberPin(memberId: string, pin: string): Promise<void>`:**
  - Validate `/^\d{4}$/.test(pin)`.
  - Compute `const pinHash = await hashPin(pin);`.
  - Update `prisma.member.update({ where: { id: memberId }, data: { pinHash } })`.
- **`verifyMemberPin(memberId: string, pin: string): Promise<boolean>`:**
  - Validate `/^\d{4}$/.test(pin)`; if false, return `false`.
  - Fetch `member = await prisma.member.findUnique({ where: { id: memberId }, select: { pinHash: true } })`.
  - If `!member?.pinHash`, return `false`.
  - Run `const { valid, needsRehash } = await verifyPin(pin, member.pinHash);`.
  - If `!valid`, return `false`.
  - If `needsRehash`:
    - Compute `const upgradedHash = await hashPin(pin);`.
    - Perform a conditional atomic update (`prisma.member.updateMany({ where: { id: memberId, pinHash: member.pinHash }, data: { pinHash: upgradedHash } })`) so if an administrator concurrently reset the member's PIN (`pinHash: null`) or another concurrent login already upgraded `pinHash`, the stale write cleanly no-ops instead of overwriting a reset account! _(Maker call — see §7)._
  - Return `true`.
- **`loginWithPinAction` & `setupInitialPinAction` (`src/actions/authActions.ts`):**
  - `checkLockout` in `loginWithPinAction` continues executing **before** `verifyMemberPin` so locked-out members/IPs never trigger `scrypt` CPU work.
  - Existing `try/catch` blocks catch configuration errors thrown by `hashPin`/`verifyPin` (e.g. missing `PIN_PEPPER` in production) and return `{ success: false, error: getErrorMessage(...) }` without setting a session cookie or resetting `pin_member` rate limits.
  - Note: Because `verifyMemberPin` is called inside `loginWithPinAction` (and `setMemberPin` inside `setupInitialPinAction`), no changes to action signatures or client UI (`LoginPinClient`, `SetPinClient`) are required.

### 4.3 Production Container, CI, E2E & Seed Impact

- **`docker-compose.prod.yml`:**
  - Add `PIN_PEPPER: ${PIN_PEPPER:-}` and `PIN_PEPPER_PREVIOUS: ${PIN_PEPPER_PREVIOUS:-}` to `services.app.environment`.
- **`scripts/docker-smoke.sh`:**
  - Because `docker-smoke.sh` passes `--env-file /dev/null` and `app` runs `NODE_ENV=production`, generate an ephemeral smoke-only `PIN_PEPPER` at runtime (e.g., via `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`, avoiding hardcoded secret strings that trip `secretlint`) and inject it into the generated `$OVERRIDE_FILE` (`services.app.environment.PIN_PEPPER`), keeping the smoke stack self-contained and verifying `GET /auth/login` + `/uploads/` under production rules.
- **`playwright.config.ts` & `tests/e2e-browser/helpers/e2eDb.ts`:**
  - `next start -p 3100` executes with `NODE_ENV=production` and receives `PIN_PEPPER` from `webServer.env`, whereas `e2eDb.ts` executes inside Playwright's test worker process (`NODE_ENV !== "production"`). Both `playwright.config.ts` (`webServer.env.PIN_PEPPER`) and `tests/e2e-browser/helpers/e2eDb.ts` (before calling `await hashPin(...)`) MUST resolve the exact same fallback (`process.env.PIN_PEPPER || "e2e-test-pin-pepper-not-for-production"`) so seeded member PINs (`Marc`, `Sarah`, `Pieter`, `Gast`) match the running Next.js server.
- **`prisma/seed.ts`:**
  - Seeds Marc (`ADMIN`) with `pinHash: null` and an `Invite` token (`crypto.createHash("sha256")`), so `prisma/seed.ts` does not hash PINs and remains unaffected.
- **Documentation & Env Templates:**
  - Update `.env.example`, `DEPLOYMENT.md`, `docs/deployment/overview.md`, `docs/infrastructure/backing-services.md`, and `docs/architecture/roles-and-permissions.md` to document `PIN_PEPPER` (required in production, `>= 16` chars, e.g. generated via `openssl rand -hex 32`), `PIN_PEPPER_PREVIOUS` (optional zero-downtime rotation variable), and recovery guidance (admin PIN reset links still recover members if `PIN_PEPPER` is ever lost).

---

## 5. ADR Compliance Check

- **ADR 0001 (Next.js App Router & Server Actions):** Compliant — `scrypt` hashing/verification executes exclusively on the server via Server Actions and `src/lib/auth.ts`.
- **ADR 0004 (Code Quality & Security Tooling):** Compliant — uses Node.js built-in `node:crypto` (`scrypt`, `createHmac`, `randomBytes`, `timingSafeEqual`) with zero new npm dependencies (keeping `audit-ci.json` `allowlist: []` empty) and zero hardcoded production secrets (`secretlint` clean).
- **ADR 0009 (Versioned Prisma Migrate Workflow):** Compliant — reuses `Member.pinHash` (`String?` / `TEXT`); zero schema or migration changes required.
- **ADR 0010 & ADR 0017 (Dokploy / Docker Production Hosting):** Compliant — wires `PIN_PEPPER` and `PIN_PEPPER_PREVIOUS` into `docker-compose.prod.yml`, `scripts/docker-smoke.sh`, `DEPLOYMENT.md`, and `docs/deployment/overview.md`.
- **ADR 0011 (Multi-Layer Testing Strategy):** Compliant — tested via Vitest (`environment: "node"`), Playwright E2E (`next start`), and `docker-smoke.sh`.
- **ADR 0013 (Rate-Limiting & PIN Abuse Protection Architecture) & New-ADR Trigger Evaluation:**
  - Triggers **(b)** (establishes a new system-wide security & deployment invariant: mandatory production `PIN_PEPPER` fail-closed enforcement and salted `scrypt` storage) and **(c)** (decides among competing architectural trade-offs—fail-closed mandatory pepper vs. optional pepper vs. third-party `argon2`—that persist across future deployments and backups) apply.
  - **Action Required:** Create **`docs/adr/0018-salted-scrypt-pin-storage-and-pepper.md`** using `docs/adr/template.md` and cross-reference `ADR 0013` and `ADR 0017`.

---

## 6. Testing & Verification Strategy

- **Pure Unit Tests (`tests/unit/pinCrypto.test.ts`):**
  - `hashPin` outputs `scrypt$v1$16384$8$1$<32-hex-salt>$<128-hex-key>` and generates unique salts for identical PINs (`"0123"`).
  - `verifyPin` accepts matching PINs (`needsRehash: false`) and rejects wrong PINs (`valid: false`) and non-4-digit inputs.
  - `verifyPin` verifies legacy 64-char SHA-256 hex hashes with `needsRehash: true` (and rejects wrong PINs with `valid: false`).
  - `verifyPin` flags outdated cost parameters (e.g., `N=8192`) as `valid: true, needsRehash: true`, and rejects malformed `scrypt$` payloads safely (`valid: false`)—including non-hex characters of exact length (e.g., 128 `'g'` characters) and over-budget `N`/`r`/`p` combinations exceeding the 32 MiB memory cap without throwing `RangeError` or `scrypt` parameter errors.
  - **Fail-closed production checks (`vi.stubEnv("NODE_ENV", "production")`):** missing, whitespace-only, or `< 16`-char `PIN_PEPPER` throws cleanly in both `hashPin` and `verifyPin` (even when `storedHash` is a legacy SHA-256 hash or malformed string), while `>= 16`-char `PIN_PEPPER` succeeds.
  - **Pepper mismatch & rotation:** changing `PIN_PEPPER` without `PIN_PEPPER_PREVIOUS` returns `valid: false`; setting a valid `PIN_PEPPER_PREVIOUS` verifies with `valid: true, needsRehash: true`; setting a `< 16`-char `PIN_PEPPER_PREVIOUS` under `NODE_ENV === "production"` is ignored (`valid: false`).
- **PostgreSQL Auth & Migration Integration Tests (`tests/auth/pinAuth.test.ts`, `tests/integration/authHardening.test.ts`):**
  - Update existing `pinHash` assertions in `tests/integration/authHardening.test.ts` (which asserted `hashToken(...)` equality) to verify `scrypt$v1$` format + `verifyMemberPin` behavior.
  - Verify `validateSession` deletes and rejects sessions whose member has a legacy 64-hex SHA-256 `pinHash`, while keeping `pinHash === null` (onboarding) and `scrypt$v1$...` sessions valid.
  - Verify seamless login migration via `loginWithPinAction`: seed a member with legacy `hashToken("1234")`, assert first login succeeds and transparently upgrades `Member.pinHash` in DB to `scrypt$v1$...`, and assert subsequent login with `"1234"` succeeds while wrong PIN `"9999"` fails and keeps `scrypt$v1$...` intact.
  - Verify race-safe conditional rehash in `verifyMemberPin`: simulate `pinHash` changing (e.g., concurrent admin reset to `null` or already migrated) between initial read and conditional `updateMany`, confirming `Member.pinHash` is not overwritten with a stale hash.
  - Verify `PIN_PEPPER_PREVIOUS` rotation via `loginWithPinAction` re-hashes the DB row under the new `PIN_PEPPER`.
  - Verify `loginWithPinAction` and `setupInitialPinAction` fail closed (returning `{ success: false }` without creating a session cookie or mutating `pinHash`) when `NODE_ENV === "production"` and `PIN_PEPPER` is unset.
  - Verify existing test suites that seed `pinHash` (`tests/actions/guestReadOnlyActions.test.ts`, `tests/actions/adminGuestActions.test.ts`) remain compatible (or use `hashPin` where appropriate).
- **E2E & Container Smoke:**
  - `npm run test:e2e` passes against `next start` (`NODE_ENV=production`) with `PIN_PEPPER` wired in `playwright.config.ts` and `e2eDb.ts`.
  - `./scripts/docker-smoke.sh` (when Docker is available) passes with `PIN_PEPPER` injected into the smoke compose override.
- **Full Quality Gate:** `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).

---

## 7. Maker Calls & Items Left to the Builder

### Maker Calls Made During Design (Check While Reading)

1. **Lazy runtime validation of `PIN_PEPPER`:** Checked inside `hashPin` / `verifyPin` rather than at module import time or server startup so `next build` (which runs with `NODE_ENV=production` during Docker builds without secrets) and `GET /auth/login` Docker healthchecks succeed cleanly.
2. **Minimum 16-character `PIN_PEPPER` in production (`>= 16` after `.trim()`):** Prevents weak or empty secrets in production while allowing arbitrary explicit test values or automatic fallback in `development` / `test`.
3. **Conditional `updateMany` for transparent re-hashing (`where: { id: memberId, pinHash: member.pinHash }`):** Prevents a concurrent login migration from overwriting an admin's simultaneous `adminResetMemberPinAction` (`pinHash: null`).
4. **Separate `PIN_PEPPER_PREVIOUS` rotation support:** Allows rotating `PIN_PEPPER` in Dokploy without forcing all teammates to re-onboard via invite links.
5. **Non-production fallback constant:** When `NODE_ENV !== "production"` and `PIN_PEPPER` is unset, `crypto.ts` uses a fixed non-production constant so `npm run dev` and `npm test` work with zero local `.env` setup.

### Left to the Builder / Implementation Plan

- Exact error message phrasing in Dutch matching `src/actions/authActions.ts`.
- Updating existing test fixtures (`tests/integration/authHardening.test.ts`, `tests/actions/guestReadOnlyActions.test.ts`, `tests/actions/adminGuestActions.test.ts`, `tests/e2e-browser/helpers/e2eDb.ts`).
- Authoring `docs/adr/0018-salted-scrypt-pin-storage-and-pepper.md` and syncing docs during implementation (`writing-plans` + `documenting-feature-release`).
