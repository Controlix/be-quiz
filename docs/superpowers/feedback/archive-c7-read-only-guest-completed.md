# Archive: Completed Read-Only Guest / Explorer Access (`#C.7`)

- **Completion Date:** 2026-12-19
- **Release Status:** Unreleased (ready for merge / release closeout)
- **Focus:** Read-Only Guest User Accounts (`Role.GUEST`), Disabled-but-Visible UI, Server-Side Write Isolation, and Clean Guest Lifecycle Management

---

## Completed Items

### #C.7 Read-Only Guest / Explorer Access

- **Original Backlog Item:** Section C, Item 7 (`#C.7`)
- **Status:** Completed
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-19-read-only-guest-access-design.md`](../specs/2026-12-19-read-only-guest-access-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-19-read-only-guest-access.md`](../plans/2026-12-19-read-only-guest-access.md)
  - ADR Amendment: [`docs/adr/0008-role-based-authorization-over-granular-permissions.md`](../../adr/0008-role-based-authorization-over-granular-permissions.md)
- **Changes Delivered:**
  - **Prisma `Role.GUEST` Enum & Migration (`prisma/schema.prisma`, `prisma/migrations/20261219000000_add_guest_role/migration.sql`):** Extended `enum Role` with `GUEST`, preserving single-table `Member` / `Invite` / `Session` onboarding and `ADR 0013` `/auth/login` payload privacy (`getLoginMembers()`).
  - **Server-Side Isolation (`src/lib/auth.ts`, `src/lib/writeSession.ts`, `src/actions/`, `src/services/`, `src/app/api/quizzes/`):** Enforced `requireWriteMemberSession()` across all 9 mutating non-admin Server Actions, `GUEST` target/actor guards in `rsvpService`, `registrationService`, and `paymentService`, `getAllMembers()` guest exclusion, and `401` → `403` guards on `upload-flyer` and `extract` synced with `docs/api/openapi.yaml`.
  - **Admin Guest Management (`/admin/members`, `MemberRosterClient.tsx`, `adminActions.ts`, `/admin`):** Added `Teamlid` / `Gast (alleen-lezen)` invite selection, dedicated **Gasten** roster section, non-destructive `GUEST` → `USER` promotion, PIN reset, and clean transactional `deleteGuestMember` hard deletion (`Invite`/`Session` cascade, `Feedback` `SetNull`).
  - **Disabled-but-Visible UI (`QuizzesDashboard`, `QuizDetailClient`, `RsvpControl`, `ActionToolbar`, `QuizRatingWidget`, `/quizzes/new`):** Separated `isReadOnly` from `isLocked`, rendered `"Gastmodus (alleen-lezen)"` banners and `disabled` controls (converting registration/mailto/WhatsApp links to `<button type="button" disabled>`), kept `FlyerLightbox` and calendar export links active, and added `/quizzes/new` read-only guard.
  - **Verification:** Passed `npm run check:all` (108 Vitest files / 484 tests, `typecheck`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) and `npm run test:e2e` (16/16 Playwright + Axe WCAG AA tests).
