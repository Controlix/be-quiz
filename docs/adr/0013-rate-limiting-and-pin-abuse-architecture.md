# ADR 0013: Rate-Limiting & PIN Abuse Protection Architecture

**Date:** 2026-12-06  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

**be-quiz** is a collaborative coordination app for a ~10-member quiz team holding no sensitive PII or financial data. Consequently, confidentiality risk is low, whereas **availability, vandalism, and resource exhaustion** represent the primary operational risks:

1. Online brute-forcing of 4-digit PINs (`0000–9999`) without throttling.
2. Unauthenticated claiming of accounts with `pinHash === null` on `/auth/login`, public exposure of member `role` prior to login, and an ungated development invite token (`"admin-marc-login"`).
3. Unthrottled anonymous bug reports/screenshots and unlimited post-auth quiz or guest creation flooding PostgreSQL and `/app/public/uploads`.

We need a rate-limiting and PIN-hardening architecture that protects availability across both our primary Dokploy/Docker deployment (`ADR 0010`) and Vercel PR previews without adding heavy operational infrastructure or locking teammates out of the app.

## Decision Drivers

- **Zero New Infrastructure Services:** Avoid deploying and maintaining Redis alongside PostgreSQL (`ADR 0010`).
- **Defense-in-Depth Across Proxy, Memory & Database:** Stop high-volume IP floods at the edge, short-circuit active abusers in RAM, and persist authoritative counters/cooldowns across container restarts and serverless invocations.
- **No Self-Inflicted Team Lockout (Anti-DoS):** Prevent an attacker from intentionally locking out all teammates by submitting repeated wrong PINs on a public member list.
- **Minimal Custom Plumbing:** Prefer a battle-tested off-the-shelf rate-limiting library compatible with `PrismaClient` and Vitest (`environment: "node"`, `ADR 0003` / `ADR 0011`).
- **Frictionless Friend UX:** Preserve the 4-digit PIN login and login-page bug reporting (including screenshots) for legitimate teammates.

## Considered Options

1. **Option 1: Redis (`@upstash/ratelimit` or `rate-limiter-flexible` + Redis)**
   - _Pros:_ Purpose-built in-memory key expiry with minimal DB write load.
   - _Cons:_ Introduces a new Redis container in `docker-compose.prod.yml` and external Redis credentials for Vercel previews, disproportionate to a ~10-member team app.
2. **Option 2: Custom PostgreSQL Table & In-Memory Map (`src/lib/rateLimit.ts`)**
   - _Pros:_ Zero new npm dependencies; uses existing PostgreSQL.
   - _Cons:_ Reinvents atomic upsert concurrency handling, sliding/fixed-window edge cases, and bounded hot-block caching already solved by mature libraries.
3. **Option 3: Reverse-Proxy-Only Rate Limiting (Traefik / Cloudflare)**
   - _Pros:_ Drops floods before Node.js; zero app code changes for throttling.
   - _Cons:_ Next.js Server Actions share page POST URLs, so proxy rules cannot enforce **per-member** PIN cooldowns, reset counters on successful login, or enforce domain row caps (`50` open quizzes, `10` guests/team).
4. **Option 4: `rate-limiter-flexible` (`RateLimiterPrisma` + `inMemoryBlockOnConsumed`) + Domain Quotas + Dokploy Traefik Edge Config (Selected)**
   - _Pros:_ Uses existing `PrismaClient` via a single 3-column `RateLimiterFlexible` model (`ADR 0009`), provides built-in `inMemoryBlockOnConsumed` hot-blocking, avoids custom SQL concurrency plumbing, supports per-member and per-IP rules, and pairs cleanly with self-contained Traefik `rateLimit` configuration in `DEPLOYMENT.md`.
   - _Cons:_ Adds `rate-limiter-flexible` to `dependencies` (subject to `audit-ci` empty-allowlist policy per `ADR 0004`) and requires anchoring limiter instances to `globalThis` across Next.js server chunks.

## Decision Outcome

We chose **Option 4 (`rate-limiter-flexible` `RateLimiterPrisma` + Domain Quotas + Dokploy Traefik Edge Config)** alongside invite-bound PIN onboarding and temporary PIN cooldowns because it delivers restart-safe, multi-layer abuse protection with zero extra containers and minimal custom code.

### Key Architectural Invariants Established

1. **Off-the-Shelf `RateLimiterPrisma` with `globalThis` Registry:** All application rate limiters MUST use `rate-limiter-flexible` (`RateLimiterPrisma` backed by the `RateLimiterFlexible` table) anchored in a `globalThis` registry so Next.js Webpack/Turbopack chunks share `inMemoryBlockOnConsumed` state. Background `setInterval` cleanup MUST be disabled (`clearExpiredByTimeout: false`) in favor of `after()`-scheduled opportunistic `prisma.rateLimiterFlexible.deleteMany` cleanup (`ADR 0007` pattern) so Vitest and serverless runtimes never leak open timers.
2. **Temporary Cooldowns Over Permanent Lockouts:** Failed 4-digit PIN attempts MUST enforce temporary per-member and per-IP cooldowns (`5` member fails / `15` IP fails in 15 min → 15-min pause) rather than permanent admin-reset lockouts, preventing trivial team-wide denial-of-service.
3. **Invite-Bound PIN Setup & Session Revocation:** Initial PIN setup (`setupInitialPinAction`) MUST require an authenticated session redeemed via `/auth/join?token=...` (followed by `/auth/set-pin`), never unauthenticated claiming on `/auth/login`. Admin PIN resets (`adminResetMemberPinAction`) MUST revoke all active `Session` rows and issue a fresh single-use `Invite` token. Public `/auth/login` payloads MUST omit member `role`.
4. **Tiered Feedback Access:** Unauthenticated bug reporting (including screenshots) remains enabled for login-page troubleshooting under strict per-IP limits (`3/hr`, `<= 2 MB`, magic-byte verified), while authenticated members receive higher per-member limits (`15/hr`, `<= 5 MB`).
5. **Unified Flyer Budget & Sanity Caps:** `/api/quizzes/upload-flyer` and `/api/quizzes/extract` MUST enforce session auth (`401`) before capability checks (`501`) and share a single per-member `flyer_member` budget (`15/hr`) alongside transactional DB caps (`50` open future quizzes, `10` guests per team).

## Consequences

- **Positive:**
  - Zero Redis or external rate-limit SaaS required across Dokploy or Vercel.
  - Eliminates online PIN brute-forcing, unclaimed-PIN hijacks, legacy `"admin-marc-login"` seed exposure, and unthrottled upload/quiz/feedback floods.
  - Preserves effortless 4-digit PIN and login-page feedback UX for teammates.
- **Negative / Trade-offs:**
  - Adds `rate-limiter-flexible` as a runtime dependency and one `RateLimiterFlexible` table in PostgreSQL.
  - Teammates who forget their PIN or join for the first time must open a personal invite/reset link from an admin (copyable via any channel).
  - Edge Traefik `rateLimit` middleware remains manually attached in Dokploy's **Advanced → Traefik** panel per `DEPLOYMENT.md` so `docker-compose.prod.yml` does not conflict with Dokploy's managed domain routers.

## Validation & Confirmation

- Validated during `#C.6` (and `#C.5`) implementation via:
  - Vitest (`environment: "node"`) unit and `?schema=test` PostgreSQL integration suites (`tests/unit/rateLimit.test.ts`, `tests/unit/clientIp.test.ts`, `tests/unit/imageValidation.test.ts`, `tests/integration/seedSafety.test.ts`, `tests/integration/authHardening.test.ts`, `tests/integration/antiAbuseQuotas.test.ts`, `tests/api/upload-flyer.test.ts`, `tests/api/guardrails.test.ts`, and `tests/api/openapi-sync.test.ts`).
  - `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check` with empty `allowlist: []`, `scan:secrets`, `knip`, `knip:prod`) and `VERCEL_ENV=preview npm run build`.
  - Full design specification tracked in [`docs/superpowers/specs/2026-12-06-availability-and-pin-abuse-hardening-design.md`](../superpowers/specs/2026-12-06-availability-and-pin-abuse-hardening-design.md).
