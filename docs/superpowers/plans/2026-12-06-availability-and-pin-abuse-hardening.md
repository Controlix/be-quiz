# Availability, PIN Brute-Force & Anti-Abuse Hardening (`#C.6`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Git Commit Rule:** NEVER run `git commit` without explicit human partner consent.

**Goal:** Harden authentication, public endpoints, and post-auth resource creation against 4-digit PIN brute-forcing, account hijacks, and availability/storage/API flooding while preserving frictionless 4-digit PIN UX and login-page screenshot bug reporting.

**Architecture:** Combines Edge reverse-proxy throttling (Dokploy Traefik `rateLimit` documented in `DEPLOYMENT.md`), off-the-shelf `rate-limiter-flexible` (`RateLimiterPrisma` with `inMemoryBlockOnConsumed` + `globalThis` hot-block support for `checkLockout`) anchored in a `globalThis` registry over PostgreSQL (`RateLimiterFlexible` table), invite-bound PIN setup (`/auth/join` → `/auth/set-pin`), and transactional domain sanity caps (`quizService.ts`, `rsvpService.ts`).

**Tech Stack:** Next.js 16 (App Router, Server Actions, Route Handlers), React 19, TypeScript 6 (`strict`, `noUnusedLocals`), PostgreSQL 17 + Prisma 6 (`RateLimiterFlexible` model), `rate-limiter-flexible` (`^11.7.1`), Vitest (`environment: "node"`).

**Spec & ADR:**

- Spec: `docs/superpowers/specs/2026-12-06-availability-and-pin-abuse-hardening-design.md`
- ADR: `docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md` (`Proposed` → mark `Accepted` in Task 6)

## Global Constraints

- **Node-Only Vitest (`ADR 0003` / `ADR 0011`):** Vitest MUST stay `environment: "node"` without `jsdom`; verify React component markup with `renderToStaticMarkup`.
- **Zero Allowlist (`ADR 0004`):** `audit-ci.json` `allowlist: []` MUST remain empty after installing `rate-limiter-flexible`.
- **Zero Test-Only Exports in `src/` (`knip:prod`):** Never export `*ForTest` functions from `src/**`; test cleanup lives in `tests/helpers/rateLimitTestHelpers.ts`.
- **Next.js 16 `AppPageConfig` Export Rules:** Never export non-Next helpers from `src/app/**/page.tsx`; place `getLoginMembers()` in `src/services/memberService.ts`.
- **Versioned SQL Migrations (`ADR 0009`):** All `prisma/schema.prisma` changes MUST use `npm run db:migrate -- --name ...` (never `prisma db push`).
- **Chunk-Safe `globalThis` Registry:** `RateLimiterPrisma` instances, PIN hot-block entries, and pruning timestamps MUST be anchored to `globalThis`; background timers MUST be disabled (`clearExpiredByTimeout: false`).
- **Original Spec Thresholds:** `pin_member` (5th fail / 15m → 15m block, `points: 4`), `pin_ip` (15th fail / 15m → 15m block, `points: 14`; 30th for `"unidentified-ip"`, `points: 29`), `feedback_ip` (`3` / 1h; `10` for `"unidentified-ip"`, max `2 MB` screenshot), `feedback_member` (`15` / 1h, max `5 MB` screenshot), `quiz_member` (`10` / 1h + max `50` open future quizzes), `guest_member` (`15` / 1h + max `10` guests/team), unified `flyer_member` (`15` / 1h shared across `/api/quizzes/upload-flyer` and `/api/quizzes/extract`).
- **Anti-Goals:** Never permanently lock accounts on wrong PINs, never block screenshots on anonymous feedback, and never leak `ADMIN` role on `/auth/login`.
- **Strict Plan Discipline:** Mark each checkbox (`- [x]`) in this file immediately after completing it, and run `npm run check:all` before declaring completion.

## Review Focus

1. **Legacy Seed Invite Still Claimable Once in Production:** `prisma/seed.ts` previously seeded `"admin-marc-login"` with `usedAt: null`; migration SQL MUST delete that `tokenHash` row and non-dev seeds MUST generate a random token (verified in Task 1).
2. **Headerless Requests in Vitest / Missing Proxy Headers:** `headers()` outside Next.js request scope throws unless wrapped in `try/catch`, empty `x-forwarded-for` first hops (`", 10.0.0.1"`) must be skipped cleanly, and headerless callers must map to `"unidentified-ip"` with higher shared thresholds (`30` PIN / `10` feedback) (verified in Tasks 2, 3, 4).
3. **Spoofed Image `Content-Type` Headers:** Existing flyer routes skip magic-byte verification when `file.type` is `"image/jpeg"`; `detectImageMimeType` MUST ignore `file.type` and inspect magic bytes strictly (verified in Tasks 2, 4, 5).
4. **`Session` with `pinHash === null` Navigating Away from `/auth/set-pin`:** All authenticated app entry points (`/quizzes`, `/quizzes/[id]`, `/quizzes/new`, `/quizzes/[id]/edit`, `/admin/layout.tsx`) MUST redirect `pinHash === null` to `/auth/set-pin`, and `adminResetMemberPinAction` MUST revoke active `Session` rows (verified in Task 3).
5. **Shared `?schema=test` DB Pollution, Window Rollover, RAM Hot-Block & Timer Leaks:** `RateLimiterFlexible` rows and `Quiz` rows from repeated/parallel test runs must not poison other suites (`tests/setup/globalSetup.ts` + configurable `maxOpenQuizzes` option on `createQuiz`), `rateLimit` tests must prove window rollover, RAM short-circuiting, and 1h prune throttling, and `clearExpiredByTimeout: false` must prevent open handles (verified in Tasks 1, 2, 3, 4, 5).

---

### Task 1: `rate-limiter-flexible`, Prisma Migration, Seed Token Hardening & Vitest `globalSetup`

**Files:**

- Modify: `package.json`, `package-lock.json`
- Modify: `prisma/schema.prisma:190-198`
- Create: `prisma/migrations/<timestamp>_add_rate_limiter_and_revoke_seed_invite/migration.sql`
- Modify: `prisma/seed.ts:44-67`
- Create: `tests/setup/globalSetup.ts`
- Modify: `vitest.config.ts:5-13`
- Test: `tests/integration/seedSafety.test.ts`

**Interfaces:**

- Produces:
  - Prisma model `RateLimiterFlexible` (`key String @id`, `points Int`, `expire DateTime?`, `@@index([expire])`).
  - `resolveSeedAdminToken(nodeEnv?: string, explicitToken?: string): { token: string; isDefaultDevToken: boolean }` in `prisma/seed.ts`.

- [ ] **Step 1: Install `rate-limiter-flexible` and verify zero CVE advisories**

Run: `npm install rate-limiter-flexible@^11.7.1 && npm run audit:check`
Expected: Installs `rate-limiter-flexible` cleanly and `audit-ci` exits `0` with `allowlist: []`.

- [ ] **Step 2: Write the failing test for `resolveSeedAdminToken` and `RateLimiterFlexible` table availability**

Create `tests/integration/seedSafety.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { resolveSeedAdminToken } from "../../prisma/seed";

describe("Seed & Legacy Invite Safety", () => {
  it("uses admin-marc-login only in development and generates a random token in production", () => {
    const dev = resolveSeedAdminToken("development");
    expect(dev.token).toBe("admin-marc-login");
    expect(dev.isDefaultDevToken).toBe(true);

    const prodA = resolveSeedAdminToken("production");
    const prodB = resolveSeedAdminToken("production");
    expect(prodA.isDefaultDevToken).toBe(false);
    expect(prodA.token).not.toBe("admin-marc-login");
    expect(prodA.token.length).toBeGreaterThanOrEqual(32);
    expect(prodA.token).not.toBe(prodB.token);

    const explicit = resolveSeedAdminToken("production", "custom-one-time-token");
    expect(explicit.token).toBe("custom-one-time-token");
    expect(explicit.isDefaultDevToken).toBe(false);
  });

  it("exposes the RateLimiterFlexible Prisma table and does not retain legacy admin-marc-login seed invites", async () => {
    const legacyHash = createHash("sha256").update("admin-marc-login").digest("hex");
    const legacyInvite = await prisma.invite.findUnique({ where: { tokenHash: legacyHash } });
    expect(legacyInvite).toBeNull();

    const key = `seed-safety-check-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: { key, points: 1, expire: new Date(Date.now() + 60_000) },
    });
    const row = await prisma.rateLimiterFlexible.findUnique({ where: { key } });
    expect(row?.points).toBe(1);
    await prisma.rateLimiterFlexible.delete({ where: { key } });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/integration/seedSafety.test.ts`
Expected: FAIL (`resolveSeedAdminToken` not exported / `rateLimiterFlexible` missing on `prisma`).

- [ ] **Step 4: Add `RateLimiterFlexible` model to `prisma/schema.prisma`, create migration, and configure `tests/setup/globalSetup.ts`**

Add to `prisma/schema.prisma`:

```prisma
model RateLimiterFlexible {
  key    String    @id
  points Int
  expire DateTime?

  @@index([expire])
}
```

Run: `npm run db:migrate -- --name add_rate_limiter_and_revoke_seed_invite --create-only`
Append to the generated `migration.sql`:

```sql
-- Revoke any legacy unused seed invite for "admin-marc-login" in existing databases
DELETE FROM "Invite"
WHERE "tokenHash" = encode(sha256('admin-marc-login'::bytea), 'hex');
```

Run:

- `npx prisma migrate deploy && npx prisma generate`
- `DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npx prisma migrate deploy`

Create `tests/setup/globalSetup.ts` (connecting explicitly to `?schema=test`—overriding `.env` if needed—to clean up stale `RateLimiterFlexible` rows and legacy leftover `Quiz` rows at suite start so repeated local `npm test` runs never hit the 50-quiz cap) and register `globalSetup: ["./tests/setup/globalSetup.ts"]` in `vitest.config.ts`.

- [ ] **Step 5: Update `prisma/seed.ts` to export `resolveSeedAdminToken` and guard CLI `main()` execution**

In `prisma/seed.ts`:

- Export `resolveSeedAdminToken(nodeEnv = process.env.NODE_ENV, explicitToken = process.env.SEED_ADMIN_INVITE_TOKEN)` returning `{ token: "admin-marc-login", isDefaultDevToken: true }` only when `nodeEnv === "development"` and no `explicitToken` is supplied; otherwise returning `explicitToken || crypto.randomBytes(24).toString("hex")`.
- Use `resolveSeedAdminToken()` inside `main()`, logging `/auth/join?token=<token>` once when `!isDefaultDevToken`.
- Guard `main()` execution with `if (import.meta.url === pathToFileURL(path.resolve(process.argv[1] || "")).href)` so importing `prisma/seed.ts` in Vitest never executes `main()`.

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run tests/integration/seedSafety.test.ts`
Expected: PASS

---

### Task 2: Shared Helpers — `clientIp.ts`, `imageValidation.ts` & `rateLimit.ts`

**Files:**

- Create: `src/lib/clientIp.ts`
- Create: `src/lib/imageValidation.ts`
- Create: `src/lib/rateLimit.ts`
- Create: `tests/helpers/rateLimitTestHelpers.ts`
- Test: `tests/unit/clientIp.test.ts`
- Test: `tests/unit/imageValidation.test.ts`
- Test: `tests/unit/rateLimit.test.ts`

**Interfaces:**

- Produces:
  - `UNIDENTIFIED_IP = "unidentified-ip"` and `getClientIp(reqHeaders?: Headers): Promise<string>` in `src/lib/clientIp.ts`.
  - `AllowedImageMimeType = "image/jpeg" | "image/png" | "image/webp"` and `detectImageMimeType(buffer: Buffer): AllowedImageMimeType | null` in `src/lib/imageValidation.ts`.
  - `RateLimitPolicyName = "pin_member" | "pin_ip" | "pin_ip_unidentified" | "feedback_ip" | "feedback_ip_unidentified" | "feedback_member" | "quiz_member" | "guest_member" | "flyer_member"`
  - `RateLimitResult = { allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number }`
  - `consumeRateLimit(policy: RateLimitPolicyName, key: string): Promise<RateLimitResult>`
  - `checkLockout(policy: RateLimitPolicyName, key: string): Promise<RateLimitResult>`
  - `recordFailure(policy: RateLimitPolicyName, key: string): Promise<RateLimitResult>`
  - `resetRateLimit(policy: RateLimitPolicyName, key: string): Promise<void>` in `src/lib/rateLimit.ts`.
  - `resetRateLimitersForTest(): Promise<void>` and `getRateLimiterRegistryForTest()` in `tests/helpers/rateLimitTestHelpers.ts` (never exported from `src/`).

- [ ] **Step 1: Write failing tests in `tests/unit/clientIp.test.ts`, `tests/unit/imageValidation.test.ts`, and `tests/unit/rateLimit.test.ts`**

`tests/unit/clientIp.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { getClientIp, UNIDENTIFIED_IP } from "@/lib/clientIp";

describe("getClientIp", () => {
  it("extracts first non-empty x-forwarded-for hop and normalizes ::ffff: prefix", async () => {
    expect(
      await getClientIp(new Headers({ "x-forwarded-for": " ::ffff:203.0.113.9 , 10.0.0.1 " }))
    ).toBe("203.0.113.9");
    expect(await getClientIp(new Headers({ "x-forwarded-for": " , 10.0.0.1 " }))).toBe("10.0.0.1");
  });

  it("falls back to x-real-ip, cf-connecting-ip, then UNIDENTIFIED_IP outside request scope", async () => {
    expect(await getClientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(await getClientIp(new Headers({ "cf-connecting-ip": "192.0.2.55" }))).toBe("192.0.2.55");
    expect(await getClientIp(new Headers())).toBe(UNIDENTIFIED_IP);
    expect(await getClientIp()).toBe(UNIDENTIFIED_IP);
  });
});
```

`tests/unit/imageValidation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { detectImageMimeType } from "@/lib/imageValidation";

describe("detectImageMimeType", () => {
  it("detects JPEG, PNG, and WEBP from magic bytes and rejects non-image payloads", () => {
    expect(detectImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectImageMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe(
      "image/png"
    );
    expect(detectImageMimeType(Buffer.from("RIFF1234WEBPdata", "ascii"))).toBe("image/webp");
    expect(detectImageMimeType(Buffer.from("<script>alert(1)</script>", "utf8"))).toBeNull();
    expect(detectImageMimeType(Buffer.from([0x00, 0x01]))).toBeNull();
  });
});
```

`tests/unit/rateLimit.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { consumeRateLimit, checkLockout, recordFailure, resetRateLimit } from "@/lib/rateLimit";
import {
  resetRateLimitersForTest,
  getRateLimiterRegistryForTest,
} from "../helpers/rateLimitTestHelpers";
import { prisma } from "@/lib/db";

describe("rateLimit (RateLimiterPrisma + globalThis)", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shares the globalThis limiter registry and short-circuits in RAM once blocked", async () => {
    const key = `fb-user-${Date.now()}`;
    for (let i = 0; i < 3; i++) {
      expect((await consumeRateLimit("feedback_ip", key)).allowed).toBe(true);
    }
    expect(getRateLimiterRegistryForTest().size).toBeGreaterThan(0);

    // 4th call triggers DB + inMemoryBlockOnConsumed; 5th call rejects in RAM without querying Postgres
    expect((await consumeRateLimit("feedback_ip", key)).allowed).toBe(false);
    const findSpy = vi.spyOn(prisma.rateLimiterFlexible, "findUnique");
    const upsertSpy = vi.spyOn(prisma.rateLimiterFlexible, "upsert");
    const ramBlocked = await consumeRateLimit("feedback_ip", key);
    expect(ramBlocked.allowed).toBe(false);
    expect(findSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it("allows 4 PIN failures, triggers 15m DB+RAM cooldown on 5th failure, short-circuits checkLockout in RAM, and resets on valid login", async () => {
    const memberKey = `pin-m-${Date.now()}`;
    expect((await checkLockout("pin_member", memberKey)).allowed).toBe(true);

    for (let i = 0; i < 4; i++) {
      expect((await recordFailure("pin_member", memberKey)).allowed).toBe(true);
      expect((await checkLockout("pin_member", memberKey)).allowed).toBe(true);
    }

    // 5th failure triggers 900s cooldown in DB + globalThis hot-block map
    const fifth = await recordFailure("pin_member", memberKey);
    expect(fifth.allowed).toBe(false);
    if (!fifth.allowed) {
      expect(fifth.retryAfterSeconds).toBeGreaterThanOrEqual(890);
    }

    const findSpy = vi.spyOn(prisma.rateLimiterFlexible, "findUnique");
    const lockout = await checkLockout("pin_member", memberKey);
    expect(lockout.allowed).toBe(false);
    expect(findSpy).not.toHaveBeenCalled();

    await resetRateLimit("pin_member", memberKey);
    expect((await checkLockout("pin_member", memberKey)).allowed).toBe(true);
  });

  it("rolls over expired windows and throttles opportunistic pruning to once per hour", async () => {
    const key = `rollover-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: { key: `feedback_ip:${key}`, points: 3, expire: new Date(Date.now() - 1000) },
    });
    const afterExpiry = await consumeRateLimit("feedback_ip", key);
    expect(afterExpiry.allowed).toBe(true);

    const expiredKey = `expired-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: { key: expiredKey, points: 1, expire: new Date(Date.now() - 2 * 3600_000) },
    });
    const deleteSpy = vi.spyOn(prisma.rateLimiterFlexible, "deleteMany");
    await consumeRateLimit("feedback_ip", `prune-a-${Date.now()}`);
    await new Promise((r) => setTimeout(r, 20));
    expect(await prisma.rateLimiterFlexible.findUnique({ where: { key: expiredKey } })).toBeNull();
    expect(deleteSpy).toHaveBeenCalledTimes(1);

    // Second call within 1 hour must skip pruning
    await consumeRateLimit("feedback_ip", `prune-b-${Date.now()}`);
    await new Promise((r) => setTimeout(r, 20));
    expect(deleteSpy).toHaveBeenCalledTimes(1);
  });

  it("handles concurrent boundary requests atomically", async () => {
    const key = `concurrent-${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 6 }, () => consumeRateLimit("feedback_ip", key))
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    expect(results.filter((r) => !r.allowed)).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/clientIp.test.ts tests/unit/imageValidation.test.ts tests/unit/rateLimit.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/lib/clientIp.ts` and `src/lib/imageValidation.ts`**

- `src/lib/clientIp.ts`: inspect `reqHeaders ?? await headers()` inside `try { ... } catch {}`; parse `x-forwarded-for` splitting by `,`, trimming, and taking the first non-empty entry; fall back to `x-real-ip` then `cf-connecting-ip`; strip `^::ffff:` prefix; fall back to `UNIDENTIFIED_IP = "unidentified-ip"`.
- `src/lib/imageValidation.ts`: strict JPEG (`0xff 0xd8 0xff`), PNG (`0x89 0x50 0x4e 0x47`), WEBP (`RIFF` at 0..4 and `WEBP` at 8..12) magic-byte check.

- [ ] **Step 4: Implement `src/lib/rateLimit.ts` and `tests/helpers/rateLimitTestHelpers.ts`**

In `src/lib/rateLimit.ts`:

- Policy config (`keyPrefix` matching policy name, `storeClient: prisma`, `clearExpiredByTimeout: false`):
  - `pin_member`: `{ points: 4, duration: 900, blockDuration: 900, inMemoryBlockOnConsumed: 5, inMemoryBlockDuration: 900 }`
  - `pin_ip`: `{ points: 14, duration: 900, blockDuration: 900, inMemoryBlockOnConsumed: 15, inMemoryBlockDuration: 900 }`
  - `pin_ip_unidentified`: `{ points: 29, duration: 900, blockDuration: 900, inMemoryBlockOnConsumed: 30, inMemoryBlockDuration: 900 }`
  - `feedback_ip`: `{ points: 3, duration: 3600, blockDuration: 3600, inMemoryBlockOnConsumed: 4, inMemoryBlockDuration: 3600 }`
  - `feedback_ip_unidentified`: `{ points: 10, duration: 3600, blockDuration: 3600, inMemoryBlockOnConsumed: 11, inMemoryBlockDuration: 3600 }`
  - `feedback_member`: `{ points: 15, duration: 3600, blockDuration: 3600, inMemoryBlockOnConsumed: 16, inMemoryBlockDuration: 3600 }`
  - `quiz_member`: `{ points: 10, duration: 3600, blockDuration: 3600, inMemoryBlockOnConsumed: 11, inMemoryBlockDuration: 3600 }`
  - `guest_member`: `{ points: 15, duration: 3600, blockDuration: 3600, inMemoryBlockOnConsumed: 16, inMemoryBlockDuration: 3600 }`
  - `flyer_member`: `{ points: 15, duration: 3600, blockDuration: 3600, inMemoryBlockOnConsumed: 16, inMemoryBlockDuration: 3600 }`
- `checkLockout(policy, key)`: check `globalThis.__beQuizPinBlocks__` first, then `limiter.get(key)` with `res !== null && res.consumedPoints > POLICIES[policy].points && res.msBeforeNext > 0`.
- Anchor `globalThis.__beQuizRateLimiters__`, `globalThis.__beQuizPinBlocks__` (bounded at 5,000 entries, storing `policy:key -> blockedUntilMs` for `checkLockout` RAM short-circuiting), and `globalThis.__beQuizRateLimitPrunedAt__`.
- Schedule opportunistic `prisma.rateLimiterFlexible.deleteMany({ where: { expire: { lt: new Date(Date.now() - 3600_000) } } })` once per hour via dynamic `import("next/server")` `after()` with safe unblocked promise fallback in Vitest.
- In `tests/helpers/rateLimitTestHelpers.ts`: export `resetRateLimitersForTest()` (deletes DB rows + clears `__beQuizRateLimiters__`, `__beQuizPinBlocks__`, and `__beQuizRateLimitPrunedAt__`) and `getRateLimiterRegistryForTest()`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/unit/clientIp.test.ts tests/unit/imageValidation.test.ts tests/unit/rateLimit.test.ts`
Expected: PASS

---

### Task 3: PIN Brute-Force Protection, Invite-Bound PIN Setup (`/auth/set-pin`), Session Revocation & `/auth/login` Hardening

**Files:**

- Modify: `src/lib/auth.ts:30-35`
- Modify: `src/services/memberService.ts:1-15`
- Modify: `src/actions/authActions.ts:1-94`
- Modify: `src/app/auth/login/page.tsx:1-40`
- Modify: `src/app/auth/join/route.ts:1-54`
- Create: `src/app/auth/set-pin/page.tsx`
- Create: `src/components/SetPinClient.tsx`
- Modify: `src/components/LoginPinClient.tsx:1-240`
- Modify: `src/components/ConfirmDialog.tsx:1-62`
- Modify: `src/components/MemberRosterClient.tsx:1-353`
- Modify: `src/app/quizzes/page.tsx:9-15`
- Modify: `src/app/quizzes/[id]/page.tsx:22-26`
- Modify: `src/app/quizzes/new/page.tsx:9-15`
- Modify: `src/app/quizzes/[id]/edit/page.tsx:20-25`
- Modify: `src/app/admin/layout.tsx:1-12`
- Modify: `tests/auth/pinAuth.test.ts`
- Modify: `tests/ui/memberRoster.test.ts`
- Modify: `tests/ui/adminLayout.test.ts`
- Create: `tests/integration/authHardening.test.ts`

**Interfaces:**

- Consumes: `getClientIp`, `UNIDENTIFIED_IP` (`src/lib/clientIp.ts`); `checkLockout`, `recordFailure`, `resetRateLimit` (`src/lib/rateLimit.ts`).
- Produces:
  - `getLoginMembers(): Promise<Array<{ id: string; name: string; hasPin: boolean }>>` in `src/services/memberService.ts`.
  - `setupInitialPinAction(pin: string): Promise<{ success: boolean; error?: string }>` in `src/actions/authActions.ts`.
  - `adminResetMemberPinAction(memberId: string): Promise<{ success: boolean; resetUrl?: string; error?: string }>` in `src/actions/authActions.ts` (re-exported in `src/actions/adminActions.ts`).
  - `resetMemberPin(memberId: string, db?: Pick<typeof prisma, "member">): Promise<void>` and `resetMemberPinAndIssueResetInvite(memberId: string, tokenHash: string): Promise<void>` in `src/lib/auth.ts`.

- [ ] **Step 1: Write failing tests in `tests/integration/authHardening.test.ts` and update `tests/ui/memberRoster.test.ts`**

`tests/integration/authHardening.test.ts` mocks `next/headers` (`cookies` returning `{ set: vi.fn(), get: vi.fn() }` and `headers` returning configurable `Headers`) and `next/navigation` (`redirect` throwing a sentinel error to assert target URLs), and tests:

1. `loginWithPinAction`: 5th invalid attempt on `memberA` triggers 15m cooldown; valid PIN before block resets `pin_member` without resetting `pin_ip`; 15th invalid attempt from `198.51.100.7` across different members triggers IP block; `"unidentified-ip"` blocks at 30th failure; cooldown error never leaks `ADMIN` or existence.
2. `setupInitialPinAction`: fails with `"Niet ingelogd."` when unauthenticated; fails with `"PIN is al ingesteld."` when authenticated member already has `pinHash !== null`; succeeds when authenticated member has `pinHash === null` and sets PIN.
3. `/auth/join/route.ts`: rejects `"admin-marc-login"` when `NODE_ENV !== "development"` (both `"test"` and `"production"`); redirects `pinHash === null` invite redemption to `/auth/set-pin`; redirects `pinHash !== null` to `/quizzes`.
4. `adminResetMemberPinAction`: requires `ADMIN`; deletes all existing `Session` rows for `memberId`, clears `pinHash` to `null`, returns `{ success: true, resetUrl }` containing `/auth/join?token=...` that redeems once and redirects to `/auth/set-pin`.
5. `getLoginMembers()` returns `{ id, name, hasPin }` without `"role"`.
6. `renderToStaticMarkup` verifies: `LoginPinClient` shows `"Wacht op uitnodigingslink"` without PIN input when `hasPin: false` is pre-selected or listed; `SetPinClient` renders PIN + confirmation inputs; all 5 app entry points (`/quizzes`, `/quizzes/[id]`, `/quizzes/new`, `/quizzes/[id]/edit`, `/admin/layout.tsx`) redirect `pinHash === null` sessions to `/auth/set-pin` (with `/admin/layout.tsx` and `/quizzes/[id]/edit` checking `!pinHash` before `role !== "ADMIN"`).
7. `tests/ui/memberRoster.test.ts` & `tests/ui/adminLayout.test.ts`: verify `ConfirmDialog` `disabled` attribute and `MemberRosterClient` updated reset copy + inline `resetUrl` banner via optional `initialPinResetMember` / `initialResetUrl` props (defaulting to `null`), and update `tests/ui/adminLayout.test.ts` `USER` / `ADMIN` session mock fixtures to include `pinHash: "hashed-pin"` (plus assert `pinHash: null` redirects to `/auth/set-pin`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/authHardening.test.ts tests/ui/memberRoster.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement backend auth hardening (`src/lib/auth.ts`, `src/services/memberService.ts`, `src/actions/authActions.ts`, `src/app/auth/join/route.ts`)**

- `src/lib/auth.ts`: update `resetMemberPin(memberId: string, db: Pick<typeof prisma, "member"> = prisma)` and implement `resetMemberPinAndIssueResetInvite(memberId: string, tokenHash: string)` inside `prisma.$transaction` (calling `resetMemberPin(memberId, tx)`, `tx.session.deleteMany({ where: { memberId } })`, and `tx.invite.upsert(...)`).
- `src/services/memberService.ts`: add `getLoginMembers()` selecting `{ id: true, name: true, pinHash: true }` (no `role`!).
- `src/actions/authActions.ts`:
  - `loginWithPinAction(memberId, pin)`: resolve `clientIp = await getClientIp()`, choose `ipPolicy = clientIp === UNIDENTIFIED_IP ? "pin_ip_unidentified" : "pin_ip"`, `checkLockout` on both, verify PIN, `recordFailure` on mismatch, `resetRateLimit("pin_member", memberId)` + `createSession` + cookie on match.
  - `setupInitialPinAction(pin: string)`: call `getSessionMember()`, reject if null or `pinHash !== null`, call `setMemberPin(sessionMember.id, pin)`.
  - `adminResetMemberPinAction(memberId)`: check `ADMIN`, generate token + hash, call `resetMemberPinAndIssueResetInvite(memberId, tokenHash)`, return `{ success: true, resetUrl: `${appUrl}/auth/join?token=${rawToken}` }`.
- `src/app/auth/join/route.ts`: `const isDevMasterToken = process.env.NODE_ENV === "development" && token === "admin-marc-login";`; redirect to `/auth/set-pin` when `!invite.member.pinHash`.

- [ ] **Step 4: Implement UI & page guards (`/auth/login`, `/auth/set-pin`, `LoginPinClient`, `SetPinClient`, `ConfirmDialog`, `MemberRosterClient`, `/quizzes*`, `/admin/layout.tsx`)**

- `src/app/auth/login/page.tsx`: call `getLoginMembers()` from `@/services/memberService` (zero extra exports on `page.tsx`), pass to `<LoginPinClient />`.
- `src/app/auth/set-pin/page.tsx` + `src/components/SetPinClient.tsx`: enforce `getSessionMember()` (no session → `/auth/login`, `pinHash !== null` → `/quizzes`), submit `setupInitialPinAction(pin)` → `router.push("/quizzes")`.
- `src/components/LoginPinClient.tsx`: remove `role` from `LoginMember`, remove `setupInitialPinAction` import, show `"Wacht op uitnodigingslink"` for `hasPin === false`, and when selected show instructions + button to open invite input instead of PIN inputs.
- `src/components/ConfirmDialog.tsx`: add optional `disabled?: boolean` prop disabling both confirm and cancel buttons while in-flight.
- `src/components/MemberRosterClient.tsx`: add `isResettingPin` state reset in `finally`, keep `pinResetMember` open until `adminResetMemberPinAction` resolves while passing `disabled={isResettingPin}` to `ConfirmDialog`, update `ConfirmDialog` copy, display inline emerald `resetUrl` banner with copy button, and if `memberId === currentMemberId` on success or `"Niet geautoriseerd."` after self-reset redirect to `/auth/login` (preserving `/quizzes` redirect for demoted admins).
- `/quizzes/page.tsx`, `/quizzes/[id]/page.tsx`, `/quizzes/new/page.tsx`, `/quizzes/[id]/edit/page.tsx`, `/admin/layout.tsx`: check `getSessionMember()` and redirect `!currentMember.pinHash` to `/auth/set-pin` **before** checking `role !== "ADMIN"` on `/quizzes/[id]/edit` and `/admin/layout.tsx`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/integration/authHardening.test.ts tests/ui/memberRoster.test.ts tests/auth/pinAuth.test.ts`
Expected: PASS

---

### Task 4: Tiered Feedback Rate Limits, Magic-Byte Validation & `FeedbackWidget` Polish

**Files:**

- Modify: `src/app/layout.tsx:36-55`
- Modify: `src/actions/feedbackActions.ts:1-68`
- Modify: `src/lib/feedbackStorage.ts:9-45`
- Modify: `src/components/FeedbackWidget.tsx:20-35, 102-179, 316-334`
- Modify: `tests/services/feedbackActions.test.ts`
- Create: `tests/integration/antiAbuseQuotas.test.ts` (Part 1: feedback tests)

**Interfaces:**

- Consumes: `getClientIp`, `UNIDENTIFIED_IP` (`src/lib/clientIp.ts`); `consumeRateLimit` (`src/lib/rateLimit.ts`); `detectImageMimeType`, `AllowedImageMimeType` (`src/lib/imageValidation.ts`); `getSessionMember` (`src/lib/auth.ts`).

- [ ] **Step 1: Write failing feedback abuse & validation tests in `tests/integration/antiAbuseQuotas.test.ts` and update `tests/services/feedbackActions.test.ts`**

Test assertions:

1. Unauthenticated caller with mocked IP `203.0.113.10` can submit 3 feedbacks with valid JPEG `<= 2 MB` screenshots; 4th submission fails; `"unidentified-ip"` allows 10 and blocks 11th; `> 2 MB` screenshot rejected for unauthenticated caller.
2. Authenticated caller (`mockSessionMember = { id, role: "USER" }`) can submit up to 15 feedbacks/hr with `<= 5 MB` screenshots; 16th fails.
3. Spoofed `file.type = "image/jpeg"` containing `Buffer.from("not-an-image")` is rejected (both via `submitFeedbackAction` and `saveUploadedFeedbackImage`).
4. `message.length > 2000` is rejected; `pageUrl` and `userAgent` > 500 chars are truncated cleanly to 500 chars in DB.
5. `FeedbackWidget` `renderToStaticMarkup` with `defaultOpen={true}` renders `"Bezoeker (niet aangemeld)"` when `currentMemberName` is omitted, `"Marc"` when provided, and renders `disabled` on close/cancel buttons when `isSubmitting` state/prop is active (or via `initialSubmitting` / pure prop test).
6. Update `tests/services/feedbackActions.test.ts` `beforeEach` to call `await resetRateLimitersForTest()`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/antiAbuseQuotas.test.ts tests/services/feedbackActions.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement tiered rate limits, magic-byte check, and UI context in `src/app/layout.tsx`, `src/actions/feedbackActions.ts`, `src/lib/feedbackStorage.ts`, and `src/components/FeedbackWidget.tsx`**

- `src/app/layout.tsx`: make `RootLayout` `async`, safely resolve `let sessionMember = null; try { sessionMember = await getSessionMember(); } catch {}` (preserving DB-free `/_not-found` Docker builds), and pass `currentMemberName={sessionMember?.name}` to `<FeedbackWidget />`.
- `src/actions/feedbackActions.ts`:
  - Enforce `message.length <= 2000`.
  - Truncate `pageUrl.slice(0, 500)` and `userAgent?.slice(0, 500)`.
  - Resolve `sessionMember = await getSessionMember().catch(() => null)`.
  - If `sessionMember`: `consumeRateLimit("feedback_member", sessionMember.id)` (`15/hr`), `maxBytes = 5 * 1024 * 1024`.
  - Else: `ip = await getClientIp()`, `consumeRateLimit(ip === UNIDENTIFIED_IP ? "feedback_ip_unidentified" : "feedback_ip", ip)` (`3/hr` or `10/hr`), `maxBytes = 2 * 1024 * 1024`.
  - If `file && file.size > 0`: check `file.size <= maxBytes`, read `buffer`, validate `const detectedMime = detectImageMimeType(buffer)` (reject if `null`), pass `detectedMime` to `saveUploadedFeedbackImage(buffer, detectedMime)`.
- `src/lib/feedbackStorage.ts`: narrow `mimeType: AllowedImageMimeType` and assert valid mapping instead of silently defaulting to `".jpg"`.
- `src/components/FeedbackWidget.tsx`: add optional `defaultOpen?: boolean` (`useState(defaultOpen ?? false)`), render `currentMemberName || "Bezoeker (niet aangemeld)"`, and add `disabled={isSubmitting}` to modal close (`X`) and `"Annuleren"` buttons.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/integration/antiAbuseQuotas.test.ts tests/services/feedbackActions.test.ts`
Expected: PASS

---

### Task 5: Post-Auth Quotas (`createQuizAction`, `addGuestAction`) & Auth/Throttled Flyer Endpoints (`#C.5` + `#C.6`)

**Files:**

- Modify: `src/actions/quizActions.ts:14-37`
- Modify: `src/components/QuizEntryForm.tsx:20-25, 112-125`
- Modify: `src/app/quizzes/new/page.tsx:28`
- Modify: `tests/components/QuizEntryFormAdaptive.test.tsx:26, 51`
- Modify: `tests/ui/formDateInputs.test.tsx:27`
- Modify: `src/services/quizService.ts:99-135`
- Modify: `src/actions/guestActions.ts:25-55`
- Modify: `src/services/rsvpService.ts:210-258`
- Modify: `src/app/api/quizzes/upload-flyer/route.ts:1-61`
- Modify: `src/app/api/quizzes/extract/route.ts:1-72`
- Modify: `tests/integration/antiAbuseQuotas.test.ts` (Part 2: quiz, guest, flyer endpoint tests)
- Modify: `tests/api/upload-flyer.test.ts`
- Modify: `tests/api/guardrails.test.ts`

**Interfaces:**

- Consumes: `getSessionMember` (`src/lib/auth.ts`), `consumeRateLimit` (`src/lib/rateLimit.ts`), `detectImageMimeType` (`src/lib/imageValidation.ts`).
- Produces:
  - `createQuizAction(data: CreateQuizInput, _creatorId?: string)` deriving `creatorId` strictly from `getSessionMember()`.
  - `createQuiz(data: CreateQuizInput, creatorId: string, options?: { maxOpenQuizzes?: number })` (defaulting `maxOpenQuizzes` to `50`).

- [ ] **Step 1: Write failing tests in `tests/integration/antiAbuseQuotas.test.ts` and update `tests/api/upload-flyer.test.ts` + `tests/api/guardrails.test.ts`**

Test assertions:

1. `createQuizAction`: rejects unauthenticated calls (`"Niet ingelogd."`); ignores spoofed `_creatorId` and records `sessionMember.id` as `createdById`; blocks 11th quiz in 1h (`quiz_member`); `createQuiz(data, creatorId, { maxOpenQuizzes: 2 })` throws after 2 `OPEN` future (`startsAt >= now - 24h`) quizzes exist (cleaning up created test quizzes in `afterEach` so `?schema=test` never pollutes parallel workers).
2. `addGuestAction`: enforces `guest_member` (`15/hr`) by distributing 15 unique guest calls across 2 teams (`10` on Team A + `5` on Team B, failing on 16th call); `rsvpService.addGuestRsvp` throws when Team A already has `10` guest RSVPs (`memberId === null`).
3. `POST /api/quizzes/upload-flyer` and `POST /api/quizzes/extract`:
   - Return `401` when unauthenticated (even when `ENABLE_AI_VISION` is unset on `/extract`!).
   - Return `501` on `/extract` when authenticated and `ENABLE_AI_VISION` is unset (`tests/api/guardrails.test.ts` updated with `getSessionMember()` mock).
   - Reject spoofed `Content-Type: image/jpeg` with non-image bytes (`400`) on both routes.
   - With `ENABLE_AI_VISION="true"` and `saveUploadedFlyer` + `extractQuizDetailsFromImage` mocked, share unified `flyer_member` `15/hr` budget (10 `/extract` + 5 `/upload-flyer` = 15 allowed, 16th on either returns `429`).
4. Update `tests/api/upload-flyer.test.ts` to mock `getSessionMember()` and call `resetRateLimitersForTest()` in `beforeEach`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/antiAbuseQuotas.test.ts tests/api/upload-flyer.test.ts tests/api/guardrails.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement backend quotas and route hardening**

- `src/actions/quizActions.ts`, `src/components/QuizEntryForm.tsx`, `src/app/quizzes/new/page.tsx`, and existing form tests: derive `sessionMember = await getSessionMember()` (`"Niet ingelogd."` if null), check `consumeRateLimit("quiz_member", sessionMember.id)`, call `createQuiz(data, sessionMember.id)`, and cleanly remove `currentMemberId` from `QuizEntryFormProps` and its callers so `no-unused-vars` passes.
- `src/services/quizService.ts`: inside `createQuiz` `$transaction`, check `openCount = await tx.quiz.count({ where: { status: "OPEN", startsAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } })` and throw if `openCount >= (options?.maxOpenQuizzes ?? 50)`.
- `src/actions/guestActions.ts` + `src/services/rsvpService.ts`: check `consumeRateLimit("guest_member", sessionMember.id)` in `addGuestAction` after `isQuizLockedForUser`; check `guestCount = await tx.rsvp.count({ where: { teamId, memberId: null } })` inside `addGuestRsvp` transaction and throw if `guestCount >= 10`.
- `src/app/api/quizzes/upload-flyer/route.ts` + `src/app/api/quizzes/extract/route.ts`: check `getSessionMember()` first (`401`), capability check on `/extract` (`501`), `consumeRateLimit("flyer_member", sessionMember.id)` (`429`), and `detectImageMimeType(buffer)` (`400`, ignoring `file.type`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/integration/antiAbuseQuotas.test.ts tests/api/upload-flyer.test.ts tests/api/guardrails.test.ts`
Expected: PASS

---

### Task 6: Documentation Sync, ADR Acceptance, OpenAPI Contract Tests & Full Quality Gates

**Files:**

- Modify: `docs/api/openapi.yaml:47-105, 190-217`
- Modify: `tests/api/openapi-sync.test.ts:18-22`
- Modify: `docs/database/schema.md`
- Modify: `docs/architecture/roles-and-permissions.md`
- Modify: `docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md`
- Modify: `DEPLOYMENT.md`
- Modify: `CHANGELOG.md`
- Modify: `docs/roadmap.md`

- [ ] **Step 1: Update `tests/api/openapi-sync.test.ts` to assert `401` and `429` responses inside each of `/api/quizzes/upload-flyer` and `/api/quizzes/extract` sections**

Run: `npx vitest run tests/api/openapi-sync.test.ts`
Expected: FAIL (`401` / `429` missing in `openapi.yaml`).

- [ ] **Step 2: Update `docs/api/openapi.yaml`, `docs/database/schema.md`, `docs/architecture/roles-and-permissions.md`, `docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, and `docs/roadmap.md`**

- `docs/api/openapi.yaml`: add `"401"` and `"429"` response definitions to `/api/quizzes/upload-flyer` and `/api/quizzes/extract`, and update `/auth/join`'s `"307"` description to note redirecting to `/auth/set-pin` when `pinHash === null`.
- `docs/database/schema.md`: document `RateLimiterFlexible` model.
- `docs/architecture/roles-and-permissions.md`: update `setupInitialPinAction`, `/auth/set-pin`, `createQuizAction`, `/api/quizzes/upload-flyer`, `/api/quizzes/extract`, and rate-limit / quota invariants.
- `docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md`: mark status `Accepted` upon `#C.6` verification.
- `DEPLOYMENT.md`: add **Edge Rate Limiting (Dokploy Traefik / Cloudflare)** section with the exact `be-quiz-ratelimit` Traefik YAML (`average: 120`, `period: 1m`, `burst: 60`), optional `/auth` & `/api` rule (`average: 30`, `period: 1m`, `burst: 15`), and `sourceCriterion.ipStrategy.depth: 1` note for Cloudflare, plus update initial seed instructions for non-dev random token output.
- `CHANGELOG.md` & `docs/roadmap.md`: document release entry (`documenting-feature-release` workflow at closeout) and link this plan under `#C.6`.

- [ ] **Step 3: Run OpenAPI sync test and full repository quality gates**

Run: `npx vitest run tests/api/openapi-sync.test.ts && npm run check:all`
Expected: `openapi-sync.test.ts` PASS and `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) exits `0`.
