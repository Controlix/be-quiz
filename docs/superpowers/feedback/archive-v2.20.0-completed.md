# Archive: v2.20.0 Completed Secure PIN Storage Upgrade (`#C.1`)

- **Release Version:** `v2.20.0`
- **Release Date:** 2026-12-21
- **Focus:** Salted `scrypt` PIN Hashing, Mandatory Fail-Closed Production `PIN_PEPPER`, Legacy Session Upgrade, and Zero-Downtime Pepper Rotation

---

## Completed Items

### #C.1 Secure PIN Storage Upgrade & Seamless Migration

- **Original Backlog Item:** Section C, Item 1 (`#C.1`)
- **Status:** Completed in `v2.20.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-21-secure-pin-storage-upgrade-design.md`](../specs/2026-12-21-secure-pin-storage-upgrade-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-21-secure-pin-storage-upgrade.md`](../plans/2026-12-21-secure-pin-storage-upgrade.md)
  - ADR: [`docs/adr/0018-salted-scrypt-pin-storage-and-pepper.md`](../../adr/0018-salted-scrypt-pin-storage-and-pepper.md)
- **Changes Delivered:**
  - **Salted `scrypt` + `HMAC-SHA256` Pepper (`src/lib/crypto.ts`):** Added async `hashPin`, `verifyPin`, and `isLegacySha256PinHash` using Node.js 24 built-in `node:crypto` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key, `scrypt$v1$...` format), keeping `hashToken()` unchanged for 256-bit `Session` and `Invite` tokens. Enforced strict fail-closed `PIN_PEPPER` (`>= 16` chars) in `NODE_ENV === "production"` at runtime (never at build/module load time) with `PIN_PEPPER_PREVIOUS` rotation support.
  - **Race-Safe Transparent Login Migration & Legacy Session Upgrade (`src/lib/auth.ts`):** Updated `setMemberPin` and `verifyMemberPin` (using conditional `prisma.member.updateMany({ where: { id: memberId, pinHash: member.pinHash } })` so concurrent admin PIN resets are never overwritten). Updated `validateSession` to delete and reject sessions belonging to un-migrated 64-hex SHA-256 `pinHash` members so already-logged-in devices re-enter their PIN once on next app open and transparently migrate.
  - **Production, E2E & Smoke Parity (`docker-compose.prod.yml`, `scripts/docker-smoke.sh`, `playwright.config.ts`, `tests/e2e-browser/helpers/e2eDb.ts`):** Wired `PIN_PEPPER` and `PIN_PEPPER_PREVIOUS` into Dokploy Compose, dynamically generated an ephemeral smoke pepper in `docker-smoke.sh`, and aligned Playwright's `next start` server and `e2eDb.ts` worker on a shared E2E pepper.
  - **Follow-Up Backlog Item:** Added `#C.8` (_Retire Legacy Unsalted SHA-256 PIN Migration Fallback_) to `docs/roadmap.md` so the temporary SHA-256 migration path can be removed once all active team members have logged in.
  - **Verification:** Passed `npm run check:all` (109 Vitest files / 511 tests, `typecheck`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`), secretless `next build`, `npm run test:e2e` (15/15 Playwright + Axe tests), and `./scripts/docker-smoke.sh`.
