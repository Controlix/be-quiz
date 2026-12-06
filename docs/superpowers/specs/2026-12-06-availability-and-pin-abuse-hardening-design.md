# Design Specification: Availability, PIN Brute-Force & Anti-Abuse Hardening (`#C.6`)

**Date:** 2026-12-06  
**Topic:** Security, Authentication Hardening & Anti-Flooding (`#C.6`)  
**Source Intake:** [`docs/superpowers/feedback/inbox/2026-12-06-availability-and-pin-abuse-hardening.md`](../feedback/inbox/2026-12-06-availability-and-pin-abuse-hardening.md)  
**Status:** Approved

---

## 1. Intent & The Why

**be-quiz** is a private coordination application for a ~10-member quiz team and holds no sensitive PII or financial data. Consequently, **availability, vandalism, and resource-exhaustion protection** are more critical than enterprise data confidentiality:

- An attacker who cracks a 4-digit PIN (`0000–9999`), hijacks an unclaimed `"Nieuw (kies PIN)"` account on `/auth/login`, or floods open endpoints can insert thousands of quizzes, guests, feedback reports, or uploaded files—exhausting VPS disk (`uploads_data`), PostgreSQL storage, or AI Vision API budgets and rendering the app unusable.
- Automated off-box backups (`#E.2`) provide post-incident recovery, while `#C.5` closes unauthenticated flyer upload/AI endpoints and `createQuizAction` `creatorId` spoofing. **`#C.6` provides the preventive authentication, brute-force, and anti-flooding guardrails** while keeping day-to-day UX effortless for teammates.

---

## 2. Goals, Non-Goals & Anti-Goals

### 2.1 Goals

1. **Block Online 4-Digit PIN Brute-Forcing:** Enforce per-member and per-IP temporary cooldowns on failed PIN attempts so `0000–9999` cannot be exhausted in minutes.
2. **Close Unauthenticated PIN Hijack & Bypass Holes:**
   - Require possession of an invite/reset link (usable via any sharing channel—not limited to WhatsApp) to set an initial PIN or reset a forgotten PIN.
   - Omit member `role` from the unauthenticated `/auth/login` payload so `ADMIN` accounts are not advertised to visitors.
   - Gate the legacy `"admin-marc-login"` dev token strictly to `NODE_ENV === "development"`.
3. **Preserve Login-Page Feedback with Tiered Limits:** Allow unauthenticated users (e.g., stuck on `/auth/login`) to submit bug reports **including screenshots** under tight per-IP throttling and size bounds, while giving logged-in teammates higher per-member limits.
4. **Cap Post-Auth Blast Radius:** Enforce per-member creation rates and sanity caps on quizzes, guests, flyer uploads, and AI Vision extraction calls.
5. **Defense-in-Depth Architecture:** Combine Edge/Reverse-Proxy rate limiting (Traefik/Cloudflare) with an off-the-shelf `rate-limiter-flexible` (`RateLimiterPrisma`) engine providing built-in in-memory hot-blocking and authoritative PostgreSQL persistence—without adding Redis or external services.

### 2.2 Non-Goals

- Replacing the 4-digit PIN UX with complex passwords, 2FA, or CAPTCHAs.
- Upgrading unsalted SHA-256 PIN hashes to `scrypt`/`bcrypt` for offline DB-dump protection (remains tracked in `#C.1`).
- Duplicating `#C.5` endpoint scope (though `#C.6` coordinates cleanly with `#C.5`; see Section 4.5).

### 2.3 Anti-Goals

- **Permanent Admin-Only Lockout on Failed PINs:** Locking an account permanently after $N$ wrong guesses would allow an attacker to intentionally lock out every teammate from `/auth/login` (self-inflicted DoS).
- **Blocking Anonymous Feedback Screenshots:** Unauthenticated users experiencing login issues must still be able to attach or capture screenshots when reporting bugs.
- **In-Memory-Only Rate Limiting:** Purely in-memory counters reset on container redeploys and diverge across serverless invocations.
- **New Infrastructure Dependencies:** No Redis container or external rate-limiting SaaS.

---

## 3. Architectural Approaches Evaluated

| Approach                                       | Summary                                                                                             | Trade-offs                                                                                                                                  | Decision      |
| :--------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ | :------------ |
| **1. PostgreSQL-Only Rate Limits**             | Store all counters in Postgres without local short-circuiting.                                      | Restart-safe and works on Dokploy + Vercel, but repeated bursts still hit Postgres on every rejected attempt.                               | Combined      |
| **2. In-Memory (`globalThis`) Only**           | Store counters in a process-local `Map`.                                                            | Zero DB schema, but wipes on container restart and diverges across serverless instances.                                                    | Partial Cache |
| **3. Reverse-Proxy Only (Traefik/Cloudflare)** | Rate-limit IPs at the proxy layer only.                                                             | Drops floods before Node.js, but Next.js Server Actions share page POST URLs—proxy cannot enforce per-member limits.                        | Combined      |
| **Combined Defense-in-Depth (3 + 2 + 1)**      | **Edge IP limits (3) → `rate-limiter-flexible` (`RateLimiterPrisma` + `inMemoryBlockOnConsumed`).** | Off-the-shelf engine surviving restarts/serverless, short-circuits active abusers in RAM, enforces per-member rules, zero extra containers. | **Selected**  |

---

## 4. Detailed Design

### 4.1 Three-Layer Rate Limiting & Hot-Block Cache

#### Layer 1 (Edge / Reverse Proxy — Dokploy Traefik / Cloudflare)

- Document concrete Traefik `rateLimit` configuration in `DEPLOYMENT.md` under a dedicated **Edge Rate Limiting (Dokploy Traefik / Cloudflare)** section:
  - Because `docker-compose.prod.yml` delegates domain routing to Dokploy's **Compose → Domains** UI (which generates Traefik `routers` automatically), keep `docker-compose.prod.yml` free of conflicting router labels and add a self-contained `rateLimit` middleware + attachment in Dokploy's **Advanced → Traefik** config (`average: 120`, `period: 1m`, `burst: 60` per client IP so parallel `/_next/static/*` page assets never hit `429`, plus optional Cloudflare WAF / `sourceCriterion.ipStrategy.depth: 1` guidance if Cloudflare sits in front of Traefik):

    ```yaml
    http:
      middlewares:
        be-quiz-ratelimit:
          rateLimit:
            average: 120
            period: 1m
            burst: 60
      routers:
        <dokploy-generated-websecure-router>:
          middlewares:
            - be-quiz-ratelimit
    ```

  - Also document an optional stricter `/auth` + `/api` path-scoped Traefik middleware (`average: 30`, `period: 1m`, `burst: 15`) for teams wanting tighter edge throttling on login and upload routes.
- Provide a single client-IP extraction helper `src/lib/clientIp.ts`:
  - Reads Next.js `headers()` inside `try { ... } catch {}` (for Server Actions, safe outside request scope in Vitest) or `NextRequest.headers` (for Route Handlers).
  - Precedence: first valid entry of `x-forwarded-for` (trimmed) → `x-real-ip` → `cf-connecting-ip` → `null`.
  - Normalizes IPv4-mapped IPv6 addresses (`::ffff:127.0.0.1` → `127.0.0.1`).
  - _(Our call)_ When no proxy IP header is present, falls back to `"unidentified-ip"` with higher shared-safety thresholds (`30` PIN failures / 15 min, `10` anonymous feedback reports / hour) so missing proxy headers never collide unrelated visitors while still bounding headerless abuse.

#### Layers 2 & 3 (`rate-limiter-flexible` `RateLimiterPrisma` + PostgreSQL — `src/lib/rateLimit.ts`)

Use the off-the-shelf **`rate-limiter-flexible`** library (`RateLimiterPrisma`, verified clean under `audit-ci` with `allowlist: []`) instead of custom SQL rate-limiting code.

- **Prisma Schema (`prisma/schema.prisma`):** Add the standard 3-column model expected by `RateLimiterPrisma` via `npm run db:migrate -- --name add_rate_limiter_flexible`:

  ```prisma
  model RateLimiterFlexible {
    key    String    @id
    points Int
    expire DateTime?

    @@index([expire])
  }
  ```

- **Chunk-Safe `globalThis` Limiter Registry:** Anchor initialized `RateLimiterPrisma` instances to `globalThis.__beQuizRateLimiters__` (Architecture Invariant 9) so in-memory block caches share state across Next.js Webpack/Turbopack closures (tests clear `globalThis.__beQuizRateLimiters__` and `RateLimiterFlexible` rows from `tests/helpers/` without exporting test-only symbols from `src/`).
- **Built-In In-Memory Hot-Blocking + PostgreSQL Persistence:** Configure each `RateLimiterPrisma` instance with:
  - `storeClient: prisma`
  - `keyPrefix` per policy (`pin_member`, `pin_ip`, `pin_ip_unidentified`, `feedback_ip`, `feedback_ip_unidentified`, `feedback_member`, `quiz_member`, `guest_member`, `flyer_member`)
  - `points` + `duration` (seconds) + `blockDuration` (seconds, where cooldown applies) — noting that in `rate-limiter-flexible`, `blockDuration` and `inMemoryBlockOnConsumed` trigger when `consumedPoints > points`, so PIN failure limiters configure `points: 4` / `14` / `29` (`inMemoryBlockOnConsumed: 5` / `15` / `30`) so the **5th / 15th / 30th** wrong attempt triggers the 15-minute cooldown in PostgreSQL and RAM.
  - `inMemoryBlockOnConsumed` and `inMemoryBlockDuration: blockDuration || duration` so active abusers are rejected immediately in RAM without hitting PostgreSQL repeatedly
  - `clearExpiredByTimeout: false` so background `setInterval` timers never keep Vitest or serverless lambdas open.
- **Thin App Wrapper (`src/lib/rateLimit.ts`):**
  1. `consumeRateLimit(policy, key)` → calls `limiter.consume(key)` and normalizes `{ allowed: true, remaining }` or `{ allowed: false, retryAfterSeconds }` from `RateLimiterRes`.
  2. `checkLockout(policy, key)` → checks an internal `globalThis.__beQuizPinBlocks__` hot-block map (populated when `recordFailure` triggers `blockDuration`) first, then `limiter.get(key)` (`res !== null && res.consumedPoints > config.points && res.msBeforeNext > 0`) so valid PIN attempts never increment failure counters, the 1st–4th failures stay allowed, and already-blocked keys short-circuit in RAM.
  3. `recordFailure(policy, key)` → calls `limiter.consume(key)` on invalid PIN attempts (populating `globalThis.__beQuizPinBlocks__` when rejected).
  4. `resetRateLimit(policy, key)` → calls `limiter.delete(key)` and deletes the `globalThis.__beQuizPinBlocks__` entry on valid PIN login.
- **Opportunistic Pruning:** Throttled via `globalThis.__beQuizRateLimitPrunedAt__` (at most once per hour), execute `prisma.rateLimiterFlexible.deleteMany({ where: { expire: { lt: new Date(Date.now() - 3600_000) } } })` scheduled via Next.js `after()` (mirroring `src/lib/events/bus.ts`, safely no-op/caught in Vitest).

---

### 4.2 PIN Brute-Force Protection (`loginWithPinAction`)

- **Policies enforced on `loginWithPinAction(memberId, pin)`:**
  - `pin_member` (`key = memberId`): **5th failed attempt** (`points: 4`, `inMemoryBlockOnConsumed: 5`) within **15 minutes** (`duration: 900`) → **15-minute cooldown** (`blockDuration: 900`).
  - `pin_ip` (`key = clientIp`): **15th failed attempt** (`points: 14`, `inMemoryBlockOnConsumed: 15`) within **15 minutes** (`duration: 900`) → **15-minute cooldown** (`blockDuration: 900`), or **30th failed attempt** (`points: 29`, `inMemoryBlockOnConsumed: 30`, `pin_ip_unidentified`) when proxy headers are absent.
- **Flow:**
  1. Call `checkLockout` on both `pin_member` and `pin_ip` **before** verifying PIN. If either is blocked, return `{ success: false, error: "Te veel mislukte pogingen. Probeer het over X minuten opnieuw." }` without revealing whether `memberId` exists or holds `ADMIN`.
  2. Verify PIN via `verifyMemberPin(memberId, pin)`.
  3. On invalid PIN: call `recordFailure` on both policies; return generic `"Ongeldige PIN. Probeer opnieuw."` (or cooldown message if this attempt triggered the block).
  4. On valid PIN: call `resetRateLimit("pin_member", memberId)` (keep IP bucket untouched so a shared household IP doesn't reset another attacker's IP burst), create session, and set HTTP-only cookie.

---

### 4.3 Invite-Bound PIN Setup, PIN Reset & `/auth/login` Hardening

1. **Hide `role` on `/auth/login` (`src/services/memberService.ts`, `src/app/auth/login/page.tsx` & `src/components/LoginPinClient.tsx`):**
   - Add a testable loader helper `getLoginMembers()` in `src/services/memberService.ts` (returning `{ id, name, hasPin }[]` with `select: { id: true, name: true, pinHash: true }`; keeping `page.tsx` free of extra exports for Next.js 16 `AppPageConfig` typegen) and omit `role` from `LoginMember` and `LoginPinClient` props completely. Unauthenticated visitors only see `{ id, name, hasPin }`.
2. **Close Open `setupInitialPinAction` Hijack (`src/actions/authActions.ts` & `src/components/LoginPinClient.tsx`):**
   - `setupInitialPinAction(pin: string)` MUST derive identity from `const sessionMember = await getSessionMember()` (removing the client-supplied `memberId` parameter).
   - Reject if `!sessionMember` (`"Niet ingelogd."`) or if `sessionMember.pinHash !== null` (`"PIN is al ingesteld."`).
   - On `/auth/login` (`LoginPinClient.tsx`): members with `hasPin === false` are shown as awaiting onboarding (`"Wacht op uitnodigingslink"`), and tapping them displays a clear notice telling them to open their personal invite/reset link (or paste it in `"Aanmelden met uitnodigingslink of code"`) instead of rendering a PIN creation form.
3. **Dedicated `/auth/set-pin`, `/auth/join` Redirect, Migration Cleanup & `seed.ts` Hardening:**
   - **Revoke legacy seed invite in migration:** In the `#C.6` Prisma migration SQL (`prisma/migrations/.../migration.sql`), delete any existing `Invite` row whose `tokenHash` matches `sha256("admin-marc-login")` (`0x...` hex digest) so an unused `"admin-marc-login"` invite cannot be claimed once in production.
   - **Harden `prisma/seed.ts`:** Outside `NODE_ENV === "development"`, generate a random one-time admin invite token (via `process.env.SEED_ADMIN_INVITE_TOKEN || crypto.randomBytes(24).toString("hex")`) and log the one-time `/auth/join?token=...` URL during seeding instead of hardcoding `"admin-marc-login"`.
   - **In `src/app/auth/join/route.ts`:**
     - Gate `isDevMasterToken`: `const isDevMasterToken = process.env.NODE_ENV === "development" && token === "admin-marc-login";` (never valid in `production` or `test`).
     - After marking `Invite.usedAt` and creating the `Session` cookie: if `invite.member.pinHash === null`, redirect to `/auth/set-pin`; otherwise redirect to `/quizzes`.
   - **New `/auth/set-pin` page (`src/app/auth/set-pin/page.tsx`) + `SetPinClient.tsx`:**
     - Server Component calls `getSessionMember()`: if missing → `redirect("/auth/login")`; if `pinHash !== null` → `redirect("/quizzes")`.
     - Displays 4-digit PIN + confirmation form, submits `setupInitialPinAction(pin)`, and redirects to `/quizzes`.
     - _(Our call)_ Enforce `if (!currentMember.pinHash) redirect("/auth/set-pin");` in authenticated app entry points (`src/app/quizzes/page.tsx`, `src/app/quizzes/[id]/page.tsx`, `src/app/quizzes/new/page.tsx`, `src/app/quizzes/[id]/edit/page.tsx`, and `src/app/admin/layout.tsx`) so a newly invited/reset user cannot browse away from `/auth/set-pin` and stay logged in indefinitely without setting a PIN (while `getSessionMember()` still returns the member with `pinHash: null`).
4. **PIN Reset Link, Session Revocation & `MemberRosterClient.tsx` UX (`adminResetMemberPinAction`):**
   - In `src/lib/auth.ts` & `src/actions/authActions.ts`:
     - Keep `resetMemberPin` cleanly wired in production code (e.g., refactor `resetMemberPin(memberId)` or add `resetMemberPinAndSessions(memberId)` in `src/lib/auth.ts`) so `npm run knip:prod` remains green.
     - Inside `prisma.$transaction`: set `Member.pinHash = null`, delete all `Session` rows for `memberId` (`tx.session.deleteMany({ where: { memberId } })`), and upsert `Invite` for `memberId` with a fresh `tokenHash`, `usedAt: null`, `expiresAt: null`.
     - Return `{ success: true, resetUrl }` (`${appUrl}/auth/join?token=${rawToken}`).
   - _(Our call)_ In `src/components/MemberRosterClient.tsx`:
     - Update the `ConfirmDialog` prompt copy to reflect that active sessions are revoked and a personal reset link will be generated.
     - Track an `isResettingPin` in-flight guard with `finally` reset and disable confirmation/cancel while submitting.
     - Render an inline emerald banner displaying the generated `resetUrl` with a 1-tap copy button (matching `newInviteUrl`, shareable via WhatsApp, email, Signal, SMS, or clipboard) so admins don't rely on `AlertDialog`'s plain-text `message`.
     - If an admin resets their own PIN, handle subsequent `"Niet geautoriseerd."` / invalidated-session responses gracefully (`window.location.href = "/auth/login"`).

---

### 4.4 Differentiated Feedback Protection (`submitFeedbackAction` & `feedbackStorage.ts`)

Unauthenticated users on `/auth/login` retain full bug-reporting capability **including screenshots**, differentiated by authentication state:

| Dimension                  | Unauthenticated (`sessionMember === null`)                                        | Authenticated (`sessionMember !== null`)                      |
| :------------------------- | :-------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| **Rate-limit key & quota** | `feedback:ip:${clientIp}` — **3 / hour** (or **10 / hour** for `unidentified-ip`) | `feedback:member:${memberId}` — **15 / hour**                 |
| **Screenshot allowed?**    | **Yes**                                                                           | **Yes**                                                       |
| **Max screenshot size**    | **2 MB**                                                                          | **5 MB**                                                      |
| **Image validation**       | Strict magic-byte detection (JPEG/PNG/WEBP, ignoring client `Content-Type`)       | Strict magic-byte detection (JPEG/PNG/WEBP)                   |
| **Payload bounds**         | `message <= 2000` (reject), `pageUrl <= 500` / `userAgent <= 500` (truncate)      | `message <= 2000` (reject), `pageUrl` / `userAgent` truncated |

- _(Our call)_ Derive image format strictly from magic bytes (`0xFF 0xD8 0xFF` JPEG, `0x89 0x50 0x4E 0x47` PNG, `RIFF....WEBP` WEBP) in a shared validator `src/lib/imageValidation.ts` used by `submitFeedbackAction` / `saveUploadedFeedbackImage` as well as `/api/quizzes/upload-flyer` and `/api/quizzes/extract` (fixing the existing mime-trust bypass where valid `Content-Type` headers skipped byte inspection).
- _(Our call)_ In `src/app/layout.tsx` and `src/components/FeedbackWidget.tsx`: pass authentication/member context so unauthenticated visitors see `"Bezoeker (niet aangemeld)"` instead of `"Aangemeld lid"`, and disable close/cancel controls while `isSubmitting` is `true`.

---

### 4.5 Post-Auth Blast-Radius Caps & `#C.5` Coordination

1. **Quiz Creation (`createQuizAction` in `src/actions/quizActions.ts`, `src/components/QuizEntryForm.tsx` & `src/services/quizService.ts`):**
   - Derive `creatorId` strictly from `await getSessionMember()` (removing the unused `creatorId` parameter or updating `QuizEntryForm.tsx` cleanly to satisfy `noUnusedLocals` and closing the `#C.5` BOLA gap if not already merged).
   - Enforce per-member rate limit: `quiz:member:${sessionMember.id}` — **10 quizzes / hour**.
   - Enforce global open-quiz sanity cap inside `quizService.createQuiz`: **max 50 `OPEN` quizzes** with `startsAt >= now - 24h` (returning a clear Dutch error if exceeded, preventing runaway DB flooding while remaining far above normal ~5–15 upcoming team events).
2. **Guest Additions (`addGuestAction` in `src/actions/guestActions.ts` & `src/services/rsvpService.ts`):**
   - After `getSessionMember()`, team lookup, and `isQuizLockedForUser` checks, enforce per-member rate limit: `guest:member:${sessionMember.id}` — **15 guest additions / hour**.
   - Enforce per-team guest sanity cap inside `rsvpService`: **max 10 guest RSVPs (`memberId === null`) per team** (checked inside the existing `SELECT ... FOR UPDATE` transaction on `Team`).
3. **Flyer Upload & AI Vision Extraction (`/api/quizzes/upload-flyer`, `/api/quizzes/extract`):**
   - Enforce **session auth (`401 Unauthorized`) first** via `await getSessionMember()` before capability (`501`) or payload checks—hiding whether optional AI Vision is enabled from unauthenticated callers (matching `src/proxy.ts`).
   - For `/api/quizzes/extract`, once authenticated, preserve the `501 Not Implemented` capability response when `!getCapabilities().vision` (updating `tests/api/guardrails.test.ts` to mock an authenticated session).
   - Enforce **one shared per-member flyer budget** (`flyer_member` keyed by `sessionMember.id` — **15 calls / hour** total across `/api/quizzes/upload-flyer` and `/api/quizzes/extract`, returning `429 Too Many Requests` when exceeded), so a user can never upload more flyers than AI Vision extraction allows.
   - Sync `401` and `429` responses in `docs/api/openapi.yaml` and verify in `tests/api/openapi-sync.test.ts`.

---

## 5. ADR Compliance Check

| Accepted ADR | Relevance & Compliance Verification                                                                                           | Action Needed                                                          |
| :----------- | :---------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| **ADR 0001** | Auth guards, rate limits, and validation live inside Next.js Server Actions, Route Handlers, and RSC pages.                   | None                                                                   |
| **ADR 0002** | Core rate-limiting and anti-abuse depend strictly on PostgreSQL and Node.js `globalThis`; zero external APIs.                 | None                                                                   |
| **ADR 0003** | Rate-limit primitives and domain checks remain pure/Node-testable without `jsdom`.                                            | None                                                                   |
| **ADR 0007** | Reuses `globalThis` opportunistic pruning pattern for expired `RateLimiterFlexible` rows; feedback screenshots retain 24h GC. | None                                                                   |
| **ADR 0008** | Preserves coarse `USER` / `ADMIN` RBAC without introducing new roles or permission tables.                                    | None                                                                   |
| **ADR 0009** | `RateLimiterFlexible` table added via standard `prisma migrate dev` SQL migration (`prisma/migrations/`).                     | None                                                                   |
| **ADR 0010** | Zero extra Docker containers (no Redis); compatible with Dokploy standalone + Traefik and Vercel previews.                    | None                                                                   |
| **ADR 0011** | Verified in Vitest (`environment: "node"`) unit + Postgres integration tests; no load-testing or `jsdom` bloat introduced.    | None                                                                   |
| **ADR 0013** | Formalizes the `rate-limiter-flexible` (`RateLimiterPrisma`) + Traefik + invite-bound PIN + anti-DoS cooldown architecture.   | Proposed (`docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md`) |

**Conclusion:** Fully compliant with all accepted ADRs (`0001`–`0011`); **new [`ADR 0013`](../adr/0013-rate-limiting-and-pin-abuse-architecture.md) created (`Proposed`)** to record the cross-cutting rate-limiting stack and PIN abuse invariants (to be marked `Accepted` upon `#C.6` verification).

---

## 6. Left to the Builder / Implementation Plan

- Exact Dutch user-facing error phrasing for each quota limit (matching existing informal tone).
- Exact unit/integration test file breakdown and mocking/real-DB setup in `tests/`.
- Updating `docs/database/schema.md`, `docs/architecture/roles-and-permissions.md`, `docs/api/openapi.yaml`, `DEPLOYMENT.md` (Traefik `rateLimit` / Cloudflare snippet), `CHANGELOG.md`, and `docs/roadmap.md` upon release.

---

## 7. Review Focus & Testing Strategy (Traceability)

All tests run under Vitest (`environment: "node"`, `?schema=test` PostgreSQL) with `resetRateLimitersForTest()`, `RateLimiterFlexible` table cleanup, and `next/headers` mocks where needed—never `jsdom`:

1. **`rateLimit.ts`, `clientIp.ts` & `imageValidation.ts` (`tests/unit/rateLimit.test.ts` + Postgres integration):**
   - `clientIp.ts`: `x-forwarded-for` first-hop parsing, `x-real-ip` / `cf-connecting-ip` precedence, `::ffff:` IPv4 normalization, headerless `try/catch` fallback to `"unidentified-ip"`.
   - `rateLimit.ts` (`rate-limiter-flexible` `RateLimiterPrisma`): window rollover, exact threshold enforcement, `inMemoryBlockOnConsumed` short-circuiting, `checkLockout` / `recordFailure` / `resetRateLimit` semantics (`get`, `consume`, `delete`), concurrent boundary calls, `globalThis` registry reuse, and `after()`-safe opportunistic pruning (`clearExpired`) with 1h throttle.
   - `imageValidation.ts`: strict magic-byte detection rejecting spoofed `Content-Type` headers with non-image payloads.
2. **PIN Brute-Force Cooldown (`tests/integration/authHardening.test.ts`):**
   - 5 wrong attempts on a member trigger 15-min cooldown; valid PIN resets `pin_member` without clearing `pin_ip`; 15 wrong attempts from one IP across different members trigger IP cooldown; `unidentified-ip` triggers at `30` failures; error messages do not leak `ADMIN` role or existence.
3. **Invite-Bound Onboarding, Seed Safety & PIN Reset (`tests/integration/authHardening.test.ts`):**
   - Unauthenticated `setupInitialPinAction` fails; authenticated user with `pinHash !== null` cannot overwrite PIN via `setupInitialPinAction`; `/auth/join` rejects `"admin-marc-login"` when `NODE_ENV !== "development"`; `/auth/join` redirects `pinHash === null` to `/auth/set-pin`; app pages redirect `pinHash === null` sessions to `/auth/set-pin`; `adminResetMemberPinAction` revokes old sessions, clears `pinHash`, and returns fresh single-use `resetUrl`.
   - `getLoginMembers()` loader test proves `role` is omitted from `/auth/login` props; `renderToStaticMarkup` tests cover `LoginPinClient` (`hasPin === false` renders `"Wacht op uitnodigingslink"` without PIN inputs), `SetPinClient`, and `MemberRosterClient` updated reset copy / banner.
4. **Tiered Feedback Limits (`tests/integration/antiAbuseQuotas.test.ts` & `tests/services/feedbackActions.test.ts`):**
   - Anonymous caller can submit feedback with valid `<= 2 MB` screenshot up to 3/hour/IP (10/hour for `unidentified-ip`), blocked on next; `> 2 MB` rejected for anonymous; authenticated caller allowed up to 15/hour and `<= 5 MB`; spoofed `Content-Type` rejected; `message > 2000` rejected and `pageUrl` / `userAgent` truncated to `500`.
   - `FeedbackWidget` `renderToStaticMarkup` verifies `"Bezoeker (niet aangemeld)"` when unauthenticated.
5. **Post-Auth Quotas, Endpoint Guards & OpenAPI (`tests/integration/antiAbuseQuotas.test.ts`, `tests/api/upload-flyer.test.ts`, `tests/api/guardrails.test.ts`, `tests/api/openapi-sync.test.ts`):**
   - `createQuizAction` derives `creatorId` from session, blocks >10/hour/member and >50 open future quizzes; `addGuestAction` (`src/actions/guestActions.ts`) blocks >15/hour/member and >10 guests/team; `/api/quizzes/upload-flyer` & `/api/quizzes/extract` check `401` before `501` and share the unified `15 / hour` `flyer_member` quota (`429` over quota across combined calls); `openapi-sync.test.ts` verifies `401`/`429` responses in `docs/api/openapi.yaml`.
6. **Static Quality Gates:** `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
