# Feedback Intake: Availability, Anti-Abuse & PIN Hardening

- **Date:** 2026-12-06
- **Source:** Security & threat-model discussion
- **Reporter:** Marc
- **Status:** Triaged into [`docs/roadmap.md`](../../roadmap.md) (`#C.6 Availability, PIN Brute-Force & Anti-Abuse Hardening` at Rank 1, with cross-links to `#C.5`, `#C.1`, and `#E.2`)

---

## Threat Model & Core Concern

Because **be-quiz** is a lightweight ~10-member team coordination app with no sensitive PII or financial secrets, **confidentiality is low risk**, whereas **availability, vandalism, and resource exhaustion are the primary risks**:

- If a malicious actor gains access (made easy by unthrottled 4-digit PINs) or abuses unauthenticated endpoints, they can render the app unusable by flooding thousands of quizzes, members, RSVPs, or uploaded files, exhausting VPS disk (`uploads_data`), PostgreSQL storage, or AI Vision API quotas.
- Automated backups (`#E.2`) provide post-incident recovery, but **preventive guardrails** are needed so trivial automation cannot break or flood the app in the first place.

---

## Observed Gaps & Attack Vectors

### 1. Authentication & 4-Digit PIN Surface

1. **No Brute-Force Protection on `loginWithPinAction` (`src/actions/authActions.ts`):**
   - A 4-digit PIN has only 10,000 combinations (`0000–9999`), with no rate limit, exponential backoff, or temporary lockout.
   - An automated script can exhaust all 10,000 PINs for a targeted account in a few minutes over HTTP.
2. **Public Exposure of Member Roles on `/auth/login` (`src/app/auth/login/page.tsx`):**
   - The unauthenticated login page embeds every member's `id`, `name`, `role`, and `hasPin` status, allowing an attacker to immediately target an `ADMIN` account ID.
3. **Unauthenticated PIN Claim via `setupInitialPinAction` (`src/actions/authActions.ts`):**
   - Anyone knowing a `memberId` where `pinHash === null` (newly added member or after `adminResetMemberPinAction`) can call `setupInitialPinAction(memberId, pin)` from `/auth/login` and receive a valid session cookie without holding the invite token.
4. **Ungated Dev Master Token (`src/app/auth/join/route.ts`):**
   - `const isDevMasterToken = token === "admin-marc-login"` is not gated by `process.env.NODE_ENV !== "production"`. If a seeded invite record exists in a production database, that token remains reusable indefinitely.

### 2. Unauthenticated Disk & API Exhaustion

1. **Unauthenticated Flyer Upload & AI Vision Routes (already tracked in `#C.5`):**
   - `POST /api/quizzes/upload-flyer` and `POST /api/quizzes/extract` do not verify `getSessionMember()`, allowing anonymous clients to upload up to 4 MB files repeatedly or trigger billable Gemini/OpenAI Vision calls.
2. **Unthrottled Anonymous Feedback Uploads (`submitFeedbackAction` in `src/actions/feedbackActions.ts`):**
   - Public bug reporting accepts up to 5 MB screenshots and inserts DB + disk rows with no rate limit or per-IP quota.

### 3. Post-Auth Blast Radius (Compromised `USER` or `ADMIN` Session)

1. **Unlimited Quiz & Guest Creation:**
   - Any authenticated `USER` can call `createQuizAction` (which also still accepts a client-supplied `creatorId` per `#C.5`) or `addGuestAction` in a loop with no per-user rate limit or active-item cap, flooding the dashboard and database.
2. **Compromised `ADMIN` Account:**
   - Can add unlimited members (`adminAddMemberAction`), cancel quizzes (`adminCancelQuizAction`), or reset other members' PINs.

---

## Proposed Preventive Layers (To Triage)

1. **PIN & Auth Hardening:**
   - Add per-member and/or per-IP rate limiting and temporary lockout on `loginWithPinAction` (e.g., 5 failed attempts → 15-minute cooldown or admin PIN reset).
   - Require a valid invite token (or admin-issued one-time setup proof) in `setupInitialPinAction` rather than trusting `pinHash === null` alone.
   - Omit `role` from the unauthenticated `/auth/login` payload (`LoginPinClient` does not need to expose which accounts are `ADMIN`).
   - Restrict or remove `isDevMasterToken` (`"admin-marc-login"`) so it can never bypass single-use invite checks in production (`NODE_ENV === "production"`).
2. **Close Unauthenticated Resource Endpoints:**
   - Complete `#C.5` (session guard on `/api/quizzes/upload-flyer`, `/api/quizzes/extract`, and server-derived `creatorId` in `createQuizAction`).
   - Add rate limiting (and/or session requirement for screenshot uploads, or IP throttling) on `submitFeedbackAction`.
3. **Application-Level Sanity Quotas & Blast-Radius Caps:**
   - Enforce reasonable caps (e.g., max open future quizzes or creation rate limit per member, max guests per team) to prevent automated 1,000-row floods even with a valid cookie.
   - Keep `#E.2` (automated off-box PostgreSQL + `/uploads` backups) as the recovery safety net.
4. **Infrastructure / Edge Rate Limiting (Dokploy / Traefik / Cloudflare):**
   - Configure reverse-proxy rate limiting in front of Next.js for `/auth/*` and `/api/*` endpoints to drop high-frequency automated requests before they reach Node.js or PostgreSQL.

---

## Related Roadmap Items

- `#C.5` Server Action & Route Handler Authorization Hardening (`docs/roadmap.md`)
- `#C.1` Secure PIN Storage Upgrade & Seamless Migration (`docs/roadmap.md`)
- `#E.2` Automated PostgreSQL & Uploads Backup (+ Restore Verification) (`docs/roadmap.md`)
