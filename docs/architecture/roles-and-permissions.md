# Roles & Permissions Architecture: be-quiz

This document provides the authoritative specification of the authorization model, user roles, permission matrix, and domain safeguards in **be-quiz**.

For the overall system architecture, see [Architecture Overview](./overview.md).  
For client-side roster state synchronization and event reducers, see [Client RSVP State: Single Source of Truth](./rsvp-state.md).  
For the architectural decision record justifying coarse roles over granular permissions, see [ADR 0008: Role-Based Authorization over Granular Permissions](../adr/0008-role-based-authorization-over-granular-permissions.md).

---

## 1. Role Hierarchy & Player Dual-Identity

The application models permissions using the `Role` enum in `prisma/schema.prisma`:

```prisma
enum Role {
  USER
  ADMIN
  GUEST
}
```

Every user in the system is represented by a `Member` record with a designated role (defaulting to `USER`). Authentication is passwordless, utilizing a personal 4-digit PIN verified against a salted, peppered `scrypt` hash (`pinHash`, [ADR 0018](../adr/0018-salted-scrypt-pin-storage-and-pepper.md)) with 90-day rolling HTTP-only session cookies. Legacy unsalted SHA-256 `pinHash` sessions are invalidated on next visit (`validateSession`) so teammates confirm their PIN once and upgrade transparently on login.

### Roles & Actors

1. **Anonymous / Visitor:** Unauthenticated visitor. Can redeem invitations, log in, view public calendar exports, or submit bug reports.
2. **`GUEST` (Read-Only Explorer):** Invited, PIN-authenticated read-only observer (`GUEST < USER < ADMIN`). Can browse quizzes, flyers, lineups, ratings, and calendar exports, and submit feedback, while all mutating UI controls are visibly disabled and all write Server Actions, flyer APIs, and admin/create/edit routes are blocked on the server. Excluded from team member enrollment (`getAllMembers()`) and `/admin` member counts so guest accounts never accumulate `Restrict` foreign keys and can be cleanly deleted or promoted to `USER`.
3. **`USER` (Regular Team Member):** Active team player. Can view upcoming quizzes, manage personal RSVPs, invite guests, register quizzes, and track logistics.
4. **`ADMIN` (Team Coordinator / Administrator):** Coordinator teammate with operational authority over team rosters, quiz settings, member/guest accounts, and application configuration.

### The "Player Dual-Identity" Concept

In **be-quiz**, there is no detached or abstract "super-admin" persona. Administrators are active teammates who participate in quizzes, RSVP for lineups, and sit at the table alongside everyone else.

An administrator's personal interactions with a quiz (submitting their personal RSVP, viewing lineups, rating concluded events) are identical to regular members. However, their active session carries elevated permissions to manage team logistics, bench or add teammates, reorder lineups, and invite new members or guests.

---

## 2. Comprehensive Permission Matrix

| Subsystem / Domain       | Action                           | Anonymous |      `GUEST`       |      `USER`      |      `ADMIN`       | Enforcement Point       | Technical Implementation                                                                                                                                                                |
| :----------------------- | :------------------------------- | :-------: | :----------------: | :--------------: | :----------------: | :---------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Authentication**       | Claim invite token               |    ✅     |         ✅         |        ✅        |         ✅         | Route Handler           | `GET /auth/join?token=...` (redirects to `/auth/set-pin` if `pinHash === null`; dev token restricted to `development`)                                                                  |
|                          | Log in with 4-digit PIN          |    ✅     |         ✅         |        ✅        |         ✅         | Server Action           | `loginWithPinAction` (`pin_member` 5 fails / 15m, `pin_ip` 15 fails / 15m; `/auth/login` omits `role`)                                                                                  |
|                          | Initial PIN setup                |    ❌     |   ✅ _(no PIN)_    |  ✅ _(no PIN)_   |   ✅ _(no PIN)_    | RSC & Server Action     | `/auth/set-pin` + `setupInitialPinAction` (`getSessionMember()` required, `pinHash === null`)                                                                                           |
|                          | Log out                          |    ❌     |         ✅         |        ✅        |         ✅         | Route Handler           | `GET /auth/logout`                                                                                                                                                                      |
| **Quiz Browsing**        | View quiz dashboard              |    ❌     |  ✅ _(read-only)_  |        ✅        |         ✅         | RSC Page Guard          | `src/app/quizzes/page.tsx` (`getSessionMember`, passes `isReadOnly={isGuestRole(currentMember.role)}`)                                                                                  |
|                          | View quiz details & flyers       |    ❌     |  ✅ _(read-only)_  |        ✅        |         ✅         | RSC Page Guard          | `src/app/quizzes/[id]/page.tsx` (`getSessionMember`, passes `isReadOnly={isGuestRole(currentMember.role)}`)                                                                             |
|                          | Export iCal feed (`.ics`)        |    ✅     |         ✅         |        ✅        |         ✅         | Route Handler           | `GET /api/quizzes/[id]/calendar.ics`                                                                                                                                                    |
|                          | Add to Google Calendar           |    ❌     |         ✅         |        ✅        |         ✅         | Client Helper           | `features/calendar/googleCalendar.ts`                                                                                                                                                   |
|                          | Share via WhatsApp / Mailto      |    ❌     | ❌ _(UI disabled)_ |        ✅        |         ✅         | Client Helpers          | `features/sharing/`, `ActionToolbar` (`<button disabled>` under `isReadOnly`)                                                                                                           |
| **Quiz Creation**        | Access quiz creation wizard      |    ❌     | ❌ _(notice card)_ |        ✅        |         ✅         | RSC Page Guard          | `src/app/quizzes/new/page.tsx` (`isGuestRole` renders `"Alleen-lezen gastmodus"` notice card)                                                                                           |
|                          | Create quiz manually             |    ❌     |         ❌         |        ✅        |         ✅         | Server Action & Service | `createQuizAction` (`requireWriteMemberSession("Niet ingelogd.")`, `10/hr` `quiz_member`, max `50` active `OPEN` quizzes)                                                               |
|                          | Upload flyer image               |    ❌     |    ❌ _(`403`)_    |        ✅        |         ✅         | Route Handler           | `POST /api/quizzes/upload-flyer` (`401` session guard → `403` `isGuestRole`, magic-byte check, `15/hr` `flyer_member`)                                                                  |
|                          | Extract flyer info via AI Vision |    ❌     |    ❌ _(`403`)_    |        ✅        |         ✅         | Route Handler           | `POST /api/quizzes/extract` (`401` session guard → `403` `isGuestRole` before `501`/quota, magic-byte check)                                                                            |
| **Lineup & RSVPs**       | Self RSVP (Attend / Decline)     |    ❌     |         ❌         | ✅ _(pre-start)_ |  ✅ _(pre-start)_  | Server Action & Service | `joinQuizRsvpAction`, `declineQuizRsvpAction` (`requireWriteMemberSession`), `rsvpService.setRsvp`                                                                                      |
|                          | Automatic FIFO queueing          |    ❌     |         ❌         |        ✅        |         ✅         | Domain Service          | `setRsvp` in `rsvpService.ts`                                                                                                                                                           |
|                          | Add guest player                 |    ❌     |         ❌         | ✅ _(pre-start)_ |         ✅         | Server Action & Service | `addGuestAction` (`requireWriteMemberSession`, `15/hr` `guest_member`, max `10` guests per team inside transaction)                                                                     |
|                          | Remove personally invited guest  |    ❌     |         ❌         | ✅ _(pre-start)_ |         ✅         | Server Action & Service | `removeGuestAction` (`requireWriteMemberSession`, `target.invitedById === actorId`)                                                                                                     |
|                          | Remove any guest player          |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `removeGuestAction` (`actorRole === "ADMIN"`)                                                                                                                                           |
|                          | Reorder active lineup / waitlist |    ❌     |         ❌         |        ❌        |         ✅         | Server Action           | `adminReorderRsvpAction` (`role === "ADMIN"`)                                                                                                                                           |
|                          | Enroll unresponded teammate      |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminOverrideAttendAction` (`role === "ADMIN"`; `rsvpService` rejects `GUEST` targets)                                                                                                 |
|                          | Reinstate declined teammate      |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminOverrideAttendAction` (`role === "ADMIN"`; `rsvpService` rejects `GUEST` targets)                                                                                                 |
|                          | Override-decline / bench player  |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminOverrideDeclineAction` (`role === "ADMIN"`; `rsvpService` rejects `GUEST` targets)                                                                                                |
| **Team Logistics**       | Mark team registered             |    ❌     |         ❌         | ✅ _(pre-start)_ |         ✅         | Server Action & Service | `setRegisteredAction`, `registrationService.registerTeam` (`canMutateRole`)                                                                                                             |
|                          | Reset team registration          |    ❌     |         ❌         |        ❌        |         ✅         | Server Action           | `adminResetRegistrationAction` (`role === "ADMIN"`)                                                                                                                                     |
|                          | Toggle entry fee payment         |    ❌     |         ❌         | ✅ _(pre-start)_ |         ✅         | Server Action & Service | `toggleFeePaidAction`, `paymentService.toggleFeePayment` (`canMutateRole`)                                                                                                              |
| **Quiz Administration**  | Edit quiz metadata               |    ❌     |         ❌         | ✅ _(pre-start)_ |         ✅         | Server Action & Service | `updateQuizDetailsAction` (`requireWriteMemberSession`), `quizService.updateQuizDetails`                                                                                                |
|                          | Access quiz admin edit page      |    ❌     |  ❌ _(redirects)_  |        ❌        |         ✅         | RSC Page Guard          | `src/app/quizzes/[id]/edit/page.tsx` (`role === "ADMIN"`, otherwise redirects to `/quizzes/[id]`)                                                                                       |
|                          | Adjust maximum team size (1–10)  |    ❌     |         ❌         |        ❌        |         ✅         | Server Action           | `adminUpdateTeamCapacityAction` (`role === "ADMIN"`)                                                                                                                                    |
|                          | Cancel quiz (move to archive)    |    ❌     |         ❌         |        ❌        |         ✅         | Server Action           | `adminCancelQuizAction` (`role === "ADMIN"`)                                                                                                                                            |
| **Post-Quiz Evaluation** | Submit / update star rating      |    ❌     |         ❌         | ✅ _(eligible)_  |  ✅ _(eligible)_   | Server Action           | `rateQuizAction` (`requireWriteMemberSession`, must be concluded & starting lineup)                                                                                                     |
| **Member Management**    | Access `/admin/members`          |    ❌     |         ❌         |        ❌        |         ✅         | RSC Layout Guard        | `src/app/admin/layout.tsx` (`getSessionMember()`, redirects `!pinHash` to `/auth/set-pin` before `role === "ADMIN"`)                                                                    |
|                          | Add `USER` or `GUEST` + invite   |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminAddMemberAction(name, role?)` → `createMemberWithInvite` (`role === "ADMIN"`)                                                                                                     |
|                          | Promote `GUEST` to `USER`        |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminUpdateMemberRoleAction` → `updateMemberRole` (blocks demoting `USER`/`ADMIN` to `GUEST`)                                                                                          |
|                          | Delete `GUEST` account           |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminDeleteGuestAction` → `deleteGuestMember` (verifies `role === "GUEST"` and zero `Restrict` relations)                                                                              |
|                          | Reset member / guest PIN         |    ❌     |         ❌         |        ❌        |         ✅         | Server Action           | `adminResetMemberPinAction` (revokes all sessions, clears `pinHash`, issues reset link)                                                                                                 |
|                          | Promote member to `ADMIN`        |    ❌     |         ❌         |        ❌        |         ✅         | Server Action & Service | `adminUpdateMemberRoleAction` (`role === "ADMIN"`)                                                                                                                                      |
|                          | Demote `ADMIN` to `USER`         |    ❌     |         ❌         |        ❌        | ✅ _(safeguarded)_ | Server Action & Service | `adminUpdateMemberRoleAction` (Cannot demote self/last admin)                                                                                                                           |
| **Team Settings**        | Access `/admin/settings`         |    ❌     |         ❌         |        ❌        |         ✅         | RSC Layout Guard        | `src/app/admin/layout.tsx` (`getSessionMember()`, redirects `!pinHash` to `/auth/set-pin` before `role === "ADMIN"`)                                                                    |
|                          | Update default team name         |    ❌     |         ❌         |        ❌        |         ✅         | Server Action           | `adminUpdateDefaultTeamNameAction` (`role === "ADMIN"`)                                                                                                                                 |
| **Feedback Intake**      | Submit feedback & screenshot     |    ✅     |         ✅         |        ✅        |         ✅         | Server Action           | `submitFeedbackAction` (requires `ENABLE_FEEDBACK=true`; Anonymous: `3/hr` IP, `<= 2 MB`; Member/Guest: `15/hr`, `<= 5 MB`; forwards append-only to external PocketBase per `ADR 0016`) |

> **Maintainer Triage Separation (`ADR 0016`):** Team Admins (`ADMIN`) do **not** inspect or triage feedback inside **be-quiz** (`/admin/feedback` is removed). Feedback storage, screenshot hosting, Resend email alerts, and resolution tracking live exclusively in the external PocketBase superuser dashboard (`/_/`).

---

## 3. Key Domain Safeguards & Invariants

### 3.1 Start-Time Roster & Mutation Lockdown

- **Personal RSVP Freeze (`isPersonalRsvpLocked`):** Once the quiz start time arrives (`Date.now() >= new Date(quiz.startsAt).getTime()`) or the quiz is `CANCELLED` / `ARCHIVED`, personal self-RSVP controls (_"Ik doe mee"_ / _"Kan niet"_) freeze for **all** members—including administrators—to prevent accidental table mis-taps.
- **User Constraints (`isQuizLockedForUser`):** Regular members (`USER`) cannot change their RSVP status, add/remove guests, or toggle team registration/payment flags once a quiz is locked.
- **Admin Bypass:** Administrators (`ADMIN`) retain full override authority after the quiz has started via explicit lineup override controls (`adminOverrideAttend`, `adminOverrideDecline`, `adminReorderRsvpAction`) and logistics actions (`setRegisteredAction`, `toggleFeePaidAction`). This allows coordinators to adjust lineups on the fly for late arrivals, substitutions, or door walk-ins directly at the venue.

### 3.2 Guest Player Ownership & Removal

- **Rule:** Guest players (`Rsvp` records where `memberId === null` and `guestName !== null`) are linked to the member who invited them via `invitedById`.
- **Permissions:**
  - The inviting member (`target.invitedById === sessionMember.id`) can remove their own guest prior to quiz start.
  - Other regular members cannot remove guests they did not invite.
  - Administrators can remove _any_ guest player at any time.

### 3.3 Role Modification Safeguards

Role promotions and demotions (`/admin/members`) are enforced with database-level validation in `src/services/memberService.ts`:

- **Self-Demotion Block:** An administrator cannot demote their own account (`targetMemberId === actorId` throws `"Je kunt je eigen beheerdersrol niet intrekken."`).
- **Last-Admin Invariant:** The system prevents demoting an administrator if they are the only remaining admin (`admins.length <= 1` throws `"Er moet minstens één beheerder overblijven."`), preventing permanent administrative lockout.
- **One-Way Guest Promotion:** `GUEST` accounts may be promoted to `USER` (`Maak Lid`), whereas existing `USER` or `ADMIN` accounts cannot be changed to `GUEST` (preventing `Restrict` FK poisoning on accounts with historical quiz records).

### 3.4 Single Source of Truth for Roster Overrides

- Administrative actions (`ADMIN_OVERRIDE_DECLINE`, `ADMIN_OVERRIDE_ATTEND`, `ADMIN_REORDER`) operate directly on the exact same authoritative roster state and dispatch domain events (`team.roster_changed`) as self-service user actions.
- An administrator acting on their own attendance status triggers identical reducer paths, ensuring the client UI never experiences desynchronized personal badges versus team lineup displays.

### 3.5 Rating Eligibility Constraint

- Quizzes can only be rated when concluded (`startsAt + durationMinutes <= now`) and when the quiz status is not `CANCELLED`.
- Only players who were in the **active starting lineup** (indices `0` to `maxTeamSize - 1`) are eligible to submit ratings. Reserve/waitlist players and non-attending members are blocked from submitting ratings (`NOT_ELIGIBLE`).

### 3.6 Rate-Limiting, Onboarding & Anti-Abuse Invariants (`ADR 0013`)

- **Invite-Bound PIN Setup & `/auth/set-pin`:** `setupInitialPinAction(pin)` requires an authenticated session via `getSessionMember()` and rejects callers whose `pinHash !== null`. Redeeming a personal `/auth/join?token=...` link redirects `pinHash === null` members to `/auth/set-pin`, and authenticated RSC entry points (`/quizzes`, `/quizzes/[id]`, `/quizzes/new`, `/quizzes/[id]/edit`, `/admin`) enforce completion of `/auth/set-pin` before browsing. The public `/auth/login` roster omits member `role`, and the `"admin-marc-login"` convenience token is strictly gated to `NODE_ENV === "development"`.
- **PIN Brute-Force Temporary Cooldowns:** `loginWithPinAction` enforces `RateLimiterPrisma` temporary cooldowns (`pin_member`: 5th failed attempt in 15 min → 15-min cooldown; `pin_ip`: 15th failed attempt in 15 min → 15-min cooldown, or 30th for `pin_ip_unidentified` without proxy IP headers). Successful login clears `pin_member` while leaving `pin_ip` intact.
- **Session Revocation on Admin PIN Reset:** `adminResetMemberPinAction` runs transactionally via `resetMemberPinAndIssueResetInvite` to set `Member.pinHash = null`, revoke all active `Session` rows for that member, and upsert a fresh single-use `Invite` token returned as `/auth/join?token=...`.
- **Tiered Feedback & Upload Protections:** When `ENABLE_FEEDBACK=true`, `submitFeedbackAction` enforces `feedback_ip` (`3/hr`, `feedback_ip_unidentified` `10/hr`) with a `2 MB` screenshot cap for unauthenticated visitors, versus `feedback_member` (`15/hr`) and a `5 MB` cap for authenticated members/guests, before forwarding append-only to external PocketBase (`ADR 0016`). Both feedback screenshots and quiz flyers verify JPEG/PNG/WEBP magic bytes via `detectImageMimeType`, ignoring spoofed client `Content-Type` headers.
- **Post-Auth Blast-Radius Quotas & Route Auth Order:** `createQuizAction` derives `createdById` strictly from `getSessionMember()`, enforces `quiz_member` (`10/hr`), and caps active future `OPEN` quizzes at `50` (`startsAt >= now - 24h`). `addGuestAction` enforces `guest_member` (`15/hr`) and a `10`-guest cap per team inside the `rsvpService` transaction. Both `POST /api/quizzes/upload-flyer` and `POST /api/quizzes/extract` check `401` session auth, then `403` `GUEST` rejection, before `501` capability checks and the shared `15/hr` `flyer_member` quota (`429`).

### 3.7 Guest Lifecycle & Read-Only Invariants (`#C.7`)

- **Zero `Restrict` Foreign-Key Accumulation:** `GUEST` accounts are excluded from `getAllMembers()` (`EnrollMemberDialog` + `/admin` active member count) and rejected inside `rsvpService.adminOverrideAttend` / `adminOverrideDecline`, `registrationService.registerTeam`, `paymentService.toggleFeePayment`, and all mutating Server Actions. Because `GUEST` accounts only ever own `Invite` (`Cascade`) and `Session` (`Cascade`) records inside PostgreSQL (with feedback forwarded statelessly to external PocketBase per `ADR 0016`), `deleteGuestMember` can permanently delete any `GUEST` account cleanly.
- **Explicit Separation of `isReadOnly` vs. `isLocked`:** Read-only UI mode (`isReadOnly = isGuestRole(currentMember.role)`) is kept separate from time/status lockdown (`quizLock.ts`) so guests never see misleading `"Quiz gestart — opstelling definitief"` banners on upcoming quizzes, while registration, outreach, RSVP, edit, add-guest, and post-quiz rating controls remain visibly rendered as disabled `<button type="button" disabled>` elements (never `<a disabled>` links).

---

## 4. Enforcement Layers

1. **Next.js Layout & RSC Page Boundaries:**
   - `src/app/admin/layout.tsx` wraps all `/admin/*` routes using `getSessionMember()`. If an authenticated member has `!currentMember.pinHash`, it redirects to `/auth/set-pin` before enforcing role authorization; if the active session is absent or does not have `role === "ADMIN"`, the application renders `AdminUnauthorizedDialog` preventing navigation.
   - `src/app/quizzes/new/page.tsx` checks `!currentMember` and `!currentMember.pinHash`, then renders a read-only notice card (`"Alleen-lezen gastmodus"`) when `isGuestRole(currentMember.role)` is true.
   - `src/app/quizzes/[id]/edit/page.tsx` redirects non-`ADMIN` sessions (`USER` and `GUEST`) to `/quizzes/${id}`.
2. **Server Action & Route Handler Authorization Guards:**
   - Mutating member Server Actions (`quizActions.ts`, `rsvpActions.ts`, `guestActions.ts`, `registrationActions.ts`, `ratingActions.ts`) validate write capability via `requireWriteMemberSession()` (`src/lib/writeSession.ts`), returning `{ success: false, error: READ_ONLY_GUEST_ERROR }` for `GUEST` sessions.
   - Privileged Server Actions (`adminActions.ts`, `reorderActions.ts`, etc.) enforce `currentMember.role === "ADMIN"`.
   - Mutating flyer API routes (`POST /api/quizzes/upload-flyer`, `POST /api/quizzes/extract`) return `401` when unauthenticated and `403` when `isGuestRole(sessionMember.role)` before capability checks or rate limiting.
3. **Domain Service Invariants:**
   - Critical business constraints (guest ownership, last-admin protection, `GUEST` target rejection in `rsvpService`, `canMutateRole` in `registrationService`/`paymentService`, and `deleteGuestMember` integrity checks) are asserted inside domain services, ensuring integrity regardless of caller origin.
4. **Adaptive UI Adaptation:**
   - Client components inspect `isAdmin` (`effectiveAdmin = isAdmin && !isReadOnly`) to hide admin-only controls, and inspect `isReadOnly` to show the `"Gastmodus (alleen-lezen)"` banner and keep player/registration controls visible in a disabled `<button disabled>` state without layout shifts.
