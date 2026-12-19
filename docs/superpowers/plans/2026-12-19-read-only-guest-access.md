# Read-Only Guest / Explorer Access (`#C.7`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable admins to invite, manage, promote, and cleanly delete read-only `GUEST` accounts that can sign in with a 4-digit PIN and explore the live app with mutating controls visibly disabled in the UI and strictly blocked on the server.

**Architecture:** Extend Prisma's `Role` enum with `GUEST`, add `isGuestRole` / `canMutateRole` / `READ_ONLY_GUEST_ERROR` in `src/lib/auth.ts` and `requireWriteMemberSession` in `src/lib/writeSession.ts` (preserving cross-module `getSessionMember` mocking across existing ESM test suites), enforce `GUEST` blocking across all mutating Server Actions, domain services (`rsvpService`, `registrationService`, `paymentService`), flyer API routes (`403`), and `/quizzes/new`, and propagate `isReadOnly` to dashboard and quiz detail components while keeping `isLocked` separate. Manage guests in a dedicated **Gasten** card in `/admin/members` backed by atomic Prisma transactions.

**Tech Stack:** Next.js 16 (App Router, RSC, Server Actions), React 19, TypeScript (`strict: true`, `noUnusedLocals: true`), PostgreSQL + Prisma 6 (`prisma migrate`), Tailwind CSS v4, Vitest (`environment: "node"`, `renderToStaticMarkup`), Playwright + `@axe-core/playwright`.

**Spec:** [`docs/superpowers/specs/2026-12-19-read-only-guest-access-design.md`](../specs/2026-12-19-read-only-guest-access-design.md)

## Global Constraints

- Vitest runs strictly in `environment: "node"` (`vitest.config.ts`) — verify UI markup using `renderToStaticMarkup` (`react-dom/server`), never `jsdom`, `@testing-library/react`, or `fs.readFileSync` source-scraping.
- Preserve existing unauthenticated error strings (`"Niet ingelogd."` in `createQuizAction`, `"Niet ingelogd"` in `rsvpActions`, `guestActions`, `registrationActions`, `ratingActions`, `updateQuizDetailsAction`) so existing test suites do not regress.
- Keep `revalidatePath` calls inside dedicated inner `try { ... } catch {}` blocks in Server Actions (`Non-Fatal Cache Revalidation Isolation`).
- Every UI component tracking an async submission flag (`isDeletingGuest`, `isSubmittingRole`, `loading`) must reset it in `finally`, disable confirmation controls while in-flight, and await `{ success: true }` before mutating client state.
- Keep `getLoginMembers()` returning strictly `{ id, name, hasPin }` (no `role` or `isGuest` exposure on `/auth/login`, per `ADR 0013` Invariant 3).
- Keep all new exported helpers imported in `src/` (avoid test-only production exports that fail `npm run knip:prod`).
- All modified UI banners and disabled controls must meet WCAG 2.0/2.1 AA contrast (`4.5:1`, e.g. `text-red-700` instead of `text-red-600`) and zero horizontal overflow across 4 Playwright viewports.

## Review Focus

1. **`Restrict` FK poisoning via admin overrides:** If an admin calls `adminOverrideAttend` or `adminOverrideDecline` targeting a `GUEST` (via stale tab or direct call), `Rsvp` rows (`onDelete: Restrict`) would block `deleteGuestMember`. Pin with `rsvpService` unit/integration tests rejecting `GUEST` targets in Task 2.
2. **HTML `<a disabled>` illusion in `ActionToolbar`:** Setting `disabled` on `<a>` tags for registration URLs, `mailto:`, or WhatsApp does not prevent browser navigation. Pin with `renderToStaticMarkup` tests verifying `<button ... disabled` and zero `href={registrationUrl}` / `mailto:` / `wa.me` links under `isReadOnly` in Task 5.
3. **`isReadOnly` vs. `isLocked` precedence on past quizzes:** Guests browsing concluded/started quizzes must not see `"Quiz gestart — opstelling definitief"` in `RsvpControl` or lose disabled rating stars in `QuizRatingWidget` (`!isEligible`). Pin with `renderToStaticMarkup` tests on concluded/started quizzes in Task 5 and Task 6 (`QuizDetailClient` started/concluded case).
4. **Non-destructive `GUEST` → `USER` promotion & failed delete/add alerts in `MemberRosterClient`:** Promoting a `GUEST` to `USER` must not show the red `"degraderen"` admin-demotion copy, and `adminDeleteGuestAction` must disable `ConfirmDialog` via `isDeletingGuest` and show `AlertDialog` on error without mutating state. Pin via explicit unexported test props on `MemberRosterClient` in Task 4.
5. **OpenAPI & `401` → `403` → `501` flyer route ordering:** `POST /api/quizzes/extract` and `POST /api/quizzes/upload-flyer` must return `403` for `GUEST` before `501` capability checks or `consumeRateLimit`, matching `docs/api/openapi.yaml`. Pin in Task 3.

---

### Task 1: Prisma `Role.GUEST` Enum Migration & Auth Guard Helpers

**Files:**

- Modify: `prisma/schema.prisma:11-14`
- Create: `prisma/migrations/20261219000000_add_guest_role/migration.sql`
- Modify: `src/lib/auth.ts:1-125`
- Create: `src/lib/writeSession.ts`
- Modify (TypeScript `Role` compatibility): `tests/integration/authHardening.test.ts:75`, `tests/integration/antiAbuseQuotas.test.ts:9,329`, `tests/actions/quizLockEnforcement.test.ts:19-20`, `tests/actions/guestActions.test.ts:11-13`, `tests/actions/editQuizDetailsAction.test.ts:13-14`
- Create: `tests/lib/authGuestRole.test.ts`

**Interfaces:**

- Consumes: `prisma` (`@/lib/db`), `getSessionMember()` (`src/lib/auth.ts`), `Role` (`@prisma/client`).
- Produces:
  - `Role.GUEST` in `@prisma/client`
  - `READ_ONLY_GUEST_ERROR: string` (`src/lib/auth.ts`)
  - `isGuestRole(role: Role): boolean` (`src/lib/auth.ts`)
  - `canMutateRole(role: Role): boolean` (`src/lib/auth.ts`)
  - `requireWriteMemberSession(unauthError?: string): Promise<{ ok: true; member: Member } | { ok: false; error: string }>` (`src/lib/writeSession.ts`)

- [x] **Step 1: Update `prisma/schema.prisma` and create the versioned SQL migration**

Update `enum Role` in `prisma/schema.prisma:11-14` to add `GUEST`, create `prisma/migrations/20261219000000_add_guest_role/migration.sql` with:

```sql
ALTER TYPE "Role" ADD VALUE 'GUEST';
```

Run `npx prisma generate` (and `npx prisma migrate deploy` against the local test DB if running, or verify via Vitest `globalSetup`).

- [x] **Step 2: Update narrow `"USER" | "ADMIN"` test variable annotations to `Role` / `"USER" | "ADMIN" | "GUEST"`**

Update `tests/integration/authHardening.test.ts:75`, `tests/integration/antiAbuseQuotas.test.ts:9,329`, `tests/actions/quizLockEnforcement.test.ts:19-20`, `tests/actions/guestActions.test.ts:11-13`, and `tests/actions/editQuizDetailsAction.test.ts:13-14` to use `Role` from `@prisma/client` (or `"USER" | "ADMIN" | "GUEST"` where `createTestMember` needs it) so `tsc --noEmit` stays clean.

- [x] **Step 3: Write the failing unit tests in `tests/lib/authGuestRole.test.ts`**

```ts
import { describe, it, expect, vi, afterEach } from "vitest";
import * as auth from "@/lib/auth";
import { isGuestRole, canMutateRole, READ_ONLY_GUEST_ERROR } from "@/lib/auth";
import { requireWriteMemberSession } from "@/lib/writeSession";

describe("auth guest role helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("identifies GUEST role and blocks mutation capability", () => {
    expect(isGuestRole("GUEST")).toBe(true);
    expect(isGuestRole("USER")).toBe(false);
    expect(isGuestRole("ADMIN")).toBe(false);

    expect(canMutateRole("GUEST")).toBe(false);
    expect(canMutateRole("USER")).toBe(true);
    expect(canMutateRole("ADMIN")).toBe(true);
  });

  it("returns unauthenticated error when session is missing", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(null);
    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: false,
      error: "Niet ingelogd",
    });
    await expect(requireWriteMemberSession("Niet ingelogd.")).resolves.toEqual({
      ok: false,
      error: "Niet ingelogd.",
    });
  });

  it("rejects GUEST session with READ_ONLY_GUEST_ERROR", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "guest-1",
      name: "Gast",
      role: "GUEST",
    } as never);

    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: false,
      error: READ_ONLY_GUEST_ERROR,
    });
  });

  it("allows USER and ADMIN sessions", async () => {
    const member = { id: "user-1", name: "Sarah", role: "USER" } as never;
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(member);

    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: true,
      member,
    });
  });
});
```

- [x] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/lib/authGuestRole.test.ts`
Expected: FAIL (`@/lib/writeSession` and `isGuestRole` / `canMutateRole` not found).

- [x] **Step 5: Implement `READ_ONLY_GUEST_ERROR`, `isGuestRole`, `canMutateRole` in `src/lib/auth.ts` and `requireWriteMemberSession` in `src/lib/writeSession.ts`**

- In `src/lib/auth.ts`: import `Role` from `@prisma/client`; export `READ_ONLY_GUEST_ERROR = "Alleen-lezen gasttoegang: wijzigingen zijn niet toegestaan."`, `isGuestRole(role: Role): boolean`, and `canMutateRole(role: Role): boolean`.
- In `src/lib/writeSession.ts`: import `type { Member }` from `@prisma/client` and `{ getSessionMember, isGuestRole, READ_ONLY_GUEST_ERROR }` from `@/lib/auth`. Export `requireWriteMemberSession(unauthError = "Niet ingelogd"): Promise<{ ok: true; member: Member } | { ok: false; error: string }>` calling `getSessionMember()`. Because `requireWriteMemberSession` calls `getSessionMember` across module boundaries, existing `vi.spyOn(auth, "getSessionMember")` and `vi.mock("@/lib/auth", ...)` suites intercept it cleanly.

- [x] **Step 6: Run tests and typecheck to verify they pass**

Run: `npx vitest run tests/lib/authGuestRole.test.ts && npm run typecheck`
Expected: PASS

- [x] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20261219000000_add_guest_role/migration.sql src/lib/auth.ts src/lib/writeSession.ts tests/lib/authGuestRole.test.ts tests/integration/authHardening.test.ts tests/integration/antiAbuseQuotas.test.ts tests/actions/quizLockEnforcement.test.ts tests/actions/guestActions.test.ts tests/actions/editQuizDetailsAction.test.ts
git commit -m "feat(auth): add GUEST role enum and write-session guards"
```

---

### Task 2: Domain Service Safeguards (`memberService`, `rsvpService`, `registrationService`, `paymentService`)

**Files:**

- Modify: `src/services/memberService.ts:1-73`
- Modify: `src/services/rsvpService.ts:78-184`
- Modify: `src/services/registrationService.ts:1-39`
- Modify: `src/services/paymentService.ts:40-66`
- Modify: `tests/services/memberService.test.ts`
- Create: `tests/services/guestServiceGuards.test.ts`

**Interfaces:**

- Consumes: `canMutateRole`, `READ_ONLY_GUEST_ERROR` (`src/lib/auth.ts`), `prisma` (`@/lib/db`).
- Produces:
  - `getAllMembers()` filtering `role: { in: ["USER", "ADMIN"] }`
  - `createMemberWithInvite(rawName: string, role: "USER" | "GUEST", tokenHash: string): Promise<Member>`
  - `updateMemberRole(targetMemberId: string, newRole: "USER" | "ADMIN", actorId: string): Promise<Member>` (allows `GUEST -> USER` and `USER <-> ADMIN`; forbids demoting `USER`/`ADMIN` to `GUEST`)
  - `deleteGuestMember(targetMemberId: string): Promise<void>`
  - `adminOverrideDecline` & `adminOverrideAttend` rejecting `GUEST` targets (`"Gastaccounts kunnen niet ingeschreven worden voor een quiz."`)
  - `registerTeam` & `toggleFeePayment` rejecting `GUEST` `actorRole` (`READ_ONLY_GUEST_ERROR`)

- [x] **Step 1: Write failing tests in `tests/services/memberService.test.ts` and `tests/services/guestServiceGuards.test.ts`**

In `tests/services/memberService.test.ts`:

- `getAllMembers()` excludes `GUEST` members (`role: "GUEST"` created in test must not appear in returned array).
- `getLoginMembers()` returns `{ id, name, hasPin }` for `GUEST` without `role` or `isGuest`.
- `createMemberWithInvite("  Anna Gast  ", "GUEST", tokenHash)` trims name, creates `Member` (`role: "GUEST"`) and `Invite` atomically, and rejects whitespace-only names (`"Naam is verplicht."`).
- `updateMemberRole(guest.id, "USER", admin.id)` promotes `GUEST` → `USER` (even when `admin` is the only admin in the test or without triggering sole-admin errors).
- `deleteGuestMember(guest.id)` deletes `GUEST` along with cascaded `Invite` & `Session` and nulls `Feedback.memberId`; `deleteGuestMember(user.id)` rejects with `"Alleen gastaccounts kunnen verwijderd worden."`; `deleteGuestMember("missing")` rejects with `"Lid niet gevonden."`; `deleteGuestMember` rejects when mocked/existing `Restrict` relation counts (`rsvps`, `quizzesCreated`, etc.) are non-zero.

In `tests/services/guestServiceGuards.test.ts`:

- `adminOverrideAttend(team.id, guest.id, admin.id)` and `adminOverrideDecline(team.id, guest.id, admin.id)` reject with `"Gastaccounts kunnen niet ingeschreven worden voor een quiz."` and create zero `Rsvp` rows (Review Focus #1).
- `registerTeam(team.id, guest.id, "GUEST")` and `toggleFeePayment(team.id, guest.id, "GUEST")` reject with `READ_ONLY_GUEST_ERROR` even on unlocked future quizzes.

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/services/memberService.test.ts tests/services/guestServiceGuards.test.ts`
Expected: FAIL

- [x] **Step 3: Implement service changes**

- `src/services/memberService.ts`:
  - Update `getAllMembers()` query with `where: { role: { in: ["USER", "ADMIN"] } }`.
  - Add `createMemberWithInvite(rawName: string, role: "USER" | "GUEST", tokenHash: string): Promise<Member>`: validate `trimmedName = rawName.trim()` (`if (!trimmedName) throw new Error("Naam is verplicht.")`), validate `role === "USER" || role === "GUEST"` (`if (role !== "USER" && role !== "GUEST") throw new Error("Ongeldige rol.")`), create `member` + `invite` inside `prisma.$transaction`.
  - In `updateMemberRole(targetMemberId, newRole: "USER" | "ADMIN", actorId)`: guard the sole-admin check with `if (newRole === "USER" && target.role === "ADMIN")` so `GUEST -> USER` promotion skips the admin-demotion count query cleanly.
  - Add `deleteGuestMember(targetMemberId: string): Promise<void>` inside `prisma.$transaction`: fetch `target` with `_count` of `quizzesCreated`, `teamsRegistered`, `teamsPaid`, `rsvps`, `overridesGiven`, `guestRsvps`; verify `target` exists (`"Lid niet gevonden."`), `target.role === "GUEST"` (`"Alleen gastaccounts kunnen verwijderd worden."`), and total `_count === 0` (`"Dit account heeft gekoppelde quizgegevens en kan niet worden verwijderd."`); call `tx.member.delete({ where: { id: targetMemberId } })`.
- `src/services/rsvpService.ts`:
  - In `adminOverrideDecline` and `adminOverrideAttend` inside `prisma.$transaction`, fetch `targetMember = await tx.member.findUnique({ where: { id: memberId }, select: { role: true } })`; if `targetMember?.role === "GUEST"`, throw `new Error("Gastaccounts kunnen niet ingeschreven worden voor een quiz.")`.
- `src/services/registrationService.ts` & `src/services/paymentService.ts`:
  - At the top of `registerTeam` and `toggleFeePayment`, if `!canMutateRole(actorRole)`, throw `new Error(READ_ONLY_GUEST_ERROR)`.

- [x] **Step 4: Run tests and typecheck to verify they pass**

Run: `npx vitest run tests/services/memberService.test.ts tests/services/rsvpAdminOverride.test.ts tests/services/guestServiceGuards.test.ts && npm run typecheck`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/services/memberService.ts src/services/rsvpService.ts src/services/registrationService.ts src/services/paymentService.ts tests/services/memberService.test.ts tests/services/guestServiceGuards.test.ts
git commit -m "feat(services): add guest invite/delete lifecycle and service mutation guards"
```

---

### Task 3: Server Actions, Flyer API Routes (`403`) & OpenAPI Sync

**Files:**

- Modify: `src/actions/quizActions.ts:12,24-30,168-173`
- Modify: `src/actions/rsvpActions.ts:4,10-16`
- Modify: `src/actions/guestActions.ts:3,37-42,93-98`
- Modify: `src/actions/registrationActions.ts:4,10-16,37-43`
- Modify: `src/actions/ratingActions.ts:3,12-17`
- Modify: `src/app/api/quizzes/upload-flyer/route.ts:2,6-17`
- Modify: `src/app/api/quizzes/extract/route.ts:4,7-20`
- Modify: `docs/api/openapi.yaml` (add `"403":` responses under `/api/quizzes/upload-flyer` and `/api/quizzes/extract`)
- Modify: `tests/api/openapi-sync.test.ts:24-46`
- Modify: `tests/api/upload-flyer.test.ts`
- Modify: `tests/api/extract.test.ts`
- Modify: `tests/integration/authHardening.test.ts` (add `GUEST` `setupInitialPinAction` + `loginWithPinAction` verification using the existing `next/headers` + rate-limiter harness)
- Create: `tests/actions/guestReadOnlyActions.test.ts`

**Interfaces:**

- Consumes: `requireWriteMemberSession` (`src/lib/writeSession.ts`), `isGuestRole`, `READ_ONLY_GUEST_ERROR` (`src/lib/auth.ts`).
- Produces: Server-enforced `GUEST` rejection (`{ success: false, error: READ_ONLY_GUEST_ERROR }`) on all 9 mutating non-admin Server Actions and `403` JSON responses on both flyer API routes, synced with `docs/api/openapi.yaml`.

- [x] **Step 1: Write failing tests**

- In `tests/actions/guestReadOnlyActions.test.ts`:
  - With a `GUEST` session member (`pinHash` set), verify `createQuizAction`, `updateQuizDetailsAction`, `joinQuizRsvpAction`, `declineQuizRsvpAction`, `addGuestAction`, `removeGuestAction`, `setRegisteredAction`, `toggleFeePaidAction`, and `rateQuizAction` all return `{ success: false, error: READ_ONLY_GUEST_ERROR }` and leave DB counts (`quiz`, `rsvp`, `quizRating`, `team.registeredAt`, `team.paidAt`) unchanged.
- In `tests/integration/authHardening.test.ts`:
  - Verify `setupInitialPinAction` and `loginWithPinAction` succeed for a `GUEST` member with `pinHash === null` -> PIN set -> login cookie issued.
- In `tests/api/upload-flyer.test.ts` and `tests/api/extract.test.ts` (Review Focus #5):
  - Mock `getSessionMember` with `{ id: "guest-1", name: "Gast", role: "GUEST" }`:
    - `POST /api/quizzes/upload-flyer` returns `403` (`json.error === READ_ONLY_GUEST_ERROR`) and does not call `consumeRateLimit` or `saveUploadedFlyer`.
    - `POST /api/quizzes/extract` returns `403` (`json.error === READ_ONLY_GUEST_ERROR`) even when `vision: false`, and does not call `getCapabilities` / `consumeRateLimit` / `extractQuizDetailsFromImage`.
- In `tests/api/openapi-sync.test.ts`:
  - Assert `uploadBlock` and `extractBlock` contain `'"403":'`.

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/actions/guestReadOnlyActions.test.ts tests/api/upload-flyer.test.ts tests/api/extract.test.ts tests/api/openapi-sync.test.ts`
Expected: FAIL

- [x] **Step 3: Implement action, API route, and OpenAPI updates**

- Replace `getSessionMember()` checks in `createQuizAction` (`requireWriteMemberSession("Niet ingelogd.")`), `updateQuizDetailsAction`, `updateRsvpAction`, `addGuestAction`, `removeGuestAction`, `setRegisteredAction`, `toggleFeePaidAction`, and `rateQuizAction` with `requireWriteMemberSession()`.
- In `src/app/api/quizzes/upload-flyer/route.ts` and `src/app/api/quizzes/extract/route.ts`: immediately after `if (!sessionMember) return 401`, check `if (isGuestRole(sessionMember.role)) return NextResponse.json({ error: READ_ONLY_GUEST_ERROR }, { status: 403 });`.
- Document `"403"` (`Forbidden — read-only GUEST accounts cannot upload or extract flyers`) in `docs/api/openapi.yaml` under both `/api/quizzes/upload-flyer` and `/api/quizzes/extract`.

- [x] **Step 4: Run action, API, and quota tests + typecheck to verify they pass**

Run: `npx vitest run tests/actions/ tests/api/ tests/integration/antiAbuseQuotas.test.ts tests/integration/authHardening.test.ts && npm run typecheck`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/actions/quizActions.ts src/actions/rsvpActions.ts src/actions/guestActions.ts src/actions/registrationActions.ts src/actions/ratingActions.ts src/app/api/quizzes/upload-flyer/route.ts src/app/api/quizzes/extract/route.ts docs/api/openapi.yaml tests/actions/guestReadOnlyActions.test.ts tests/api/openapi-sync.test.ts tests/api/upload-flyer.test.ts tests/api/extract.test.ts tests/integration/authHardening.test.ts
git commit -m "feat(security): block GUEST mutations across Server Actions and flyer API routes"
```

---

### Task 4: Admin Guest Management Actions, `/admin` Hub Count & `MemberRosterClient`

**Files:**

- Modify: `src/actions/adminActions.ts:96-196`
- Modify: `src/app/admin/page.tsx:13-18,91-94`
- Modify: `src/components/MemberRosterClient.tsx:1-460`
- Modify: `tests/ui/memberRoster.test.ts`
- Create: `tests/actions/adminGuestActions.test.ts`

**Interfaces:**

- Consumes: `getSessionMember` (`src/lib/auth.ts`), `createMemberWithInvite`, `deleteGuestMember`, `updateMemberRole` (`src/services/memberService.ts`).
- Produces:
  - `adminAddMemberAction(name: string, role: "USER" | "GUEST" = "USER"): Promise<{ success: boolean; inviteUrl?: string; memberId?: string; role?: "USER" | "GUEST"; error?: string }>`
  - `adminDeleteGuestAction(memberId: string): Promise<{ success: boolean; error?: string }>`
  - Unexported `MemberRosterClientProps` test-visibility fields:
    - `initialSelectedRoleChange?: { member: RosterMember; targetRole: "USER" | "ADMIN" } | null`
    - `initialGuestToDelete?: { id: string; name: string } | null`
    - `initialIsDeletingGuest?: boolean`
  - Updated `MemberRosterClient` with role selector, **Gasten** card, non-destructive `GUEST -> USER` promotion dialog, `isSubmittingRole` / `isDeletingGuest` confirmation guards, WCAG AA `text-red-700` button styling, and `AlertDialog` error handling.

- [x] **Step 1: Write failing tests in `tests/actions/adminGuestActions.test.ts` and `tests/ui/memberRoster.test.ts`**

- `tests/actions/adminGuestActions.test.ts`:
  - `adminAddMemberAction("Gast Piet", "GUEST")` creates a `GUEST` member + invite URL when called by `ADMIN`, rejects `USER`/`GUEST` callers with `"Niet geautoriseerd."`, rejects `"ADMIN"` role at runtime, and rejects empty names.
  - `adminDeleteGuestAction(guest.id)` deletes the `GUEST` member when called by `ADMIN`, rejects `USER`/`GUEST` callers, and returns `{ success: false, error: "Alleen gastaccounts kunnen verwijderd worden." }` for `USER` targets.
- `tests/ui/memberRoster.test.ts` (Review Focus #4):
  - With `initialMembers` containing `ADMIN`, `USER`, and `GUEST` rows, renders `Beheerders (2)`, `Leden (2)`, and `Gasten (1)` with `Maak Lid`, `Reset PIN`, and `Verwijderen` (`text-red-700`, never `text-red-600`) actions on guest rows, plus the `Teamlid` / `Gast (alleen-lezen)` selector in the add-member form.
  - With `initialSelectedRoleChange={{ member: { id: "guest-1", name: "Piet (Gast)", role: "GUEST" }, targetRole: "USER" }}`, renders non-destructive promotion `ConfirmDialog` (`"Piet (Gast) promoveren naar Teamlid?"`, `"Ja, Maak Teamlid"`, without `"degraderen"` or destructive red button styling).
  - With `initialGuestToDelete={{ id: "guest-1", name: "Piet (Gast)" }}` and `initialIsDeletingGuest={true}`, renders `"Gastaccount Verwijderen?"` `ConfirmDialog` with disabled confirm/cancel buttons (`disabled=""` count = 2).

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/actions/adminGuestActions.test.ts tests/ui/memberRoster.test.ts`
Expected: FAIL

- [x] **Step 3: Implement `adminActions.ts`, `src/app/admin/page.tsx`, and `MemberRosterClient.tsx`**

- `src/actions/adminActions.ts`:
  - Keep `getSessionMember()` + `if (!currentMember || currentMember.role !== "ADMIN")` in all admin actions (consistent with existing sibling actions and `vi.spyOn(auth, "getSessionMember")`).
  - Update `adminAddMemberAction(name: string, role: "USER" | "GUEST" = "USER")` to validate `role === "USER" || role === "GUEST"`, generate raw token + hash, call `createMemberWithInvite(name, role, tokenHash)`, revalidate `/admin/members`, `/admin`, and `/auth/login` inside inner `try/catch`, and return `{ success: true, inviteUrl, memberId: member.id, role: member.role as "USER" | "GUEST" }`.
  - Update `adminUpdateMemberRoleAction` to also `revalidatePath("/admin")` so `/admin` member/guest badges update when a `GUEST` becomes `USER`.
  - Add `adminDeleteGuestAction(memberId: string)` calling `deleteGuestMember(memberId)` and revalidating `/admin/members`, `/admin`, and `/auth/login` inside inner `try/catch`.
- `src/app/admin/page.tsx`:
  - Query `prisma.member.count({ where: { role: { in: ["USER", "ADMIN"] } } })` for `totalMembers` and `prisma.member.count({ where: { role: "GUEST" } })` for `totalGuests`, displaying `{totalMembers} leden` (plus `· {totalGuests} gasten` when `totalGuests > 0`).
- `src/components/MemberRosterClient.tsx`:
  - Add optional unexported test props `initialSelectedRoleChange = null`, `initialGuestToDelete = null`, `initialIsDeletingGuest = false` to `MemberRosterClientProps` (`initialPinResetMember` / `initialResetUrl` pattern).
  - Add `newRole` state (`"USER" | "GUEST"`, default `"USER"`) and segmented toggle (`Teamlid` / `Gast (alleen-lezen)`). In `handleAddMember`, await `adminAddMemberAction(trimmed, newRole)`: if `res.success`, append `{ id: res.memberId, name: trimmed, role: newRole }` (never hardcoded `"USER"`) and reset `name` & `newRole`; if `!res.success`, open `AlertDialog` with `res.error`.
  - Derive `const guests = members.filter((m) => m.role === "GUEST");` alongside `admins` and `regularMembers`.
  - Support `GUEST -> USER` in `selectedRoleChange` (`isGuestPromotion = selectedRoleChange?.member.role === "GUEST" && selectedRoleChange.targetRole === "USER"`): render title `` `${selectedRoleChange.member.name} promoveren naar Teamlid?` ``, non-destructive `isDestructive={false}`, confirmLabel `"Ja, Maak Teamlid"`, `disabled={isSubmittingRole}`, and `if (!isSubmittingRole) setSelectedRoleChange(null)` on cancel.
  - Add **Gasten (`{guests.length}`)** section with `Maak Lid`, `Reset PIN`, and `Verwijderen` (using `border-red-200 bg-red-50 text-red-700 hover:bg-red-100` for WCAG AA contrast); `handleConfirmDeleteGuest` awaits `adminDeleteGuestAction(guest.id)`, removes the row on `{ success: true }`, opens `AlertDialog` on failure/unauthorized, and resets `isDeletingGuest` in `finally` while disabling `ConfirmDialog` (`disabled={isDeletingGuest}`) and guarding `onCancel`.

- [x] **Step 4: Run tests, responsive layout WCAG check, and typecheck to verify they pass**

Run: `npx vitest run tests/actions/adminGuestActions.test.ts tests/ui/memberRoster.test.ts tests/components/ResponsiveLayout.test.tsx && npm run typecheck`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/actions/adminActions.ts src/app/admin/page.tsx src/components/MemberRosterClient.tsx tests/actions/adminGuestActions.test.ts tests/ui/memberRoster.test.ts
git commit -m "feat(admin): add guest invite creation, promotion, and deletion in /admin/members"
```

---

### Task 5: Disabled-but-Visible Child Controls (`RsvpControl`, `ActionToolbar`, `QuizRatingWidget`)

**Files:**

- Modify: `src/components/RsvpControl.tsx:3-82`
- Modify: `src/components/ActionToolbar.tsx:15-48,92-289,351-425`
- Modify: `src/components/QuizRatingWidget.tsx:9-35,61-125`
- Create: `tests/components/GuestReadOnlyControls.test.tsx`

**Interfaces:**

- Consumes: existing props on `RsvpControl`, `ActionToolbar`, `QuizRatingWidget`.
- Produces:
  - `RsvpControlProps.isReadOnly?: boolean`
  - `ActionToolbarProps.isReadOnly?: boolean`
  - `QuizRatingWidgetProps.isReadOnly?: boolean`

- [x] **Step 1: Write failing `renderToStaticMarkup` tests in `tests/components/GuestReadOnlyControls.test.tsx`**

Test all three components with `CapabilitiesProvider` where needed:

- `RsvpControl` (`isReadOnly: true`, both `isLocked: false` and `isLocked: true`): renders `"Ik doe mee"` and `"Kan niet"` as `<button ... disabled`, includes `"Gastmodus"`, and does NOT render `"Quiz gestart — opstelling definitief"` (Review Focus #3).
- `ActionToolbar` (`isReadOnly: true`, both `isLocked: false` and `isLocked: true`, and testing both `isRegistered: false` and `isRegistered: true`, with `whatsappShare: true`, `emailRegistration: true`, `icalExport: true`, `organizerEmail`, `registrationUrl`, `registrationNote`):
  - Renders subtitle `"Alleen-lezen gastmodus"`.
  - Registration URL, `mailto:`, WhatsApp, `"Ingeschreven? Bevestig registratie"` (when `isRegistered: false`), `"Inschrijving heropenen / annuleren"` (when `isRegistered: true`), `"Kopieer mailtekst"`, and payment tile all render as `<button ... disabled` and NEVER render `href="https://..."` for `registrationUrl`, `href="mailto:..."`, or `href="https://wa.me/..."` (Review Focus #2).
  - `Inschrijfinstructies` text, `"Google Agenda"` link (`calendar.google.com`), and `".ics"` link (`/api/quizzes/.../calendar.ics`) remain visible and active even when `isLocked: true` (Review Focus #3).
- `QuizRatingWidget` (`isConcluded: true`, `isEligible: false`, `isCancelled: false`, `isReadOnly: true`):
  - Renders `"Hoe was deze quiz?"`, all 5 star `<button ... disabled` controls with `aria-checked="false"`, `"Gastmodus — beoordelen is uitgeschakeld"`, and the team score summary (Review Focus #3).

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/GuestReadOnlyControls.test.tsx`
Expected: FAIL

- [x] **Step 3: Implement `isReadOnly` support in `RsvpControl.tsx`, `ActionToolbar.tsx`, and `QuizRatingWidget.tsx`**

- `RsvpControl.tsx`: Add `isReadOnly = false`. Check `if (isReadOnly)` before `if (isLocked)` so guests see both `"Ik doe mee"` and `"Kan niet"` `<button type="button" disabled>` plus `"Gastmodus — aanmelden of afmelden is uitgeschakeld"`.
- `ActionToolbar.tsx`:
  - Add `isReadOnly = false` to `ActionToolbarProps`, `getRegistrationSubtitle` (`if (params.isReadOnly) return "Alleen-lezen gastmodus";` as the first check), `RegistrationActionsCard`, and `RegistrationActionLinks`.
  - Compute `const effectiveLocked = isLocked && !isReadOnly;` for `RegistrationActionsCard` & payment tile visibility so `RegistrationActionLinks` (including `Inschrijfinstructies`) remains visible under `isReadOnly`, while inside `RegistrationActionLinks`, payment tile, and WhatsApp slot, `isReadOnly` renders `<button type="button" disabled>` instead of `<a>` or active `<button>`. Keep Google Calendar `<a>` and `.ics` `<a>` active.
- `QuizRatingWidget.tsx`: Add `isReadOnly = false`. Change `if (!isEligible)` to `if (!isEligible && !isReadOnly)`. When `isReadOnly` is true, omit `"Jouw stem"` badge, disable all 5 star `<button disabled aria-checked={false}>` controls, show `"Gastmodus — beoordelen is uitgeschakeld"`, and show the team score summary footer (`summary.count > 0 ? ... : "Nog geen beoordelingen"`).

- [x] **Step 4: Run tests and typecheck to verify they pass**

Run: `npx vitest run tests/components/GuestReadOnlyControls.test.tsx tests/components/QuizRatingWidget.test.tsx tests/ui/actionToolbarRegistration.test.tsx && npm run typecheck`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/components/RsvpControl.tsx src/components/ActionToolbar.tsx src/components/QuizRatingWidget.tsx tests/components/GuestReadOnlyControls.test.tsx
git commit -m "feat(ui): render disabled read-only controls for guests in RSVP, toolbar, and rating widgets"
```

---

### Task 6: Dashboard, `/quizzes/new` Guard & `QuizDetailClient` Read-Only Wiring

**Files:**

- Modify: `src/app/quizzes/page.tsx:23-30`
- Modify: `src/app/quizzes/[id]/page.tsx:31-42`
- Modify: `src/app/quizzes/new/page.tsx:9-33`
- Modify: `src/components/QuizzesDashboard.tsx:31-70,112-194`
- Modify: `src/components/QuizDetailClient.tsx:83-90,122-130,178-380,440-520`
- Modify: `tests/integration/authHardening.test.ts`
- Create: `tests/components/GuestReadOnlyPages.test.tsx`

**Interfaces:**

- Consumes: `isGuestRole` (`src/lib/auth.ts`), `isReadOnly` props on `RsvpControl`, `ActionToolbar`, `QuizRatingWidget` (from Task 5).
- Produces: Complete guest read-only browsing experience across `/quizzes`, `/quizzes/[id]`, and `/quizzes/new`.

- [x] **Step 1: Write failing tests in `tests/components/GuestReadOnlyPages.test.tsx` and `tests/integration/authHardening.test.ts`**

- `tests/components/GuestReadOnlyPages.test.tsx`:
  - `QuizzesDashboard` (`isReadOnly: true`): renders `"Gastmodus (alleen-lezen)"` banner, renders `"Nieuwe Quiz"` (and `"Eerste Quiz Toevoegen"` when `initialQuizzes` is empty) as `<button ... disabled` instead of `<a href="/quizzes/new">`, omits `"Beheer"` link, and keeps `"Afmelden"` active.
  - `QuizDetailClient` (`isReadOnly: true`, future open quiz): renders `"Gastmodus (alleen-lezen)"` banner, renders `"Bewerken"` and `"+ Gast toevoegen"` as `<button ... disabled`, passes `isReadOnly` to `RsvpControl`, `ActionToolbar`, and `QuizRatingWidget`, and keeps `"Bekijk volledige flyer"` active.
  - `QuizDetailClient` (`isReadOnly: true`, started/concluded past quiz with `startsAt` in the past and `ratingSummary`, Review Focus #3): omits `"Bewerken"` and `"+ Gast toevoegen"` (`isLockedForUser === true`), omits `"Quiz gestart — opstelling definitief"` (`RsvpControl` shows guest notice), keeps `Inschrijfinstructies` / disabled `ActionToolbar` buttons visible, and renders 5 disabled rating stars (`QuizRatingWidget`).
- `tests/integration/authHardening.test.ts`:
  - Verify `NewQuizPage()` renders `"Alleen-lezen gastmodus"` and `"Terug naar overzicht"` (not `QuizEntryForm`) when session member has `role: "GUEST"` and `pinHash !== null` (while `!pinHash` still redirects to `/auth/set-pin`).

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/components/GuestReadOnlyPages.test.tsx tests/integration/authHardening.test.ts`
Expected: FAIL

- [x] **Step 3: Implement RSC and parent component wiring**

- `src/app/quizzes/page.tsx` & `src/app/quizzes/[id]/page.tsx`: pass `isReadOnly={isGuestRole(currentMember.role)}` to `QuizzesDashboard` and `QuizDetailClient` (keeping `allMembers = currentMember.role === "ADMIN" ? await getAllMembers() : []`).
- `src/app/quizzes/new/page.tsx`: keep `!currentMember` and `!currentMember.pinHash` redirects first; then if `isGuestRole(currentMember.role)`, return a concise WCAG-AA compliant card (`"Alleen-lezen gastmodus"` + `"Gastaccounts kunnen alleen quizzen bekijken en geen nieuwe quizzen aanmaken."` + `"Terug naar overzicht"` link to `/quizzes`).
- `src/components/QuizzesDashboard.tsx`: add `isReadOnly = false`, render a compact `"Gastmodus (alleen-lezen)"` notice banner, and render `+ Nieuwe Quiz` / `Eerste Quiz Toevoegen` as `<button type="button" disabled>` when `isReadOnly` is true.
- `src/components/QuizDetailClient.tsx`: add `isReadOnly = false`, render `"Gastmodus (alleen-lezen)"` banner, guard `setIsEditDialogOpen(true)` / `setIsAddGuestOpen(true)` / `handleRsvpChange` / `handleRegisterToggle` / `handlePaymentToggle` (`lines 178-329`) with `if (isReadOnly) return;`, set `disabled={isReadOnly}` on `Bewerken` and `+ Gast toevoegen` buttons, and pass `isReadOnly={isReadOnly}` to `RsvpControl`, `ActionToolbar`, and `QuizRatingWidget`.

- [x] **Step 4: Run tests and typecheck to verify they pass**

Run: `npx vitest run tests/components/GuestReadOnlyPages.test.tsx tests/integration/authHardening.test.ts tests/ui/dashboardHeader.test.tsx tests/ui/emptyDashboard.test.tsx tests/components/QuizDetailEditTrigger.test.tsx && npm run typecheck`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/app/quizzes/page.tsx src/app/quizzes/[id]/page.tsx src/app/quizzes/new/page.tsx src/components/QuizzesDashboard.tsx src/components/QuizDetailClient.tsx tests/components/GuestReadOnlyPages.test.tsx tests/integration/authHardening.test.ts
git commit -m "feat(pages): wire read-only guest mode across dashboard, quiz detail, and /quizzes/new guard"
```

---

### Task 7: Playwright E2E + Axe Accessibility & Documentation / ADR 0008 Amendment

**Files:**

- Modify: `docs/adr/0008-role-based-authorization-over-granular-permissions.md` (amend Accepted ADR for `GUEST`, `USER`, `ADMIN` and `requireWriteMemberSession()`)
- Modify: `docs/architecture/roles-and-permissions.md` (add `GUEST` column and enforcement rules)
- Modify: `docs/database/schema.md` (add `GUEST` to `Role` enum)
- Modify: `docs/roadmap.md` (link spec & plan under `#C.7`)
- Modify: `tests/e2e-browser/helpers/e2eDb.ts` (seed a `GUEST` user in `seedMultiQuizE2eState`)
- Create: `tests/e2e-browser/guest-readonly.spec.ts`

**Interfaces:**

- Consumes: All `#C.7` implementation from Tasks 1–6.
- Produces: Synchronized ADRs/docs, Playwright E2E + `@axe-core/playwright` verification of guest UI/guards/contrast, and full `npm run check:all` green gate.

- [x] **Step 1: Add Playwright E2E + Axe spec `tests/e2e-browser/guest-readonly.spec.ts` & seed helper**

- Seed a `GUEST` account (`name: "Gast"`, `role: "GUEST"`, `pinHash: hashToken("4321")`) in `tests/e2e-browser/helpers/e2eDb.ts`.
- In `tests/e2e-browser/guest-readonly.spec.ts`:
  - Sign in as `"Gast"` (`4321`) via `loginWithPin`.
  - On `/quizzes`: verify `"Gastmodus (alleen-lezen)"` banner, `"Nieuwe Quiz"` button is disabled, `"Beheer"` link is absent, and zero `@axe-core/playwright` WCAG 2.0/2.1 A/AA violations + zero horizontal overflow across mobile portrait (`390×844`) and desktop (`1280×800`).
  - Navigate to `/quizzes/[id]`: verify `"Gastmodus (alleen-lezen)"` banner, `"Ik doe mee"`, `"Kan niet"`, `"+ Gast toevoegen"`, and `"Bewerken"` are visible and `toBeDisabled()`, and zero `@axe-core/playwright` violations + zero overflow.
  - Visit `/quizzes/new`: verify `"Alleen-lezen gastmodus"` notice card (no form submit).
  - Visit `/quizzes/[id]/edit`: verify redirect back to `/quizzes/[id]`.
  - Visit `/admin`: verify `AdminUnauthorizedDialog` (`getByRole("heading", { name: "Toegang Gewijzigd" })` and `getByRole("button", { name: "Naar Quizzen" })`).

- [x] **Step 2: Amend `ADR 0008` and update `roles-and-permissions.md`, `schema.md`, and `roadmap.md`**

- Append an `## Amendment (2026-12-19): Read-Only GUEST Role (#C.7)` section to `docs/adr/0008-role-based-authorization-over-granular-permissions.md` documenting why `Role { USER, ADMIN, GUEST }` + `requireWriteMemberSession()` extends Option 3 cleanly without permission tables.
- Update `docs/architecture/roles-and-permissions.md` (`Role` enum block, Permission Matrix `GUEST` column, and Guest Lifecycle invariants).
- Update `docs/database/schema.md` (`Role` enum section).
- Link spec and plan under `#C.7` in `docs/roadmap.md`.

- [x] **Step 3: Run full static, unit, integration, and Playwright verification**

Run:

- `npm run check:all` (`typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`)
- `npm run test:e2e` (if PostgreSQL & built app are available in the execution environment)

Expected: All checks PASS with zero errors, zero warnings, zero unused exports (`knip:prod`), and zero axe violations.

- [x] **Step 4: Commit**

```bash
git add docs/adr/0008-role-based-authorization-over-granular-permissions.md docs/architecture/roles-and-permissions.md docs/database/schema.md docs/roadmap.md tests/e2e-browser/helpers/e2eDb.ts tests/e2e-browser/guest-readonly.spec.ts
git commit -m "docs+test(c7): amend ADR 0008, sync docs, and add guest Playwright E2E + axe suite"
```

---

## Self-Review Checklist

1. **Spec Coverage:** Every requirement in §1–§6 of `docs/superpowers/specs/2026-12-19-read-only-guest-access-design.md` maps directly to Tasks 1–7 (`Role.GUEST` migration → Task 1; `memberService` & `rsvpService`/`registrationService`/`paymentService` guards → Task 2; Server Actions + `403` flyer API + OpenAPI → Task 3; `/admin/members` & `/admin` hub → Task 4; child controls `RsvpControl`/`ActionToolbar`/`QuizRatingWidget` → Task 5; `QuizzesDashboard`, `QuizDetailClient`, `/quizzes/new` → Task 6; Playwright E2E/axe, `ADR 0008` amendment, docs sync, `check:all` → Task 7).
2. **Step Scan:** Every step has concrete file paths, exact signatures, exact assertions, and verification commands with no vague placeholders.
3. **Type Consistency:** `isGuestRole`, `canMutateRole`, `requireWriteMemberSession(unauthError?)`, `READ_ONLY_GUEST_ERROR`, `createMemberWithInvite(rawName, role, tokenHash)`, `deleteGuestMember(targetMemberId)`, `adminAddMemberAction(name, role?)`, `adminDeleteGuestAction(memberId)`, and `isReadOnly?: boolean` match identically across every task.
4. **Review Focus Traceability:** All 5 Review Focus items map 1:1 to explicit tests in Tasks 2, 3, 4, 5, and 6.
