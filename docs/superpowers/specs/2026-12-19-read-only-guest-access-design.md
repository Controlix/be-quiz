# Design Specification: Read-Only Guest / Explorer Access (`#C.7`)

**Date:** 2026-12-19  
**Roadmap Item:** `#C.7` (`docs/roadmap.md`)  
**Topic:** Access Control, Member Management & Read-Only Guest Onboarding  
**Status:** Implemented (Reviewed — Ready for Merge)

---

## 1. Intent & Why

Team coordinators want to let friends, prospective players, or outsiders explore the live **be-quiz** application—browsing upcoming and past quizzes, opening flyers, viewing team lineups and ratings, and seeing how the interface works—without being able to create or edit quizzes, RSVP, add players, toggle team registration/payments, rate quizzes, or access admin pages.

Because read-only guests must also be easy to remove once they have looked around, guest accounts must never accumulate `Restrict` foreign-key references (`Quiz`, `Team`, `Rsvp`), allowing clean one-click deletion from `/admin/members`.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals

- **Role-Based Read-Only Guests (`Role.GUEST`):** Introduce a dedicated `GUEST` role alongside `USER` and `ADMIN`.
- **Standard Invite + PIN Onboarding:** Let admins add guests in `/admin/members`, generating a single-use `/auth/join?token=...` invite link leading to `/auth/set-pin` (4-digit PIN) and subsequent sign-in via `/auth/login`.
- **Full-Option Disabled UI:** Keep interactive write controls visible in the UI (`+ Nieuwe Quiz`, `Ik doe mee` / `Kan niet`, `+ Gast toevoegen`, `✏️ Bewerken`, team registration/payment toggles, outreach buttons, and post-quiz rating stars) in a clearly labeled `disabled` state alongside a `"Gastmodus (alleen-lezen)"` banner so guests can see everything a regular player sees.
- **Defense-in-Depth Server Blocking:** Reject `GUEST` sessions on every mutating Server Action, domain service boundary, flyer upload/extraction API route (`403 Forbidden`), and write/admin RSC route (`/quizzes/new`, `/quizzes/[id]/edit`, `/admin/*`).
- **Clean Guest Lifecycle Management:** Allow admins in `/admin/members` to view a dedicated **Gasten** section, reset a guest's PIN, promote a `GUEST` to `USER` (if they join the team), or permanently delete a `GUEST` account.

### Non-Goals

- **Unauthenticated Public Share Links (`#A.2`):** This spec covers invited, PIN-authenticated guest accounts, not anonymous shareable preview URLs.
- **Sandbox / Mocked Demo Data:** Guests browse the real database quizzes and lineups in read-only mode rather than an isolated fake dataset.
- **Granular Permission Matrices:** No per-user feature toggles or database permission tables (`ADR 0008`).

### Anti-Goals

- **False Lock Messages:** Guests must see a read-only guest explanation—never `"Quiz gestart — opstelling definitief"`—when viewing quizzes.
- **Lineup Enrollment Leakage & `Restrict` FK Poisoning:** `GUEST` accounts must never appear in the admin `+ Teamlid toevoegen` (`EnrollMemberDialog`) list and must be rejected if targeted by `adminOverrideAttend` / `adminOverrideDecline`.
- **Orphaned / Undeletable Guests:** Existing `USER` or `ADMIN` accounts with historical `Quiz`, `Team`, or `Rsvp` records must not be demoted into `GUEST`.

---

## 3. Considered Approaches

1. **Approach 1: Extend `Role` Enum with `GUEST` + Shared Guard Helpers _(Selected)_**
   - Add `GUEST` to `enum Role` (`USER`, `ADMIN`, `GUEST`) in `prisma/schema.prisma`.
   - Centralize write checks in `src/lib/auth.ts` (`isGuestRole(role)`, `canMutateRole(role)`, `requireWriteMemberSession()`).
   - Pass `isReadOnly={isGuestRole(currentMember.role)}` to dashboard and quiz detail components.
   - Manage guests in a dedicated **Gasten** card in `/admin/members`.
   - _Trade-off:_ Requires a small Postgres enum migration and a targeted amendment to `ADR 0008`, while preserving a single `Member`/`Invite`/`Session` model with zero duplicated auth flows and zero impossible states.
2. **Approach 2: Boolean `isReadOnly` Flag on `Member`**
   - Keep `Role { USER, ADMIN }` and add `isReadOnly Boolean @default(false)` on `Member`.
   - _Trade-off:_ Avoids an enum migration, but creates invalid combinations (`role: ADMIN` + `isReadOnly: true`) and fragments authorization checks across two columns.
3. **Approach 3: Separate `GuestAccount` & `GuestSession` Tables**
   - Build parallel guest auth tables outside `Member`.
   - _Trade-off:_ Leaves `Member` untouched, but duplicates `/auth/join`, `/auth/set-pin`, `/auth/login`, `Session`, and `RateLimiterPrisma` PIN cooldowns, and complicates promoting a guest to `USER`.

---

## 4. Architecture & Detailed Design

### 4.1 Database Schema (`prisma/schema.prisma`) & Migration

- Extend `Role`:
  ```prisma
  enum Role {
    USER
    ADMIN
    GUEST
  }
  ```
- Create a versioned Prisma migration (`ALTER TYPE "Role" ADD VALUE 'GUEST';`) per `ADR 0009`.
- No new tables or foreign keys are needed. Because `GUEST` accounts are blocked from creating quizzes, registering/paying for teams, RSVPing, overriding, or inviting lineup guests, they only ever hold `Invite` (`Cascade`), `Session` (`Cascade`), and optional `Feedback` (`SetNull`).

### 4.2 Auth & Authorization Layer (`src/lib/auth.ts` & `src/lib/writeSession.ts`)

- Add pure role helpers in `src/lib/auth.ts` (used directly in production `src/` files to satisfy `knip:prod`):
  - `export const READ_ONLY_GUEST_ERROR = "Alleen-lezen gasttoegang: wijzigingen zijn niet toegestaan.";`
  - `export function isGuestRole(role: Role): boolean` (`role === "GUEST"`) — used by `requireWriteMemberSession` and RSC pages (`quizzes/page.tsx`, `quizzes/[id]/page.tsx`, `quizzes/new/page.tsx`).
  - `export function canMutateRole(role: Role): boolean` (`role === "USER" || role === "ADMIN"`) — used by `requireWriteMemberSession` and service checks.
- Place `requireWriteMemberSession(unauthError = "Niet ingelogd"): Promise<{ ok: true; member: Member } | { ok: false; error: string }>` in `src/lib/writeSession.ts` importing `getSessionMember` from `@/lib/auth` (keeping cross-module ESM spies on `getSessionMember` intact across existing action test suites):
  - Calls `getSessionMember()`.
  - If missing: returns `{ ok: false, error: unauthError }` (preserving `"Niet ingelogd."` on `createQuizAction` and `"Niet ingelogd"` on existing actions so existing test contracts remain intact).
  - If `isGuestRole(member.role)`: returns `{ ok: false, error: READ_ONLY_GUEST_ERROR }`.
  - Otherwise returns `{ ok: true, member }`.
- Keep `getSessionMember()` and `requireAdminSession()` (`role === "ADMIN"`) unchanged so existing admin checks automatically reject `GUEST`.

### 4.3 Server Action, Domain Service & API Route Enforcement

Every mutating entry point must enforce write permission on the server and at domain service boundaries (`docs/architecture/roles-and-permissions.md` §4.3):

- **Server Actions (`src/actions/`):**
  - `quizActions.ts`: `createQuizAction` (pass `"Niet ingelogd."`), `updateQuizDetailsAction` → reject `GUEST` via `requireWriteMemberSession()`.
  - `rsvpActions.ts`: `updateRsvpAction` (`joinQuizRsvpAction`, `declineQuizRsvpAction`) → reject `GUEST`.
  - `guestActions.ts`: `addGuestAction`, `removeGuestAction` → reject `GUEST`.
  - `registrationActions.ts`: `setRegisteredAction`, `toggleFeePaidAction` → reject `GUEST`.
  - `ratingActions.ts`: `rateQuizAction` → reject `GUEST`.
  - `adminActions.ts` & `reorderActions.ts`: already enforce `role === "ADMIN"`.
  - `authActions.ts`: `loginWithPinAction` and `setupInitialPinAction` remain enabled for `GUEST` so invited guests can set their 4-digit PIN and log in.
  - `feedbackActions.ts`: `submitFeedbackAction` remains available (just as it is for anonymous visitors on `/auth/login`) so guests testing the app can report bugs or questions; `Feedback.memberId` uses `onDelete: SetNull`, keeping guest deletion unobstructed. _(Maker call — see §7)._
- **Domain Service Safeguards (`src/services/` & `src/lib/quizLock.ts`):**
  - Keep `src/lib/quizLock.ts` (`isPersonalRsvpLocked`, `isQuizLockedForUser`) focused strictly on quiz start-time and status locks (`"USER"` and `"GUEST"` share identical time-lock rules; `GUEST` read-only enforcement is handled explicitly via `canMutateRole` / `requireWriteMemberSession` and `isReadOnly` so guests never see misleading `"Quiz gestart"` banners on future quizzes).
  - `rsvpService.ts`: In `adminOverrideAttend` and `adminOverrideDecline`, look up the target `Member` inside the transaction and reject if `target.role === "GUEST"` (`"Gastaccounts kunnen niet ingeschreven worden voor een quiz."`), preventing stale tabs or direct calls from creating `Rsvp` rows (`Restrict` FK) on a `GUEST`.
  - `registrationService.ts` (`registerTeam`) and `paymentService.ts` (`toggleFeePayment`): Reject early if `!canMutateRole(actorRole)` (`throw new Error(READ_ONLY_GUEST_ERROR)`) before `isQuizLockedForUser`.
- **API Route Handlers (`src/app/api/` & `docs/api/openapi.yaml`):**
  - `POST /api/quizzes/upload-flyer`: check `401` (`!sessionMember`), then return `403 Forbidden` (`{ error: READ_ONLY_GUEST_ERROR }`) if `isGuestRole(sessionMember.role)` before parsing or rate-limiting.
  - `POST /api/quizzes/extract`: check `401` (`!sessionMember`), then return `403 Forbidden` (`{ error: READ_ONLY_GUEST_ERROR }`) if `isGuestRole(sessionMember.role)` before the `501` capability check, rate-limiting, or AI calls.
  - `GET /api/quizzes/[id]/calendar.ics`: read-only calendar download remains accessible.
  - Update `docs/api/openapi.yaml` with `"403"` responses on `/api/quizzes/upload-flyer` and `/api/quizzes/extract`, and assert `"403":` in `tests/api/openapi-sync.test.ts`.

### 4.4 RSC Page Guards, `/admin` Hub & Service Filtering

- **`src/app/quizzes/new/page.tsx`:** Keep the `!currentMember` (`/auth/login`) and `!currentMember.pinHash` (`/auth/set-pin`) checks first, then if `isGuestRole(currentMember.role)`, render a clean read-only notice card (`"Alleen-lezen gastmodus"`, explaining guests cannot create quizzes, with a `"Terug naar overzicht"` link to `/quizzes`). _(Maker call — see §7)._
- **`src/app/quizzes/[id]/edit/page.tsx` & `src/app/admin/layout.tsx`:** `edit/page.tsx` redirects non-`ADMIN` sessions (`GUEST` and `USER`) to `/quizzes/${id}`; `/admin/layout.tsx` renders `AdminUnauthorizedDialog` for non-`ADMIN` sessions.
- **`src/app/quizzes/page.tsx` & `src/app/quizzes/[id]/page.tsx`:** Pass `isReadOnly={isGuestRole(currentMember.role)}` to `QuizzesDashboard` and `QuizDetailClient`.
- **`src/app/admin/page.tsx`:** Exclude `GUEST` accounts from the `{totalMembers} leden` counter (`where: { role: { in: ["USER", "ADMIN"] } }`), optionally showing guest count separately (`guestCount > 0 ? ...`). _(Maker call — see §7)._
- **`src/services/memberService.ts`:**
  - `getAllMembers()`: filter `where: { role: { in: ["USER", "ADMIN"] } }` so `GUEST` accounts never appear in `EnrollMemberDialog` (`+ Teamlid toevoegen`).
  - `getLoginMembers()`: keeps returning `{ id, name, hasPin }` strictly omitting `role` / `isGuest` per `ADR 0013` Invariant 3 and `tests/integration/authHardening.test.ts`. _(Maker call — see §7)._

### 4.5 Member & Guest Management (`/admin/members`)

- **`src/services/memberService.ts`:**
  - Add `createMemberWithInvite(rawName: string, role: "USER" | "GUEST", rawTokenHash: string)` running inside `prisma.$transaction`: trims and validates non-empty `name`, rejects any role other than `"USER" | "GUEST"`, creates the `Member` and `Invite` atomically, and returns the created `Member`.
  - Update `updateMemberRole(targetMemberId, newRole: "USER" | "ADMIN", actorId)`: allow promoting `GUEST` → `USER` (or `USER` ↔ `ADMIN` with existing self/last-admin guards); forbid changing any existing `USER` or `ADMIN` into `GUEST` so accounts with historical `Quiz`/`Team`/`Rsvp` rows never become `GUEST`.
  - Add `deleteGuestMember(targetMemberId: string)`: runs inside `prisma.$transaction`, fetches target member (`if (!target) throw new Error("Lid niet gevonden.")`), verifies `target.role === "GUEST"` (`if (target.role !== "GUEST") throw new Error("Alleen gastaccounts kunnen verwijderd worden.")`), defensively verifies zero `Restrict` relations (`quizzesCreated`, `teamsRegistered`, `teamsPaid`, `rsvps`, `overridesGiven`, `guestRsvps`), and deletes the `Member` (cascading `Invite`, `Session`, and `QuizRating`, and setting `Feedback.memberId = null`).
- **`src/actions/adminActions.ts`:**
  - Update `adminAddMemberAction(name: string, role: "USER" | "GUEST" = "USER")` (defaults to `"USER"` for backward compatibility, delegates to `createMemberWithInvite`, validates `role === "USER" || role === "GUEST"`, and revalidates `/admin/members`, `/admin`, and `/auth/login`).
  - Add `adminDeleteGuestAction(memberId: string)` enforcing `requireAdminSession()`, calling `deleteGuestMember`, and revalidating `/admin/members`, `/admin`, and `/auth/login`.
- **`src/components/MemberRosterClient.tsx`:**
  - Derive `admins`, `regularMembers`, and `guests` (`members.filter((m) => m.role === "GUEST")`) purely from the single `members` state array (`Invariant 6`).
  - In the "Nieuwe Vriend Toevoegen" form, provide a clear selector (`Teamlid` vs `Gast (alleen-lezen)`), pass the selected role to `adminAddMemberAction`, update `members` with the returned role only after `{ success: true }`, and surface `{ success: false, error }` via `AlertDialog`.
  - Add a **Gasten (`guests.length`)** card below **Leden** with per-guest actions:
    - `Maak Lid` (promotes `GUEST` → `USER` via a dedicated non-destructive `ConfirmDialog` copy—never reusing the `"degraderen"` / `isDestructive` admin-demotion copy),
    - `Reset PIN` (reuses existing `pinResetMember` flow),
    - `Verwijderen` (opens `ConfirmDialog` with an `isDeletingGuest` in-flight guard resetting in `finally`, awaiting `{ success: true }` from `adminDeleteGuestAction` before removing the guest from `members` and surfacing errors via `AlertDialog`).

### 4.6 Disabled-but-Visible UI (`QuizzesDashboard`, `QuizDetailClient`, `RsvpControl`, `ActionToolbar`, `QuizRatingWidget`)

Keep `isReadOnly` strictly separate from `isLocked` (`quizLock.ts`) so upcoming quizzes never display `"Quiz gestart — opstelling definitief"` to guests. **Precedence rule:** `isReadOnly` controls keep disabled controls visible across read-only surfaces (`QuizzesDashboard`, `RsvpControl`, `ActionToolbar`, `QuizRatingWidget`), while post-start hidden admin/user actions (`✏️ Bewerken`, `+ Gast toevoegen`) follow `!isLockedForUser` (so upcoming quizzes show every `USER` control disabled, and started/cancelled/archived quizzes keep post-start edit/add-guest buttons omitted just as for `USER`). _(Maker call — see §7)._

- **`QuizzesDashboard.tsx`:**
  - Accept `isReadOnly?: boolean`. Render a compact WCAG-AA compliant `"Gastmodus (alleen-lezen)"` banner when `isReadOnly` is true.
  - Keep `+ Nieuwe Quiz` (and empty-state `Eerste Quiz Toevoegen`) visible as a disabled `<button type="button" disabled>` instead of an active `<Link href="/quizzes/new">`.
  - Keep timeline tabs (`In Beraad`, `Gepland`, `Archief`), `QuizCard` navigation, and `Afmelden` active.
- **`QuizDetailClient.tsx`:**
  - Accept `isReadOnly?: boolean`. Render a `"Gastmodus (alleen-lezen)"` notice banner.
  - When `!isLockedForUser`, render `✏️ Bewerken` and `+ Gast toevoegen` visibly with `disabled` (`disabled:cursor-not-allowed disabled:opacity-50`) and guard click handlers against `isReadOnly` so `EditQuizDialog` and `AddGuestDialog` never open.
  - Keep `FlyerLightbox` (`"Bekijk volledige flyer"`) active so guests can inspect uploaded flyers.
- **`RsvpControl.tsx`:**
  - Accept `isReadOnly?: boolean`. Check `isReadOnly` before `isLocked`: when `isReadOnly` is true, render `"Ik doe mee"` and `"Kan niet"` visibly as `<button type="button" disabled>` alongside an inline read-only notice (`"Gastmodus — aanmelden of afmelden is uitgeschakeld"`).
- **`ActionToolbar.tsx`:**
  - Accept `isReadOnly?: boolean`.
  - **HTML disabled element requirement:** Because HTML `<a disabled>` does not block navigation, render `"Schrijf Ploeg In (Open Link)"`, `"Schrijf Ploeg In (Open Mail)"`, and `"Deel via WhatsApp"` as `<button type="button" disabled>` (with `disabled:cursor-not-allowed disabled:opacity-50`) whenever `isReadOnly` is true.
  - Also render `"Ingeschreven? Bevestig registratie"` / `"Inschrijving heropenen"`, `"Kopieer mailtekst"`, and the `"Inschrijfgeld / Betaald"` payment tile as `<button type="button" disabled>` whenever `isReadOnly` is true—**taking precedence over `isLocked`** so `RegistrationActionLinks` (including `Inschrijfinstructies` when present) and disabled registration/payment controls remain visible on all quizzes for guests.
  - Keep read-only calendar tools (`"Google Agenda"` and `".ics Bestand"`) as active links.
- **`QuizRatingWidget.tsx`:**
  - Accept `isReadOnly?: boolean`. On concluded non-cancelled quizzes, check `if (!isEligible && !isReadOnly)` so guests do not collapse into the summary-only box; instead render the `"Hoe was deze quiz?"` card with the 5 star buttons as `disabled` (`aria-checked={false}`, no `"Jouw stem"` badge), `"Gastmodus — beoordelen is uitgeschakeld"` helper copy, and the team average footer (`Teamscore: ★ ...` or `"Nog geen beoordelingen"`).

---

## 5. ADR Compliance Check

- **ADR 0001 (Next.js App Router & Server Actions):** Compliant — Server Actions and Route Handlers enforce authorization at the server boundary.
- **ADR 0002 (Decouple Core from Auxiliary Integrations):** Compliant — read-only role enforcement lives in core auth/actions/UI without coupling auxiliary modules (`vision`, `calendar`, `sharing`).
- **ADR 0003 (Single Source of Truth for Client State):** Compliant — `MemberRosterClient` derives `guests` purely from `members`; `QuizDetailClient` derives read-only states from `isReadOnly`.
- **ADR 0008 (Role-Based Authorization over Granular Permissions):** **Amendment Required.** `ADR 0008` currently documents a two-value `Role { USER, ADMIN }` enum. Extending `Role` with `GUEST` (`GUEST` < `USER` < `ADMIN`) preserves coarse RBAC with zero permission join tables or capability bitmasks, matching `ADR 0008`'s core decision. During implementation/closeout, **amend `ADR 0008`** and update `docs/architecture/roles-and-permissions.md` to document the 3-role hierarchy (`GUEST`, `USER`, `ADMIN`) and `requireWriteMemberSession()`. No new ADR is triggered (no new runtime dependency/backing store, and extending Option 3 from 2 to 3 coarse roles is captured cleanly by amending `ADR 0008`).
- **ADR 0009 (Versioned Prisma Migrate Workflow):** Compliant — `Role.GUEST` is added via a checked-in SQL migration under `prisma/migrations/`.
- **ADR 0011 (Testing Strategy and Scope Boundaries):** Compliant — Node-based Vitest service/action/contract tests (`renderToStaticMarkup` for UI) plus Playwright E2E coverage for SSR page guards and axe accessibility.
- **ADR 0013 (Rate-Limiting & PIN Abuse Architecture):** Compliant — `GUEST` accounts participate in `/auth/set-pin` and `pin_member`/`pin_ip` cooldowns, and `getLoginMembers()` continues omitting `role` on `/auth/login`.

---

## 6. Testing & Verification Strategy

- **Unit & Auth Guard Tests (`tests/lib/auth.test.ts` or dedicated suite):** Verify `isGuestRole`, `canMutateRole`, and `requireWriteMemberSession` allow `USER`/`ADMIN` and reject `GUEST` (`READ_ONLY_GUEST_ERROR`) and unauthenticated sessions (preserving custom `unauthError`).
- **Server Action & Service Boundary Tests:**
  - Verify `createQuizAction`, `updateQuizDetailsAction`, `joinQuizRsvpAction`, `declineQuizRsvpAction`, `addGuestAction`, `removeGuestAction`, `setRegisteredAction`, `toggleFeePaidAction`, and `rateQuizAction` all return `{ success: false }` for `GUEST` without mutating DB state (and preserve existing `"Niet ingelogd"` / `"Niet ingelogd."` unauthenticated strings).
  - Verify `rsvpService` (`adminOverrideAttend`, `adminOverrideDecline`) rejects `GUEST` targets, and `registrationService.registerTeam` / `paymentService.toggleFeePayment` reject `GUEST` `actorRole`.
  - Verify `setupInitialPinAction` and `loginWithPinAction` succeed for `GUEST`.
- **API Route & OpenAPI Contract Tests (`tests/api/`):**
  - Update `tests/api/openapi-sync.test.ts` to assert `"403":` on `/api/quizzes/upload-flyer` and `/api/quizzes/extract`.
  - Verify in `tests/api/upload-flyer.test.ts` and `tests/api/extract.test.ts` that `GUEST` sessions return `403` (enforcing `401` → `403` → `501` / rate-limit order).
- **Member & Guest Lifecycle Tests (`memberService` & `adminActions`):**
  - Verify `getAllMembers()` excludes `GUEST` and `getLoginMembers()` preserves `{ id, name, hasPin }` without `role`.
  - Verify `adminAddMemberAction(name, "GUEST")` validates non-empty names, creates a `GUEST` invite, and rejects `"ADMIN"`; `updateMemberRole` allows `GUEST` → `USER` (and rejects `USER`/`ADMIN` → `GUEST`); `adminDeleteGuestAction` cleanly deletes `GUEST` (cascading `Invite`/`Session`) while rejecting non-`GUEST` or constrained targets.
- **Component Markup Tests (`renderToStaticMarkup`, Vitest `environment: "node"`):**
  - Verify `QuizzesDashboard`, `QuizDetailClient`, `RsvpControl`, `ActionToolbar` (`<button disabled>` instead of `<a>` for outreach/registration links, plus `isReadOnly` precedence over `isLocked`), `QuizRatingWidget` (5 disabled star buttons on concluded quizzes), and `MemberRosterClient` (role selector, **Gasten** card, non-destructive `GUEST` → `USER` `ConfirmDialog`, delete `ConfirmDialog` with `isDeletingGuest` in-flight guard, and `AlertDialog` error handling).
- **Playwright E2E & Accessibility (`tests/e2e-browser/`):**
  - Verify `GUEST` SSR route guards (`/quizzes/new` read-only card, `/quizzes/[id]/edit` redirect, `/admin` `AdminUnauthorizedDialog`) and run `@axe-core/playwright` WCAG 2.0/2.1 AA contrast & overflow checks on `/quizzes` and `/quizzes/[id]` in guest mode.
- **Quality Gates:** `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).

---

## 7. Maker Calls & Items Left to the Builder

### Calls Made During Spec Review (Check While Reading)

1. **No `isGuest` badge on `/auth/login`:** Kept `getLoginMembers()` strictly returning `{ id, name, hasPin }` (omitting `role`/`isGuest`) to stay 100% aligned with `ADR 0013` Invariant 3 and avoid leaking account types on the public login screen.
2. **Feedback stays enabled for guests:** Left `FeedbackWidget` / `submitFeedbackAction` working for `GUEST` (anonymous visitors already have feedback access, `Feedback.memberId` uses `onDelete: SetNull` so guest deletion stays clean, and guests testing the app can report bugs/questions).
3. **`/quizzes/new` notice card & `/admin` count:** On `/quizzes/new`, show a clean read-only notice card (`"Terug naar overzicht"`) rather than a silent redirect; on `/admin`, exclude `GUEST` from the `"leden"` count.
4. **Precedence on past vs. upcoming quizzes:** On upcoming quizzes, `GUEST` sees all `USER` actions visibly disabled (`+ Nieuwe Quiz`, `Ik doe mee`/`Kan niet`, `+ Gast toevoegen`, `✏️ Bewerken`, `ActionToolbar` buttons); on past/started quizzes, post-start edit/add-guest buttons stay omitted just as for `USER`, while `RsvpControl`, `ActionToolbar` (including `Inschrijfinstructies`), and `QuizRatingWidget` show their disabled guest controls.

### Left to the Builder / Implementation Plan

- Exact Tailwind class styling for the `"Gastmodus (alleen-lezen)"` banners, disabled button states, and **Gasten** card in `/admin/members` (maintaining WCAG 2 AA `4.5:1` contrast).
- Exact copy refinements in Dutch matching the existing app tone.
- Organizing task sequence, Prisma migration generation, and test fixture setup in the implementation plan (`writing-plans`).
