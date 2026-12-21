# ADR 0018: Salted `scrypt` PIN Storage & Mandatory Production Pepper

**Date:** 2026-12-21  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

Member authentication in **be-quiz** uses personal 4-digit PINs (`0000–9999`) verified against `Member.pinHash` (`String?`). While online brute-forcing is already mitigated via `RateLimiterPrisma` cooldowns ([ADR 0013](./0013-rate-limiting-and-pin-abuse-architecture.md)), `Member.pinHash` previously stored unsalted SHA-256 digests (`hashToken(pin)`).

Unsalted SHA-256 exposes two offline risks if a PostgreSQL database dump or off-site backup ([ADR 0014](./0014-automated-dokploy-s3-backups.md)) is compromised:

1. **Instant Rainbow-Table Lookup:** All 10,000 possible 4-digit PIN digests can be precomputed once and matched instantaneously.
2. **Offline 10,000-PIN Enumeration:** Because a 4-digit PIN has only 10,000 possible inputs, even a per-user salted slow hash can still be enumerated offline against a leaked database dump unless a server-only secret is mixed into the derivation.

We need an upgrade that protects offline database dumps and backups without adding external services or native Docker build dependencies, without breaking secretless `next build`, and without forcing teammates through manual PIN resets.

## Decision Drivers

- **Offline Dump & Backup Protection:** Defeat both rainbow tables and offline 10,000-PIN brute force against stolen PostgreSQL dumps/backups.
- **Zero New npm or Infrastructure Dependencies:** Use Node.js built-in `node:crypto` (`scrypt`, `createHmac`, `randomBytes`, `timingSafeEqual`) to preserve `audit-ci.json`'s empty `allowlist: []` (`ADR 0004`) and Dokploy's minimal Alpine image (`ADR 0017`).
- **Zero Schema Migration & Zero-Disruption Rollout:** Store the versioned hash format inside `Member.pinHash` (`ADR 0009`), support zero-downtime secret rotation (`PIN_PEPPER_PREVIOUS`), and upgrade legacy SHA-256 accounts seamlessly without losing teammates' existing PINs.
- **Fail-Closed Production Security:** Never silently downgrade production to unpeppered hashing when `PIN_PEPPER` is misconfigured, while keeping `next build` and `/auth/login` healthchecks functional without runtime secrets.

## Considered Options

1. **Option 1: Salted `scrypt` with Optional `PIN_PEPPER` Fallback**
   - _Pros:_ Never blocks deploys if `PIN_PEPPER` is omitted in Dokploy.
   - _Cons:_ Silently falls back to unpeppered `scrypt` if `PIN_PEPPER` is accidentally unset in production, leaving 4-digit PINs vulnerable to offline 10,000-PIN enumeration on DB dumps.
2. **Option 2: Versioned `scrypt$v1$` + Mandatory Fail-Closed Production `PIN_PEPPER` + Legacy Session Upgrade (Selected)**
   - _Pros:_ Uses Node.js built-in async `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte key) over `HMAC-SHA256(PIN_PEPPER, pin)`, enforces `PIN_PEPPER` (`>= 16` chars) strictly at runtime in `NODE_ENV === "production"`, supports `PIN_PEPPER_PREVIOUS` rotation, transparently upgrades legacy SHA-256 hashes on login via race-safe conditional `updateMany`, and invalidates stale 90-day sessions for un-migrated SHA-256 members so they confirm their existing PIN once on next app open.
   - _Cons:_ Requires configuring `PIN_PEPPER` in Dokploy's Environment tab (and passing test peppers in `playwright.config.ts` and `scripts/docker-smoke.sh` because both execute under `NODE_ENV=production`).
3. **Option 3: External `argon2` / `bcryptjs` Package + Separate `pinSalt` / `pinVersion` Columns**
   - _Pros:_ Explicit database columns for hash metadata.
   - _Cons:_ Native `argon2` complicates Alpine `linux-musl` Docker builds, expands CVE surface (`ADR 0004`), and adds Prisma migration overhead with no security advantage over `node:crypto` `scrypt` + `PIN_PEPPER`.

## Decision Outcome

We chose **Option 2 (Versioned `scrypt$v1$` + Mandatory Fail-Closed Production `PIN_PEPPER` + Legacy Session Upgrade)** because it eliminates offline rainbow-table and 10,000-PIN enumeration risks against PostgreSQL backups, introduces zero new npm packages or schema migrations, and upgrades existing team members promptly on their next app visit without resetting any PINs.

### Invariants Introduced

1. **Dedicated PIN vs. Token Hashing (`src/lib/crypto.ts`):** `hashToken()` remains fast SHA-256 strictly for high-entropy 256-bit `Session.tokenHash` and `Invite.tokenHash` unique-index lookups. All 4-digit PINs MUST use async `hashPin()` / `verifyPin()` (`scrypt$v1$<N>$<r>$<p>$<saltHex>$<keyHex>` over `HMAC-SHA256(pepper, pin)`).
2. **Fail-Closed Lazy Production Pepper Validation:** When `NODE_ENV === "production"`, `hashPin` and `verifyPin` MUST reject missing, whitespace-only, or `< 16`-character `PIN_PEPPER` values before inspecting hashes, and ignore `< 16`-character `PIN_PEPPER_PREVIOUS` values. Validation runs lazily inside PIN crypto functions—never at module import time—so `next build` and `GET /auth/login` healthchecks succeed without runtime secrets.
3. **Race-Safe Transparent Migration & Legacy Session Invalidation (`src/lib/auth.ts`):** `verifyMemberPin` performs re-hashes via `prisma.member.updateMany({ where: { id: memberId, pinHash: member.pinHash }, data: { pinHash: upgradedHash } })` so concurrent admin PIN resets (`pinHash: null`) are never overwritten. `validateSession` deletes and rejects sessions whose member still holds a 64-hex legacy SHA-256 `pinHash` (`isLegacySha256PinHash`), prompting a single `/auth/login` re-entry while keeping `pinHash === null` onboarding sessions intact.
4. **Rate-Limiter Precedence Preserved (`ADR 0013`):** `loginWithPinAction` continues running `checkLockout` before `verifyMemberPin` so locked-out callers never trigger `scrypt` CPU work.

## Consequences

- **Positive:**
  - Offline PostgreSQL dumps and Backblaze B2 backups (`ADR 0014`) cannot be cracked for 4-digit PINs without the server-side `PIN_PEPPER`.
  - Zero new npm dependencies, zero `Dockerfile` changes, and zero database migrations required.
  - Zero-downtime pepper rotation is supported via `PIN_PEPPER_PREVIOUS`, and all active teammates migrate seamlessly on next app open.
- **Negative / Trade-offs:**
  - Production Dokploy environments must define `PIN_PEPPER` (`>= 16` chars); losing `PIN_PEPPER` without `PIN_PEPPER_PREVIOUS` requires issuing admin PIN reset links (`adminResetMemberPinAction`).
  - Temporary legacy SHA-256 verification and session invalidation logic remains until all active members have migrated (`#C.8` cleanup backlog item).

## Validation & Confirmation

- Unit suite (`tests/unit/pinCrypto.test.ts`): format, unique salts, legacy SHA-256 verification, outdated cost rehash, malformed hex / `> 32 MiB` parameter bounds, production fail-closed checks, and `PIN_PEPPER_PREVIOUS` rotation.
- Auth & integration suites (`tests/auth/pinAuth.test.ts`, `tests/integration/authHardening.test.ts`): `scrypt$v1$` persistence, transparent login migration, race-safe conditional `updateMany`, `validateSession` legacy session invalidation, `PIN_PEPPER_PREVIOUS` rotation, and fail-closed Server Actions.
- End-to-end & production container smoke (`npm run test:e2e`, `./scripts/docker-smoke.sh`, secretless `next build`, and `npm run check:all`).
