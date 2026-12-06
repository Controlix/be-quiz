# Archive: v2.10.0 Completed Security, Availability & Authorization Hardening

- **Release Version:** `v2.10.0`
- **Release Date:** 2026-12-06
- **Focus:** Availability, PIN Brute-Force & Anti-Abuse Hardening (`#C.6`), Server Action & Route Handler Authorization Hardening (`#C.5`), and `ADR 0013`

---

## Completed Items

### #C.6 Availability, PIN Brute-Force & Anti-Abuse Hardening

- **Original Backlog Item:** Part 2, Section C, Item 6 (`#C.6`)
- **Status:** Completed in `v2.10.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-06-availability-and-pin-abuse-hardening-design.md`](../specs/2026-12-06-availability-and-pin-abuse-hardening-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-06-availability-and-pin-abuse-hardening.md`](../plans/2026-12-06-availability-and-pin-abuse-hardening.md)
  - ADR: [`docs/adr/0013-rate-limiting-and-pin-abuse-architecture.md`](../../adr/0013-rate-limiting-and-pin-abuse-architecture.md) (`Accepted`)
  - Source Intake: [`docs/superpowers/feedback/inbox/2026-12-06-availability-and-pin-abuse-hardening.md`](inbox/2026-12-06-availability-and-pin-abuse-hardening.md)
- **Changes Delivered:**
  - **Rate-Limiting Engine & Schema:** Added `rate-limiter-flexible` (`RateLimiterPrisma` + `RateLimiterFlexible` Prisma table) anchored in a `globalThis` registry with `inMemoryBlockOnConsumed` hot-blocking, `clearExpiredByTimeout: false`, `after()`-scheduled hourly pruning, and `src/lib/clientIp.ts` proxy header extraction.
  - **PIN Brute-Force & Onboarding Hardening:** Enforced temporary 15-minute cooldowns on `loginWithPinAction` (`5` member fails / `15` IP fails / `30` unidentified-IP fails in 15 min), stripped member `role` from `/auth/login` (`getLoginMembers()`), bound `setupInitialPinAction` to `getSessionMember()`, added `/auth/set-pin` enforced across authenticated routes, revoked active `Session` rows on `adminResetMemberPinAction` with a copyable reset link, gated `"admin-marc-login"` strictly to `NODE_ENV === "development"`, deleted legacy `"admin-marc-login"` invite hashes in SQL migration, and switched `prisma/seed.ts` to random one-time tokens outside development.
  - **Tiered Feedback & Magic-Byte Validation:** Kept anonymous login-page feedback with screenshots enabled under tight IP limits (`3/hr` IP / `10/hr` unidentified, `<= 2 MB`) vs. authenticated limits (`15/hr` member, `<= 5 MB`), enforced strict magic-byte validation (`src/lib/imageValidation.ts`), and added visitor context + in-flight close guards in `FeedbackWidget`.
  - **Post-Auth Quotas & Edge Guidance:** Enforced `quiz_member` (`10/hr`) + `50` active `OPEN` quiz cap, `guest_member` (`15/hr`) + `10` guests/team cap, shared `15/hr` `flyer_member` quota, and documented Dokploy Traefik / Cloudflare edge rate-limiting in `DEPLOYMENT.md`.

### #C.5 Server Action & Route Handler Authorization Hardening

- **Original Backlog Item:** Part 2, Section C, Item 5 (`#C.5`)
- **Status:** Completed in `v2.10.0` (finalizing earlier `v2.6.2` and `v2.7.0` remediations)
- **Source Intake:** [`docs/superpowers/feedback/inbox/2026-11-22-authorization-and-role-guard-audit.md`](inbox/2026-11-22-authorization-and-role-guard-audit.md)
- **Changes Delivered:**
  - Refactored `createQuizAction` (`src/actions/quizActions.ts` & `src/components/QuizEntryForm.tsx`) to derive `createdById` strictly from `getSessionMember()`.
  - Added `401 Unauthorized` session verification (`getSessionMember()`, checked before `501` capability flags) to `POST /api/quizzes/upload-flyer` and `POST /api/quizzes/extract`, synced `docs/api/openapi.yaml`, and enforced per-endpoint contract assertions in `tests/api/openapi-sync.test.ts`.
