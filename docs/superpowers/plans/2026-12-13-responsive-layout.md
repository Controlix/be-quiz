# App-Wide Responsive Tablet, Landscape & Desktop Layout (`#F.6`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: Per repository `AGENTS.md` ("No Git Commits Without Explicit Consent"), do **not** run `git commit` unless the user explicitly consents.

**Goal:** Deliver a real responsive layout across every route in `be-quiz` (mobile landscape, tablet portrait/landscape, desktop) while keeping phone portrait (`<640px`) unchanged and maintaining zero horizontal overflow and zero WCAG 2.0/2.1 A/AA violations.

**Architecture:** Expand `<main>` in `RootLayout` progressively (`w-full sm:max-w-2xl md:max-w-4xl lg:max-w-6xl`), add a Tailwind v4 `@custom-variant landscape-short` rule in `src/app/globals.css` for rotated phones (`max-height: 500px`), and equip each route with tailored responsive grids or comfortable form caps (`QuizDetailClient` uses `contents md:block` + `order-*` so mobile portrait order and desktop split columns stay independent). Verification uses pure Node `renderToStaticMarkup` tests in Vitest plus 4-viewport Playwright bounding-box, overflow, and Axe checks.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript 6, Tailwind CSS v4 (`@tailwindcss/postcss`), Prettier (`prettier-plugin-tailwindcss`), Vitest 5 (`environment: "node"`), Playwright + `@axe-core/playwright`.

**Spec:** `docs/superpowers/specs/2026-12-13-responsive-layout-design.md`

## Global Constraints

- Phone portrait (`< 640px`) single-column layout, thumb-friendly interaction, and visual order must remain functionally and visually unchanged.
- `TimelineTabs` (`In Beraad`, `Gepland`, `Archief`) must remain visible on every viewport directly below the dashboard header, spanning full width (`w-full`) cleanly across wider screens.
- Dashboard quiz cards must render in chronological Z-pattern row-major order (`startsAt` ascending for `IN_BERAAD`/`GEPLAND`, descending for `ARCHIEF`), never inverse-N column order.
- Zero new npm dependencies; zero changes to domain services, Prisma schema, Server Actions, or `rsvpReducer` (`ADR 0001`, `ADR 0003`).
- Vitest must remain `environment: "node"` using `renderToStaticMarkup` (never `jsdom`, `@testing-library/react`, or `fs.readFileSync` source-scraping regexes) (`ADR 0011`, `ADR 0015`).
- Zero horizontal overflow (`scrollWidth <= innerWidth`) and zero WCAG 2.0/2.1 A/AA violations across `390×844`, `844×390`, `768×1024`, and `1280×800`.

## Review Focus

- **Long team names or quiz titles overflowing `390px` portrait or widening CSS Grid tracks:** `QuizzesDashboard` header and `QuizCard` must use `min-w-0` and `truncate` / `shrink-0` so long text clips cleanly without pushing action buttons or expanding grid columns (pinned in Task 1 + Task 4).
- **`QuizDetailClient` mobile portrait order shifting when adding desktop split columns:** `<768px` must render `Flyer -> Meta -> Rating -> RsvpControl -> Guest/Enroll -> TeamLineup -> ActionToolbar` in exact portrait sequence while `md:+` splits into two independent columns without cross-row gaps (pinned in Task 2 + Task 4).
- **Equal-height row cards stretching inner elements or trapping empty states in 1 column:** `QuizCard` and `AdminFeedbackClient` must wrap upper content in a grouped `<div>` so `justify-between` only pins the bottom bar, and empty states must render outside the multi-column grid (pinned in Task 1 + Task 3).
- **Rotated smartphones (`844×390`) crowding flyers, headers, or `/auth/login` PIN controls below the fold:** `@custom-variant landscape-short` must compact banner height (`landscape-short:max-h-36`) and auth hero spacing cleanly while passing `format:check` via `"tailwindStylesheet": "./src/app/globals.css"` (pinned in Task 1, Task 2, Task 3 + Task 4).
- **Backward compatibility of existing Playwright E2E specs (`auth-routing.spec.ts`, `quiz-rsvp-edit.spec.ts`):** `seedE2eState()` must preserve its default single-quiz behavior while a separate helper (`seedMultiQuizE2eState()`) seeds 4 `IN_BERAAD` quizzes for multi-column bounding-box tests (pinned in Task 4).

---

### Task 1: Root Shell, Short-Landscape Variant & Dashboard Z-Pattern Grid

**Files:**

- Modify: `src/app/globals.css:1-11`
- Modify: `.prettierrc.json:1-8`
- Modify: `src/app/layout.tsx:53-65`
- Modify: `src/components/TimelineTabs.tsx:31-49`
- Modify: `src/components/QuizzesDashboard.tsx:39-191`
- Modify: `src/components/QuizCard.tsx:74-128`
- Create: `tests/components/ResponsiveLayout.test.tsx`

**Interfaces:**

- Produces: `@custom-variant landscape-short` in `src/app/globals.css` (available to all TSX components in Tasks 1–3).
- Preserves: `RootLayout`, `QuizzesDashboard`, `QuizCard`, and `TimelineTabs` exported prop signatures unchanged.

- [x] **Step 1: Write the failing Vitest component tests for RootLayout shell and Dashboard grid**

Create `tests/components/ResponsiveLayout.test.tsx` covering `RootLayout` progressive shell widths, `TimelineTabs` visibility + width cap, `QuizzesDashboard` multi-column Z-order grid, and `QuizCard` equal-height flex wrapper (`h-full`, `flex-col justify-between`, grouped upper body, no `mb-3`).

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout from "@/app/layout";
import { QuizzesDashboard, DashboardQuizItem } from "@/components/QuizzesDashboard";
import { QuizCard } from "@/components/QuizCard";

vi.mock("@/lib/auth", () => ({
  getSessionMember: vi.fn().mockResolvedValue(null),
  requireAdminSession: vi.fn().mockResolvedValue({ id: "admin-1", name: "Marc", role: "ADMIN" }),
}));

vi.mock("@/services/quizService", () => ({
  getConfiguredTeamName: vi.fn().mockResolvedValue("Onze Quizploeg"),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/quizzes",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}));

vi.mock("@/features/capabilities", async () => {
  const actual =
    await vi.importActual<typeof import("@/features/capabilities")>("@/features/capabilities");
  return {
    ...actual,
    getCapabilities: vi.fn(() => ({
      vision: true,
      icalExport: true,
      whatsappShare: true,
      emailRegistration: true,
      sharedGoogleCalendar: false,
    })),
  };
});

function makeDashboardQuiz(id: string, title: string, startsAt: string): DashboardQuizItem {
  return {
    id,
    title,
    startsAt,
    location: "Zaal Centrum, Gent met een hele lange locatietekst",
    status: "OPEN",
    team: {
      name: "Onze Quizploeg",
      maxTeamSize: 4,
      registeredAt: null,
      paidAt: null,
      rsvps: [],
    },
  };
}

describe("ResponsiveLayout — RootShell & Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("RootLayout expands main shell progressively without locking to max-w-md", async () => {
    const element = await RootLayout({ children: <div>Page Body</div> });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("sm:max-w-2xl");
    expect(html).toContain("md:max-w-4xl");
    expect(html).toContain("lg:max-w-6xl");
    expect(html).not.toMatch(/<main[^>]*max-w-md/);
  });

  it("QuizzesDashboard renders TimelineTabs capped cleanly above a 1->2->3 column Z-order grid", () => {
    const quizzes = [
      makeDashboardQuiz("q1", "Quiz Eerst", "2027-01-10T19:00:00.000Z"),
      makeDashboardQuiz("q2", "Quiz Tweede", "2027-02-10T19:00:00.000Z"),
      makeDashboardQuiz("q3", "Quiz Derde", "2027-03-10T19:00:00.000Z"),
    ];

    const html = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={quizzes} teamName="Super Lange Quizploegnaam" isAdmin />
    );

    expect(html).toContain("In Beraad");
    expect(html).toContain("Gepland");
    expect(html).toContain("Archief");
    expect(html).toContain("w-full");
    expect(html).not.toContain("sm:max-w-md");
    expect(html).toContain("grid-cols-1");
    expect(html).toContain("sm:grid-cols-2");
    expect(html).toContain("lg:grid-cols-3");
    expect(html).toContain("truncate");
    expect(html.indexOf("Quiz Eerst")).toBeLessThan(html.indexOf("Quiz Tweede"));
    expect(html.indexOf("Quiz Tweede")).toBeLessThan(html.indexOf("Quiz Derde"));

    const emptyHtml = renderToStaticMarkup(<QuizzesDashboard initialQuizzes={[]} />);
    expect(emptyHtml).not.toContain("sm:grid-cols-2");
  });

  it("QuizCard stretches to equal row height without bottom margin mb-3", () => {
    const html = renderToStaticMarkup(
      <QuizCard
        quiz={{
          id: "q1",
          title: "Test Quiz",
          startsAt: new Date("2027-01-10T19:00:00.000Z"),
          location: "Gent",
          status: "OPEN",
          team: {
            name: "Ploeg",
            maxTeamSize: 4,
            registeredAt: null,
            paidAt: null,
            rsvps: [],
          },
        }}
      />
    );

    expect(html).toContain("h-full");
    expect(html).toContain("flex-col");
    expect(html).toContain("justify-between");
    expect(html).not.toContain("mb-3 rounded-2xl");
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/ResponsiveLayout.test.tsx`
Expected: FAIL because `RootLayout` still uses `max-w-md`, `QuizzesDashboard` lacks `sm:grid-cols-2` / `lg:grid-cols-3`, and `QuizCard` still uses `mb-3`.

- [x] **Step 3: Implement `@custom-variant landscape-short`, Prettier config, RootLayout shell, and Dashboard grid**

1. In `src/app/globals.css`, add `@custom-variant landscape-short (@media (orientation: landscape) and (max-height: 500px));` right after `@import "tailwindcss";`.
2. In `.prettierrc.json`, add `"tailwindStylesheet": "./src/app/globals.css"`.
3. In `src/app/layout.tsx`, update `<main>` classes to `relative flex min-h-screen w-full flex-col bg-white shadow-sm sm:max-w-2xl sm:border-x sm:border-slate-200 md:max-w-4xl lg:max-w-6xl`.
4. In `src/components/TimelineTabs.tsx`, update the tab bar wrapper to `mb-4 flex w-full rounded-xl bg-slate-100 p-1 text-sm font-medium landscape-short:mb-3`.
5. In `src/components/QuizzesDashboard.tsx`:
   - Outer wrapper: `flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16`.
   - Header: `mb-4 flex flex-wrap items-center justify-between gap-3 pt-2 landscape-short:mb-2 landscape-short:pt-0`, with `min-w-0` on both the left flex container and the inner `<div>` wrapping `<h1>`, `truncate` on `<h1>`, and `shrink-0` on the trophy icon box and right button group.
   - `DashboardQuizList`: keep empty-state blocks outside the grid (`mx-auto max-w-md` for the zero-quizzes card) and wrap `<QuizCard />` items in `<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">`.
6. In `src/components/QuizCard.tsx`:
   - `<Link href={...} className="block h-full">`.
   - Card container: `flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md active:scale-[0.99]`.
   - Group the card header + date/location rows inside `<div className="space-y-2">` (with `min-w-0` on the title container, `min-w-0 break-words` on `<h3>`, and `min-w-0` on the location row) so only the bottom capacity/payment footer pins to the bottom.

- [x] **Step 4: Run Vitest tests to verify Task 1 passes**

Run: `npx vitest run tests/components/ResponsiveLayout.test.tsx tests/components/AppFooter.test.tsx tests/components/QuizzesDashboardHeader.test.tsx tests/components/QuizzesDashboardOrdering.test.tsx`
Expected: PASS (all assertions green).

---

### Task 2: Quiz Detail Split-View & Portrait Order Preservation

**Files:**

- Modify: `src/components/RsvpControl.tsx:18-20`
- Modify: `src/components/TeamLineup.tsx:158-160`
- Modify: `src/components/QuizRatingWidget.tsx:62-64,83-85`
- Modify: `src/components/QuizDetailClient.tsx:342-524`
- Modify: `tests/components/ResponsiveLayout.test.tsx`

**Interfaces:**

- Consumes: `@custom-variant landscape-short` from Task 1 (`src/app/globals.css`).
- Preserves: `QuizDetailClient`, `RsvpControl`, `TeamLineup`, `QuizRatingWidget`, and `ActionToolbar` prop signatures unchanged; removes standalone root `mb-4` from `RsvpControl`, `TeamLineup`, and `QuizRatingWidget` so parent spacing owns gaps cleanly.

- [x] **Step 1: Write the failing Vitest tests for QuizDetailClient split-view & portrait DOM order**

Append tests to `tests/components/ResponsiveLayout.test.tsx` verifying:

1. `RsvpControl`, `TeamLineup`, and `QuizRatingWidget` do not carry root `mb-4`.
2. `QuizDetailClient` renders the outer `flex flex-col gap-4 md:grid md:grid-cols-12 md:items-start md:gap-6` container, two `contents md:block` column wrappers (`md:col-span-6 lg:col-span-7` and `md:col-span-6 lg:col-span-5`), compact `landscape-short:max-h-36` / `landscape-short:h-24` banner classes, and mobile portrait `order-1`..`order-7` (`md:order-none`) preserving `Flyer -> Meta -> Rating -> RSVP -> Guest/Enroll -> Lineup -> ActionToolbar` ordering on `<768px`.

```tsx
import { QuizDetailClient } from "@/components/QuizDetailClient";
import { RsvpControl } from "@/components/RsvpControl";
import { TeamLineup } from "@/components/TeamLineup";
import { QuizRatingWidget } from "@/components/QuizRatingWidget";
import { CapabilitiesProvider } from "@/features/capabilities";

describe("ResponsiveLayout — QuizDetailClient Split-View & Child Margins", () => {
  it("RsvpControl, TeamLineup, and QuizRatingWidget omit standalone root mb-4", () => {
    const rsvpHtml = renderToStaticMarkup(
      <RsvpControl currentStatus="ATTENDING" onRsvpChange={() => {}} />
    );
    const lineupHtml = renderToStaticMarkup(<TeamLineup attendees={[]} maxTeamSize={4} />);
    const ratingHtml = renderToStaticMarkup(
      <QuizRatingWidget
        quizId="q1"
        summary={{ average: 4.5, count: 2, userScore: 5, totalEligible: 4 }}
        isConcluded={true}
        isEligible={true}
      />
    );

    expect(rsvpHtml).not.toMatch(/^<div[^>]*\bmb-4\b/);
    expect(lineupHtml).not.toMatch(/^<div[^>]*\bmb-4\b/);
    expect(ratingHtml).not.toMatch(/^<div[^>]*\bmb-4\b/);
  });

  it("QuizDetailClient renders md:grid-cols-12 split columns with contents md:block and mobile order-1..7", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider
        capabilities={{
          vision: false,
          icalExport: true,
          whatsappShare: true,
          emailRegistration: true,
          sharedGoogleCalendar: false,
        }}
      >
        <QuizDetailClient
          quiz={{
            id: "q1",
            title: "Herfstquiz",
            startsAt: "2025-01-10T19:00:00.000Z",
            durationMinutes: 180,
            location: "Gent",
            flyerImageUrl: "/uploads/flyer.jpg",
            entryFee: "€20 / ploeg",
            team: {
              id: "t1",
              name: "Onze Quizploeg",
              maxTeamSize: 4,
              registeredAt: null,
              paidAt: null,
              rsvps: [],
            },
          }}
          currentMemberId="m1"
          currentMemberName="Marc"
          isAdmin={true}
          initialRatingSummary={{ average: 4, count: 1, userScore: null, totalEligible: 4 }}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("md:grid-cols-12");
    expect(html).toContain("contents");
    expect(html).toContain("md:block");
    expect(html).toContain("md:col-span-6");
    expect(html).toContain("lg:col-span-7");
    expect(html).toContain("lg:col-span-5");
    expect(html).toContain("landscape-short:max-h-36");
    for (const cls of [
      "order-1",
      "order-2",
      "order-3",
      "order-4",
      "order-5",
      "order-6",
      "order-7",
      "md:order-none",
    ]) {
      expect(html).toContain(cls);
    }
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/ResponsiveLayout.test.tsx`
Expected: FAIL on root `mb-4` checks and `md:grid-cols-12` / `contents md:block` / `order-*` assertions.

- [x] **Step 3: Update `RsvpControl`, `TeamLineup`, `QuizRatingWidget`, and `QuizDetailClient`**

1. Remove `mb-4` from root `<div>` in `src/components/RsvpControl.tsx:19`, `src/components/TeamLineup.tsx:159`, and `src/components/QuizRatingWidget.tsx:63,84`.
2. In `src/components/QuizDetailClient.tsx`:
   - Outer page wrapper: `flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16`.
   - Top nav bar: `mb-4 flex flex-wrap items-center justify-between gap-2 pt-1 landscape-short:mb-2`.
   - Main body wrapper: `<div className="flex flex-col gap-4 md:grid md:grid-cols-12 md:items-start md:gap-6">`.
   - Left column wrapper (`<div className="contents md:col-span-6 md:block md:space-y-4 lg:col-span-7">`):
     - `order-1 md:order-none` wrapper on Flyer Banner (`max-h-64 w-full object-cover object-top landscape-short:max-h-36`) / Default Gradient Banner (`h-32 landscape-short:h-24`), removing standalone `mb-4`.
     - `order-2 md:order-none` on Meta Details Card (removing `mb-4`, keeping `min-w-0 break-words` on location).
     - `order-3 md:order-none` wrapper on `<QuizRatingWidget />` (when `ratingSummary` exists).
     - `order-7 md:order-none` wrapper on `<ActionToolbar />`.
   - Right column wrapper (`<div className="contents md:col-span-6 md:block md:space-y-4 lg:col-span-5">`):
     - `order-4 md:order-none` wrapper on `<RsvpControl />`.
     - `order-5 md:order-none` on Guest & Admin Member Addition button row (removing `mb-4`, only rendered when `!isLockedForUser`).
     - `order-6 md:order-none` wrapper on `<TeamLineup />`.

- [x] **Step 4: Run Vitest tests to verify Task 2 passes**

Run: `npx vitest run tests/components/ResponsiveLayout.test.tsx tests/components/QuizDetailFlyer.test.tsx tests/components/QuizDetailDeclined.test.tsx tests/components/QuizDetailEditTrigger.test.tsx tests/components/QuizDetailEnroll.test.tsx tests/components/QuizRatingWidget.test.tsx tests/components/TeamLineupDeclined.test.tsx tests/components/TeamLineupGuests.test.tsx`
Expected: PASS (all assertions green).

---

### Task 3: Responsive Forms, Admin Views & Auth Compact Landscape

**Files:**

- Modify: `src/app/quizzes/new/page.tsx:18-33`
- Modify: `src/components/QuizEntryForm.tsx:145-275`
- Modify: `src/components/EditQuizClient.tsx:61-77`
- Modify: `src/app/admin/page.tsx:19-130`
- Modify: `src/app/admin/members/page.tsx:23-40`
- Modify: `src/components/MemberRosterClient.tsx:203-379`
- Modify: `src/app/admin/feedback/page.tsx:25-43`
- Modify: `src/components/AdminFeedbackClient.tsx:169-372`
- Modify: `src/app/admin/settings/page.tsx:18-35`
- Modify: `src/app/auth/login/page.tsx:10-22`
- Modify: `src/app/auth/set-pin/page.tsx:17-31`
- Modify: `tests/components/ResponsiveLayout.test.tsx`

**Interfaces:**

- Consumes: `@custom-variant landscape-short` (`src/app/globals.css`) and widened shell (`src/app/layout.tsx`) from Task 1.
- Preserves: `QuizMetadataFields.tsx` unchanged (compatible with both `QuizEntryForm` and `EditQuizDialog`).

- [x] **Step 1: Write the failing Vitest tests for New Quiz, Edit Quiz, Admin Hub, Members, Feedback, Settings, and Auth pages**

Append tests to `tests/components/ResponsiveLayout.test.tsx` (adding clean mocks for `@/lib/db`, `next/navigation`, and `@/services/memberService` only where SSR pages import them) verifying:

1. `QuizEntryForm`: renders `md:grid-cols-12`, left flyer column (`md:col-span-5`), and right form column (`md:col-span-7`).
2. `EditQuizClient`: caps settings panel at `max-w-2xl`.
3. `AdminHomePage` (`/admin`): renders responsive hub grid (`md:grid-cols-2`, `lg:grid-cols-3`) and `h-full` cards.
4. `MemberRosterClient`: renders `md:grid-cols-12` 2-column split (`md:col-span-5` add/reset, `md:col-span-7` admins/members) and `flex-wrap` / `min-w-0` safety on rows/headers.
5. `AdminFeedbackClient`: renders filter tabs capped at `sm:max-w-lg`, `md:grid-cols-2` feedback grid with `h-full flex-col justify-between` cards, and empty-state block outside the 2-col grid.
6. `AdminSettingsPage` (`/admin/settings`), `LoginPage` (`/auth/login`), and `SetPinPage` (`/auth/set-pin`): render `max-w-xl` on settings and `landscape-short:py-3` on auth pages.

```tsx
import { QuizEntryForm } from "@/components/QuizEntryForm";
import { EditQuizClient } from "@/components/EditQuizClient";
import { MemberRosterClient } from "@/components/MemberRosterClient";
import { AdminFeedbackClient } from "@/components/AdminFeedbackClient";
import AdminHomePage from "@/app/admin/page";
import AdminSettingsPage from "@/app/admin/settings/page";
import LoginPage from "@/app/auth/login/page";
import SetPinPage from "@/app/auth/set-pin/page";
import { getSessionMember } from "@/lib/auth";

vi.mock("@/lib/db", () => ({
  prisma: {
    feedback: { count: vi.fn().mockResolvedValue(2) },
    member: { count: vi.fn().mockResolvedValue(6) },
    teamSetting: { findUnique: vi.fn().mockResolvedValue({ defaultTeamName: "Onze Quizploeg" }) },
  },
}));

vi.mock("@/services/memberService", () => ({
  getLoginMembers: vi.fn().mockResolvedValue([{ id: "m1", name: "Marc", hasPin: true }]),
}));

describe("ResponsiveLayout — Forms, Admin & Auth", () => {
  it("QuizEntryForm renders 2-col split and EditQuizClient caps width at max-w-2xl", () => {
    const entryHtml = renderToStaticMarkup(
      <CapabilitiesProvider
        capabilities={{
          vision: true,
          icalExport: false,
          whatsappShare: false,
          emailRegistration: false,
          sharedGoogleCalendar: false,
        }}
      >
        <QuizEntryForm />
      </CapabilitiesProvider>
    );
    expect(entryHtml).toContain("md:grid-cols-12");
    expect(entryHtml).toContain("md:col-span-5");
    expect(entryHtml).toContain("md:col-span-7");

    const editHtml = renderToStaticMarkup(
      <EditQuizClient quizId="q1" teamId="t1" currentCapacity={4} />
    );
    expect(editHtml).toContain("max-w-2xl");
  });

  it("AdminHomePage, MemberRosterClient, AdminFeedbackClient, AdminSettingsPage, and LoginPage render responsive layouts", async () => {
    const adminHtml = renderToStaticMarkup(await AdminHomePage());
    expect(adminHtml).toContain("md:grid-cols-2");
    expect(adminHtml).toContain("lg:grid-cols-3");
    expect(adminHtml).toContain("h-full");

    const membersHtml = renderToStaticMarkup(
      <MemberRosterClient
        initialMembers={[
          { id: "m1", name: "Marc", role: "ADMIN" },
          { id: "m2", name: "Sarah", role: "USER" },
        ]}
        currentMemberId="m1"
      />
    );
    expect(membersHtml).toContain("md:grid-cols-12");
    expect(membersHtml).toContain("md:col-span-5");
    expect(membersHtml).toContain("md:col-span-7");
    expect(membersHtml).toContain("min-w-0");

    const feedbackHtml = renderToStaticMarkup(
      <AdminFeedbackClient
        initialFeedbacks={[
          {
            id: "f1",
            category: "BUG",
            message: "Knop springt over",
            pageUrl: "/quizzes",
            isResolved: false,
            createdAt: "2026-12-10T12:00:00.000Z",
            member: { id: "m1", name: "Marc" },
          },
        ]}
      />
    );
    expect(feedbackHtml).toContain("w-full");
    expect(feedbackHtml).not.toContain("sm:max-w-lg");
    expect(feedbackHtml).toContain("md:grid-cols-2");
    expect(feedbackHtml).toContain("h-full");

    const emptyFeedbackHtml = renderToStaticMarkup(<AdminFeedbackClient initialFeedbacks={[]} />);
    expect(emptyFeedbackHtml).not.toContain("md:grid-cols-2");

    const settingsHtml = renderToStaticMarkup(await AdminSettingsPage());
    expect(settingsHtml).toContain("max-w-xl");

    const loginHtml = renderToStaticMarkup(await LoginPage());
    expect(loginHtml).toContain("landscape-short:py-3");

    vi.mocked(getSessionMember).mockResolvedValueOnce({
      id: "m2",
      name: "Sarah",
      role: "USER",
      pinHash: null,
    } as never);
    const setPinHtml = renderToStaticMarkup(await SetPinPage());
    expect(setPinHtml).toContain("landscape-short:py-3");
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/ResponsiveLayout.test.tsx`
Expected: FAIL on missing `md:grid-cols-12`, `max-w-2xl`, `lg:grid-cols-3`, `sm:max-w-lg`, `max-w-xl`, and `landscape-short:py-3`.

- [x] **Step 3: Implement responsive layouts across Forms, Admin, and Auth components/pages**

1. `src/app/quizzes/new/page.tsx`: use `p-4 pb-20 sm:px-6 landscape-short:pb-16` on outer container.
2. `src/components/QuizEntryForm.tsx`: render `<div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start md:gap-6">` with left column `<div className="space-y-4 md:col-span-5">` (tabs + `FlyerUploader` / flyer preview) and right column `<div className="space-y-4 md:col-span-7">` (errorBanner + form).
3. `src/components/EditQuizClient.tsx`: outer container `flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16`; wrap the settings card in `mx-auto w-full max-w-2xl`.
4. `src/app/admin/page.tsx`: outer container `p-4 pb-20 sm:px-6 landscape-short:pb-16`; navigation cards wrapper `grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 lg:grid-cols-3`, adding `h-full` to each `<Link>`, `min-w-0` on the card inner text `<div>`, and `flex-wrap gap-2` on card header badges.
5. `src/app/admin/members/page.tsx`: outer container `p-4 pb-20 sm:px-6 landscape-short:pb-16`.
6. `src/components/MemberRosterClient.tsx`: wrap `<div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start md:gap-6">` and the 3 dialogs (`ConfirmDialog` ×2, `AlertDialog`) inside a fragment `<>...</>` so dialogs stay outside grid tracks; left `<div className="space-y-4 md:col-span-5">` (Add Member + Reset URL cards), right `<div className="space-y-4 md:col-span-7">` (Beheerders + Leden cards), with `flex-wrap gap-2` on section headers and `min-w-0` / `truncate` + `flex-wrap gap-2` on member rows.
7. `src/app/admin/feedback/page.tsx`: outer container `p-4 pb-20 sm:px-6 landscape-short:pb-16`.
8. `src/components/AdminFeedbackClient.tsx`: keep Status Filter Tabs and Category Sub-Filters full width (`w-full`) above the grid; render empty state outside grid (`mx-auto max-w-md` or full width); render non-empty `filtered` list inside `<div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">`; each card uses `flex h-full flex-col justify-between` with upper body wrapped in `<div className="space-y-3">` so only the bottom Action Toolbar pins to the bottom.
9. `src/app/admin/settings/page.tsx`: outer container `p-4 pb-20 sm:px-6 landscape-short:pb-16`; wrap `<TeamSettingsClient />` in `<div className="mx-auto w-full max-w-xl">`.
10. `src/app/auth/login/page.tsx` and `src/app/auth/set-pin/page.tsx`: add `landscape-short:py-3` on outer wrapper and `landscape-short:mb-3` / `landscape-short:h-12 landscape-short:w-12` on the hero icon box.

- [x] **Step 4: Run Vitest tests to verify Task 3 passes**

Run: `npx vitest run tests/components/ResponsiveLayout.test.tsx tests/components/QuizEntryFormAdaptive.test.tsx tests/ui/adminFeedbackView.test.tsx tests/components/TeamSettingsClient.test.tsx tests/ui/adminNav.test.tsx tests/ui/memberRoster.test.ts`
Expected: PASS (all assertions green).

---

### Task 4: Multi-Viewport Playwright Geometry, Overflow, WCAG A/AA & Full Quality Gates

**Files:**

- Modify: `tests/e2e-browser/helpers/e2eDb.ts:13-80`
- Modify: `tests/e2e-browser/a11y-viewports.spec.ts:1-78`

**Interfaces:**

- Consumes: Responsive layouts from Tasks 1–3.
- Produces: `seedMultiQuizE2eState(): Promise<E2eSeedResult>` in `tests/e2e-browser/helpers/e2eDb.ts` (keeping `seedE2eState()` unchanged for `auth-routing.spec.ts` and `quiz-rsvp-edit.spec.ts`).

- [x] **Step 1: Extend `tests/e2e-browser/helpers/e2eDb.ts` with `seedMultiQuizE2eState()`**

Keep `seedE2eState()` intact (seeding 1 quiz `"E2E Café Quiz"`). Add `seedMultiQuizE2eState()` that calls `seedE2eState()` and creates 3 additional future `IN_BERAAD` quizzes (`+14d`, `+21d`, `+28d`, titled `"E2E Zondag Quiz"`, `"E2E Kwisavond"`, `"E2E Finale Quiz"`), returning the soonest `quizId` (`"E2E Café Quiz"` at `+7d`). Also seed 1 sample `feedback` row so `/admin/feedback` renders cards during Playwright checks.

- [x] **Step 2: Expand `tests/e2e-browser/a11y-viewports.spec.ts` to 4 viewports, 9 routes, and bounding-box geometry assertions**

1. Update `VIEWPORTS` to include:
   - `{ name: "mobile-portrait", width: 390, height: 844 }`
   - `{ name: "mobile-landscape", width: 844, height: 390 }`
   - `{ name: "tablet", width: 768, height: 1024 }`
   - `{ name: "desktop", width: 1280, height: 800 }`
2. Call `seedMultiQuizE2eState()` in `beforeAll`.
3. Check `scrollWidth <= innerWidth` and zero `@axe-core/playwright` WCAG 2.0/2.1 A/AA violations across `/auth/login`, `/quizzes`, `/quizzes/${quizId}`, `/quizzes/new`, `/quizzes/${quizId}/edit`, `/admin`, `/admin/members`, `/admin/feedback`, `/admin/settings` at all 4 viewports.
4. Add explicit bounding-box layout geometry tests:
   - **Dashboard `/quizzes` Z-pattern columns:**
     - At `390×844` (`mobile-portrait`): cards `0..3` stack vertically (`box1.y > box0.y`, same `x`).
     - At `768×1024` (`tablet`): cards `0` & `1` share row 1 (`Math.abs(box1.y - box0.y) < 4`, `box1.x > box0.x`) and card `2` starts row 2 (`box2.y > box0.y`).
     - At `1280×800` (`desktop`): cards `0`, `1`, `2` share row 1 (`box0.x < box1.x < box2.x`, matching `y`) and card `3` starts row 2 (`box3.y > box0.y`).
   - **Quiz Detail `/quizzes/[id]` split-view vs portrait order:**
     - Locate the heading `"Opstelling"` card (`TeamLineup`) and the `"Ploeg Inschrijving"` card (`ActionToolbar`) and the Meta card (`Gent`).
     - At `390×844`: `lineupBox.y > metaBox.y` and `actionBox.y > lineupBox.y` (exact portrait order preserved).
     - At `768×1024` and `1280×800`: `lineupBox.x > metaBox.x` (side-by-side split view).

- [x] **Step 3: Format, run full static & unit checks (`npm run check:all`)**

Run: `npm run format:write && npm run check:all`
Expected: `typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, and `knip:prod` all exit `0`.

- [x] **Step 4: Build production bundle & run Playwright E2E suite (`npm run test:e2e`)**

Run:
`DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/prisma migrate deploy && DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e" ./node_modules/.bin/next build && npm run test:e2e`
Expected: All Playwright tests (including `auth-routing.spec.ts`, `quiz-rsvp-edit.spec.ts`, and all 4-viewport overflow, Axe, and geometry checks in `a11y-viewports.spec.ts`) PASS.
