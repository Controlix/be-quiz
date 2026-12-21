# Secure PIN Storage Upgrade & Seamless Migration (`#C.1`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade 4-digit PIN storage from unsalted SHA-256 to salted `scrypt` with mandatory production `PIN_PEPPER` (fail-closed), `PIN_PEPPER_PREVIOUS` rotation, race-safe transparent login migration, one-time session invalidation for un-migrated SHA-256 sessions, and `#C.8` cleanup tracking.

**Architecture:** Isolate pure `node:crypto` async `scrypt` + `HMAC-SHA256` peppering and format verification (`hashPin`, `verifyPin`, `isLegacySha256PinHash`) in `src/lib/crypto.ts`, while `src/lib/auth.ts` (`setMemberPin`, `verifyMemberPin`, `validateSession`) owns PostgreSQL persistence, conditional race-safe re-hashing (`updateMany`), and legacy SHA-256 session invalidation. Keep `hashToken()` unchanged for 256-bit `Session` and `Invite` tokens, wire `PIN_PEPPER` across Docker/E2E/docs, and record the new security invariant in `ADR 0018`.

**Tech Stack:** Next.js 16 (App Router, Server Actions), TypeScript ~6.0.3 (`strict`, `noUnusedLocals`), Node.js 24 (`node:crypto`), PostgreSQL 17 + Prisma 6.19.3, Vitest (`environment: "node"`), Playwright (`next start`), Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-21-secure-pin-storage-upgrade-design.md`

---

## Global Constraints

- **No New npm Dependencies:** Use Node.js built-in `node:crypto` (`scrypt`, `createHmac`, `randomBytes`, `timingSafeEqual`) so `audit-ci.json` `allowlist: []` remains strictly empty (`ADR 0004`).
- **Zero Prisma Migration:** Store `scrypt$v1$16384$8$1$<saltHex>$<keyHex>` in existing `Member.pinHash` (`String?`) (`ADR 0009`).
- **Async Non-Blocking `scrypt`:** Wrap `crypto.scrypt` in `new Promise<Buffer>(...)`; never use `crypto.scryptSync`.
- **Fail-Closed Production Pepper:** In `NODE_ENV === "production"`, `PIN_PEPPER` (trimmed length `>= 16`) is strictly required at runtime in `hashPin` and `verifyPin`; never validate at module top-level so `next build` and `GET /auth/login` succeed without runtime secrets.
- **Keep `knip:prod` & `secretlint` Clean:** Keep internal constants/helpers (`PIN_SCRYPT_PARAMS`, `DEV_TEST_PIN_PEPPER`, `resolvePinPeppers`) unexported in `src/lib/crypto.ts`; generate `docker-smoke.sh` pepper dynamically at runtime.
- **Vitest Node Boundary:** Keep all unit/integration tests in `environment: "node"` (`vitest.config.ts`) and E2E browser tests under `tests/e2e-browser/` (`ADR 0011`).

## Review Focus

1. **Legacy SHA-256 Session Upgrade Race / Admin Reset Interaction (`Task 2`):** An already-logged-in device with a legacy SHA-256 `pinHash` must have its session invalidated by `validateSession`, while concurrent `verifyMemberPin` migration uses `updateMany({ where: { id, pinHash } })` so an intervening admin PIN reset (`pinHash: null`) is never overwritten. _(Verified in `tests/auth/pinAuth.test.ts`)_
2. **Malformed `scrypt$` Payloads & Memory Cap (`Task 1`):** Non-hex characters of exact length (e.g., 128 `'g'` chars) or tampered `N`/`r`/`p` parameters exceeding 32 MiB (`128 * N * r * p > 32 * 1024 * 1024`) must return `{ valid: false, needsRehash: false }` cleanly without throwing `RangeError` or `ERR_CRYPTO_INVALID_SCRYPT_PARAMS`. _(Verified in `tests/unit/pinCrypto.test.ts`)_
3. **Fail-Closed Production Checks Before Hash Inspection (`Task 1` & `Task 2`):** In `NODE_ENV === "production"` with missing, whitespace-only, or `< 16`-char `PIN_PEPPER`, both `verifyPin` (even on legacy SHA-256 or malformed hashes) and `loginWithPinAction`/`setupInitialPinAction` must fail closed without creating sessions or mutating `pinHash`; a `< 16`-char `PIN_PEPPER_PREVIOUS` must be ignored (`valid: false`). _(Verified in `tests/unit/pinCrypto.test.ts` & `tests/integration/authHardening.test.ts`)_
4. **Playwright E2E Worker vs. `next start` `PIN_PEPPER` Drift (`Task 3`):** `playwright.config.ts` (`webServer.env`) passes `PIN_PEPPER` to `next start` (`NODE_ENV=production`), while `e2eDb.ts` runs in Playwright's test worker (`NODE_ENV !== "production"`). Both MUST resolve the exact same fallback `PIN_PEPPER` so E2E logins succeed. _(Verified via `npm run test:e2e`)_
5. **`next build` Without Runtime Secrets (`Task 3`):** Compiling the production bundle (`./node_modules/.bin/next build` with `PIN_PEPPER` unset) must succeed because `PIN_PEPPER` is resolved lazily only during PIN hashing/verification. _(Verified via `env -u PIN_PEPPER ./node_modules/.bin/next build`)_

---

### Task 1: Pure `scrypt` + `PIN_PEPPER` Cryptography & Legacy Hash Detection

**Files:**

- Modify: `src/lib/crypto.ts:1-9`
- Create: `tests/unit/pinCrypto.test.ts`

**Interfaces:**

- Preserves: `hashToken(token: string): string`, `generateSecureToken(): string`
- Produces in `src/lib/crypto.ts`:
  - `export function isLegacySha256PinHash(pinHash: string | null | undefined): boolean`
  - `export async function hashPin(pin: string): Promise<string>`
  - `export async function verifyPin(pin: string, storedHash: string): Promise<{ valid: boolean; needsRehash: boolean }>`

- [x] **Step 1: Write the failing unit tests in `tests/unit/pinCrypto.test.ts`**

Write pure Node tests exercising `hashPin`, `verifyPin`, and `isLegacySha256PinHash`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashPin, hashToken, isLegacySha256PinHash, verifyPin } from "@/lib/crypto";

const PROD_PEPPER_A = "prod-pepper-alpha-1234567890";
const PROD_PEPPER_B = "prod-pepper-bravo-0987654321";

describe("pinCrypto (scrypt + PIN_PEPPER)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("hashes 4-digit PINs using salted scrypt$v1$16384$8$1 format with unique salts", async () => {
    const h1 = await hashPin("0123");
    const h2 = await hashPin("0123");

    expect(h1).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(h2).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(h1).not.toBe(h2);
  });

  it("rejects non-4-digit PINs in hashPin and returns invalid in verifyPin", async () => {
    await expect(hashPin("123")).rejects.toThrow("PIN moet exact 4 cijfers bevatten");
    await expect(hashPin("abcd")).rejects.toThrow("PIN moet exact 4 cijfers bevatten");

    const validHash = await hashPin("4821");
    expect(await verifyPin("123", validHash)).toEqual({ valid: false, needsRehash: false });
    expect(await verifyPin("abcd", validHash)).toEqual({ valid: false, needsRehash: false });
  });

  it("verifies matching PINs (needsRehash: false) and rejects wrong PINs", async () => {
    const stored = await hashPin("4821");
    expect(await verifyPin("4821", stored)).toEqual({ valid: true, needsRehash: false });
    expect(await verifyPin("0000", stored)).toEqual({ valid: false, needsRehash: false });
  });

  it("verifies legacy 64-hex SHA-256 hashes with needsRehash: true", async () => {
    const legacy = hashToken("0123");
    expect(isLegacySha256PinHash(legacy)).toBe(true);
    expect(isLegacySha256PinHash(null)).toBe(false);
    expect(isLegacySha256PinHash(undefined)).toBe(false);

    expect(await verifyPin("0123", legacy)).toEqual({ valid: true, needsRehash: true });
    expect(await verifyPin("9999", legacy)).toEqual({ valid: false, needsRehash: false });

    const upgraded = await hashPin("0123");
    expect(isLegacySha256PinHash(upgraded)).toBe(false);
  });

  it("flags outdated scrypt cost parameters as needsRehash: true", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("PIN_PEPPER", "");
    // Same format with N=8192 instead of 16384; verify by generating with node:crypto directly
    const crypto = await import("node:crypto");
    const pepper = "be-quiz-dev-test-pepper-not-for-production";
    const salt = crypto.randomBytes(16);
    const hmac = crypto.createHmac("sha256", pepper).update("7391", "utf8").digest();
    const key = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(hmac, salt, 64, { N: 8192, r: 8, p: 1 }, (err, derived) => {
        if (err) reject(err);
        else resolve(derived);
      });
    });
    const oldCostHash = `scrypt$v1$8192$8$1$${salt.toString("hex")}$${key.toString("hex")}`;

    expect(await verifyPin("7391", oldCostHash)).toEqual({ valid: true, needsRehash: true });
  });

  it("rejects malformed scrypt payloads, non-hex strings of exact length, and >32 MiB parameters without throwing", async () => {
    const nonHexSalt = "g".repeat(32);
    const nonHexKey = "z".repeat(128);
    const validHexSalt = "a".repeat(32);
    const validHexKey = "b".repeat(128);

    expect(await verifyPin("1234", `scrypt$v1$16384$8$1$${nonHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", `scrypt$v1$16384$8$1$${validHexSalt}$${nonHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    // 128 * 32768 * 16 * 1 = 64 MiB > 32 MiB cap
    expect(await verifyPin("1234", `scrypt$v1$32768$16$1$${validHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    // Non-power-of-two N
    expect(await verifyPin("1234", `scrypt$v1$10000$8$1$${validHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", "corrupted-value")).toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("fails closed in production when PIN_PEPPER is missing, whitespace, or < 16 chars", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PIN_PEPPER", "");
    await expect(hashPin("1234")).rejects.toThrow("PIN_PEPPER");
    await expect(verifyPin("1234", hashToken("1234"))).rejects.toThrow("PIN_PEPPER");
    await expect(verifyPin("1234", "corrupted")).rejects.toThrow("PIN_PEPPER");

    vi.stubEnv("PIN_PEPPER", "   short-15chars ");
    await expect(hashPin("1234")).rejects.toThrow("PIN_PEPPER");

    vi.stubEnv("PIN_PEPPER", PROD_PEPPER_A);
    const prodHash = await hashPin("1234");
    expect(await verifyPin("1234", prodHash)).toEqual({ valid: true, needsRehash: false });
  });

  it("supports PIN_PEPPER_PREVIOUS rotation and ignores < 16-char previous pepper in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PIN_PEPPER", PROD_PEPPER_A);
    const oldHash = await hashPin("5678");

    // Rotate without PIN_PEPPER_PREVIOUS -> fails
    vi.stubEnv("PIN_PEPPER", PROD_PEPPER_B);
    vi.stubEnv("PIN_PEPPER_PREVIOUS", "");
    expect(await verifyPin("5678", oldHash)).toEqual({ valid: false, needsRehash: false });

    // Short PIN_PEPPER_PREVIOUS in production -> ignored
    vi.stubEnv("PIN_PEPPER_PREVIOUS", "too-short");
    expect(await verifyPin("5678", oldHash)).toEqual({ valid: false, needsRehash: false });

    // Valid PIN_PEPPER_PREVIOUS -> verifies with needsRehash: true
    vi.stubEnv("PIN_PEPPER_PREVIOUS", PROD_PEPPER_A);
    expect(await verifyPin("5678", oldHash)).toEqual({ valid: true, needsRehash: true });
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/pinCrypto.test.ts`
Expected: FAIL (`hashPin`, `verifyPin`, `isLegacySha256PinHash` not exported from `@/lib/crypto`).

- [x] **Step 3: Implement `hashPin`, `verifyPin`, and `isLegacySha256PinHash` in `src/lib/crypto.ts`**

Add internal `PIN_SCRYPT_PARAMS` (`{ N: 16384, r: 8, p: 1, keyLen: 64, saltBytes: 16 }`), `MAX_SCRYPT_MEMORY_BYTES = 32 * 1024 * 1024`, `DEV_TEST_PIN_PEPPER = "be-quiz-dev-test-pepper-not-for-production"`, `resolvePinPeppers()`, `deriveScryptKey()` (wrapping `crypto.scrypt` in `new Promise<Buffer>`), and `parseScryptHash()` (validating 7 fields, strict `/^\d+$/` decimal strings before `Number(...)` parsing, power-of-two `N` in `[1024, 32768]`, `r` in `[1, 32]`, `p` in `[1, 16]`, `128 * N * r * p <= MAX_SCRYPT_MEMORY_BYTES`, even `/^[0-9a-f]{32,}$/i` salt, `/^[0-9a-f]{128}$/i` key). Keep internal helpers unexported so `knip:prod` passes cleanly. Implement and export `isLegacySha256PinHash`, `hashPin`, and `verifyPin`.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/pinCrypto.test.ts`
Expected: PASS (all 8 test cases green).

---

### Task 2: Auth Persistence, Race-Safe Migration & Legacy-Session Invalidation

**Files:**

- Modify: `src/lib/auth.ts:1-115`
- Modify: `tests/auth/pinAuth.test.ts:1-60`
- Modify: `tests/integration/authHardening.test.ts:50-480`

**Interfaces:**

- Consumes from `@/lib/crypto`: `hashPin`, `verifyPin`, `isLegacySha256PinHash`, `hashToken`, `generateSecureToken`
- Updates in `src/lib/auth.ts`:
  - `setMemberPin(memberId: string, pin: string): Promise<void>` (uses `await hashPin(pin)`)
  - `verifyMemberPin(memberId: string, pin: string): Promise<boolean>` (uses `await verifyPin(pin, member.pinHash)` and conditional `prisma.member.updateMany({ where: { id: memberId, pinHash: member.pinHash }, data: { pinHash: upgradedHash } })`)
  - `validateSession(token: string): Promise<{ member: Member } | null>` (deletes session & returns `null` if `isLegacySha256PinHash(session.member.pinHash)`)

- [x] **Step 1: Write failing tests in `tests/auth/pinAuth.test.ts` and `tests/integration/authHardening.test.ts`**

In `tests/auth/pinAuth.test.ts`, add `afterEach(() => { vi.restoreAllMocks(); })` and tests (importing `validateSession` from `../../src/lib/auth` and `afterEach`, `vi` from `vitest`):

1. `setMemberPin` stores a `scrypt$v1$` hash (`expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/)`, `expect(refreshed?.pinHash).not.toBe(hashToken("4821"))`).
2. `verifyMemberPin` transparently upgrades a legacy SHA-256 `pinHash` (`hashToken("1234")`) to `scrypt$v1$...` on valid PIN (`expect(await verifyMemberPin(member.id, "1234")).toBe(true)`, `expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/)`), and keeps the legacy hash untouched on wrong PIN (`"9999"`).
3. Race-safe conditional rehash: seed a member with legacy `hashToken("1234")`, clear `pinHash` to `null` in DB while stubbing `vi.spyOn(prisma.member, "findUnique").mockResolvedValueOnce({ pinHash: hashToken("1234") } as never)`, call `expect(await verifyMemberPin(member.id, "1234")).toBe(true)`, and assert DB `pinHash` remains `null` (not overwritten by stale rehash).
4. `validateSession` deletes and rejects (`null`) a `Session` whose member has a legacy 64-hex SHA-256 digest (`hashToken("1234")`), while returning `{ member }` for `pinHash === null` (onboarding) and `scrypt$v1$...` members.

In `tests/integration/authHardening.test.ts`:

1. Import `hashPin` (`@/lib/crypto`) and `verifyMemberPin` (`@/lib/auth`), update `createTestMember` (`opts.pin ? await hashPin(opts.pin) : null`), and update existing `expect(refreshed?.pinHash).toBe(hashToken(...))` assertions:
   - Line 252 (`"fails with 'PIN is al ingesteld.'..."`): `expect(refreshed?.pinHash).toBe(member.pinHash); expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/); expect(await verifyMemberPin(member.id, "1234")).toBe(true);`
   - Lines 268, 284, 450: `expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/); expect(await verifyMemberPin(member.id, "<pin>")).toBe(true); expect(await verifyMemberPin(member.id, "0000")).toBe(false);`
2. Add integration tests inside `loginWithPinAction`:
   - Seamless migration of a legacy SHA-256 member (`pinHash: hashToken("4821")`): first `loginWithPinAction` returns `{ success: true }`, DB `pinHash` upgrades to `/^scrypt\$v1\$/`, subsequent `loginWithPinAction` succeeds, and wrong PIN `"9999"` fails without mutating `pinHash`.
   - `PIN_PEPPER_PREVIOUS` rotation via `loginWithPinAction`: seed member hashed under `prod-pepper-alpha-1234567890`, stub `NODE_ENV="production"`, `PIN_PEPPER="prod-pepper-bravo-0987654321"`, `PIN_PEPPER_PREVIOUS="prod-pepper-alpha-1234567890"`, verify `loginWithPinAction` returns `{ success: true }` and re-hashes DB row so a follow-up login with `PIN_PEPPER_PREVIOUS=""` also succeeds.
   - Fail-closed in `NODE_ENV="production"` when `PIN_PEPPER=""`: `loginWithPinAction` and `setupInitialPinAction` both return `{ success: false }`, issue no session cookie, and leave `Member.pinHash` unchanged.

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/auth/pinAuth.test.ts tests/integration/authHardening.test.ts`
Expected: FAIL (legacy SHA-256 `setMemberPin`, missing `validateSession` legacy invalidation, and `hashToken` assertions).

- [x] **Step 3: Update `src/lib/auth.ts`**

- Import `hashPin`, `verifyPin`, `isLegacySha256PinHash` alongside `hashToken`, `generateSecureToken` from `@/lib/crypto`.
- Update `setMemberPin` to `const pinHash = await hashPin(pin);`.
- Update `verifyMemberPin` to call `await verifyPin(pin, member.pinHash)`; when `valid && needsRehash`, call `await hashPin(pin)` and persist via `await prisma.member.updateMany({ where: { id: memberId, pinHash: member.pinHash }, data: { pinHash: upgradedHash } })`.
- Update `validateSession` to check `if (isLegacySha256PinHash(session.member.pinHash))`, delete the session row (`catch(() => {})`), and return `null`.

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/auth/pinAuth.test.ts tests/integration/authHardening.test.ts`
Expected: PASS (all unit and PostgreSQL integration tests pass).

---

### Task 3: Production Container, Docker Smoke & Playwright E2E Wiring

**Files:**

- Modify: `docker-compose.prod.yml:44-63`
- Modify: `scripts/docker-smoke.sh:29-38`
- Modify: `playwright.config.ts:1-34`
- Modify: `tests/e2e-browser/helpers/e2eDb.ts:1-100`

**Interfaces:**

- Consumes: `hashPin` from `@/lib/crypto` inside `tests/e2e-browser/helpers/e2eDb.ts`
- Env contract:
  - `docker-compose.prod.yml` `services.app.environment`: `PIN_PEPPER: ${PIN_PEPPER:-}` and `PIN_PEPPER_PREVIOUS: ${PIN_PEPPER_PREVIOUS:-}`
  - `playwright.config.ts` & `e2eDb.ts` share `const e2ePinPepper = process.env.PIN_PEPPER || "e2e-test-pin-pepper-not-for-production"` (assigned to `process.env.PIN_PEPPER` before `e2eDb` calls `hashPin` and passed to `webServer.env.PIN_PEPPER`)

- [x] **Step 1: Update `docker-compose.prod.yml` and `scripts/docker-smoke.sh`**

- In `docker-compose.prod.yml` under `services.app.environment`, add `PIN_PEPPER: ${PIN_PEPPER:-}` and `PIN_PEPPER_PREVIOUS: ${PIN_PEPPER_PREVIOUS:-}`.
- In `scripts/docker-smoke.sh`, generate an ephemeral smoke pepper (`SMOKE_PIN_PEPPER="$(node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))")"`) and add `environment: { PIN_PEPPER: "${SMOKE_PIN_PEPPER}" }` to `services.app` in `$OVERRIDE_FILE`.

- [x] **Step 2: Update `playwright.config.ts` and `tests/e2e-browser/helpers/e2eDb.ts`**

- In `playwright.config.ts`, define `const e2ePinPepper = process.env.PIN_PEPPER || "e2e-test-pin-pepper-not-for-production";` and pass `PIN_PEPPER: e2ePinPepper` in `webServer.env`.
- In `tests/e2e-browser/helpers/e2eDb.ts`, import `hashPin` from `@/lib/crypto`, set `process.env.PIN_PEPPER = process.env.PIN_PEPPER || "e2e-test-pin-pepper-not-for-production";` before calling `hashPin(...)`, and replace `hashToken("1234")`, `hashToken("5678")`, `hashToken("9012")`, `hashToken("4321")` with `await hashPin(...)`.

- [x] **Step 3: Verify secretless `next build`, Playwright E2E, and Docker Compose smoke**

- Run: `env -u PIN_PEPPER ./node_modules/.bin/next build`
  Expected: Build completes with exit code `0` (proving `PIN_PEPPER` is not required at build time).
- Run: `npm run test:e2e`
  Expected: All Playwright E2E + Axe tests pass against `next start` (`NODE_ENV=production`) with `PIN_PEPPER` active.
- Run (if Docker daemon is running locally): `./scripts/docker-smoke.sh`
  Expected: `Docker Compose production smoke test passed.`

---

### Task 4: Architecture Decision Record (`ADR 0018`), Roadmap (`#C.1` & `#C.8`), Docs Sync & Full Verification

**Files:**

- Create: `docs/adr/0018-salted-scrypt-pin-storage-and-pepper.md`
- Modify: `.env.example`
- Modify: `DEPLOYMENT.md`
- Modify: `docs/deployment/overview.md`
- Modify: `docs/infrastructure/backing-services.md`
- Modify: `docs/architecture/roles-and-permissions.md`
- Modify: `docs/architecture/overview.md`
- Modify: `docs/roadmap.md`

- [x] **Step 1: Author `docs/adr/0018-salted-scrypt-pin-storage-and-pepper.md`**

Follow `docs/adr/template.md` (Date: `2026-12-21`, Status: `Accepted`, Deciders: `Marc, Core Engineering Team`). Document context (4-digit PIN offline DB-dump risk), decision drivers, considered options (optional pepper vs. mandatory fail-closed production pepper vs. `argon2` + schema migration), outcome (Option 2 selected), invariants (`scrypt$v1$` format, fail-closed `PIN_PEPPER >= 16` chars in production, lazy validation for `next build`, `PIN_PEPPER_PREVIOUS` rotation, legacy SHA-256 session invalidation + conditional `updateMany` migration), and cross-references to `ADR 0013` and `ADR 0017`.

- [x] **Step 2: Update `.env.example`, deployment, infrastructure, and architecture docs**

- `.env.example`: document `PIN_PEPPER` (required in production, `>= 16` chars, e.g. `openssl rand -hex 32`) and optional `PIN_PEPPER_PREVIOUS`.
- `DEPLOYMENT.md`: add `PIN_PEPPER` to Step 2 Dokploy Environment Variables (`openssl rand -hex 32`), add `PIN_PEPPER` to standalone `docker run` example in Option B, and document `PIN_PEPPER_PREVIOUS` rotation + admin reset recovery if `PIN_PEPPER` is lost.
- `docs/deployment/overview.md`: sync `docker-compose.prod.yml` environment snippet with `PIN_PEPPER` / `PIN_PEPPER_PREVIOUS` and note mandatory production `PIN_PEPPER`.
- `docs/infrastructure/backing-services.md`: document `PIN_PEPPER` runtime secret protection for database dumps/backups.
- `docs/architecture/roles-and-permissions.md` & `docs/architecture/overview.md`: update PIN hashing & session validation descriptions (`scrypt$v1$` + `PIN_PEPPER`, one-time legacy SHA-256 session invalidation, `ADR 0018`).

- [x] **Step 3: Update `docs/roadmap.md` with `#C.1` links and add follow-up `#C.8`**

- Link `docs/superpowers/specs/2026-12-21-secure-pin-storage-upgrade-design.md` and `docs/superpowers/plans/2026-12-21-secure-pin-storage-upgrade.md` under `#C.1`.
- Add **`#C.8`** (`Retire Legacy Unsalted SHA-256 PIN Migration Fallback`) to Section `C. Member Management & Security` and the **Value Ranking Summary** table (Tier 4/5 — Security Cleanup: once all active `Member` rows in production have migrated away from 64-hex SHA-256 to `scrypt$v1$...`, remove legacy SHA-256 fallback verification in `verifyPin`, `isLegacySha256PinHash` session invalidation in `validateSession`, and associated migration tests).

- [x] **Step 4: Run complete quality & security gate suite**

Run: `npm run check:all`
Expected: `typecheck`, `test:coverage` (including `tests/actions/guestReadOnlyActions.test.ts`, `tests/actions/adminGuestActions.test.ts`, `tests/ui/adminLayout.test.ts`, and all new PIN suites), `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` all exit `0`.
