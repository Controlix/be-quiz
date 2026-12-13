# Dashboard Quiz Ordering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Order quizzes on the dashboard (`/quizzes`) by chronological proximity to "now": ascending (`startsAt` ASC) for upcoming tabs ("In Beraad", "Gepland") and descending (`startsAt` DESC) for the "Archief" tab.

**Architecture:** Pure derived state inside `QuizzesDashboard.tsx` (`filteredQuizzes`). Keep the underlying `initialQuizzes` array intact as the single source of truth without in-place mutations.

**Tech Stack:** Next.js (App Router, Client Component), TypeScript, React, Vitest (`environment: "node"`), `react-dom/server` (`renderToStaticMarkup`).

**Spec:** `docs/superpowers/specs/2026-12-13-dashboard-quiz-ordering-design.md`

## Global Constraints

- Zero database schema migrations or changes to `getAllQuizzes()` in `src/services/quizService.ts`.
- Zero new npm dependencies or environment variables.
- Strictly pure state derivations; do not mutate `initialQuizzes` in place.
- All tests must run in Vitest under Node.js (`environment: "node"`) using `renderToStaticMarkup`.

## Review Focus

- **Archief Ordering by Proximity:** Ensure the most recently concluded quiz appears first in the DOM when `activeTab === "ARCHIEF"`.
- **Upcoming Tabs Ordering:** Ensure `IN_BERAAD` and `GEPLAND` maintain chronological ascending order (earliest upcoming quiz first).
- **Array Immutability:** Verify `initialQuizzes` is not mutated in place when switching tabs or sorting.
- **Empty & Single-Item Tabs:** Ensure tabs with 0 or 1 quizzes render correctly without runtime exceptions.
- **Equal Dates / Timestamps:** Ensure deterministic ordering when multiple quizzes share the exact same `startsAt`.

---

### Task 1: Dashboard Quiz Ordering by Proximity

**Files:**

- Modify: `src/components/QuizzesDashboard.tsx`
- Test: `tests/components/QuizzesDashboardOrdering.test.tsx`

**Interfaces:**

- Consumes: `DashboardQuizItem` from `src/components/QuizzesDashboard.tsx`, `categorizeQuizForTabs` from `src/components/TimelineTabs.tsx`.
- Produces: `filteredQuizzes` sorted descending by `startsAt` when `activeTab === "ARCHIEF"`, and ascending otherwise.

- [x] **Step 1: Write the failing unit tests in `tests/components/QuizzesDashboardOrdering.test.tsx`**

Create `tests/components/QuizzesDashboardOrdering.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QuizzesDashboard, DashboardQuizItem } from "@/components/QuizzesDashboard";

function makeQuiz(
  id: string,
  title: string,
  startsAt: string,
  status: "OPEN" | "CANCELLED" | "ARCHIVED" = "OPEN",
  registeredAt: string | null = null
): DashboardQuizItem {
  return {
    id,
    title,
    startsAt,
    status,
    team: {
      name: "Test Team",
      maxTeamSize: 4,
      registeredAt,
      rsvps: [],
    },
  };
}

describe("QuizzesDashboard Ordering", () => {
  it("renders archived quizzes sorted descending by startsAt (most recent first)", () => {
    const quizzes = [
      makeQuiz("q1", "Archived Jan 2026", "2026-01-10T19:00:00.000Z", "ARCHIVED"),
      makeQuiz("q2", "Archived Nov 2026", "2026-11-20T19:00:00.000Z", "ARCHIVED"),
      makeQuiz("q3", "Archived Jun 2026", "2026-06-15T19:00:00.000Z", "ARCHIVED"),
    ];

    const html = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={quizzes} initialTab="ARCHIEF" />
    );

    const idxNov = html.indexOf("Archived Nov 2026");
    const idxJun = html.indexOf("Archived Jun 2026");
    const idxJan = html.indexOf("Archived Jan 2026");

    expect(idxNov).toBeGreaterThanOrEqual(0);
    expect(idxJun).toBeGreaterThanOrEqual(0);
    expect(idxJan).toBeGreaterThanOrEqual(0);

    expect(idxNov).toBeLessThan(idxJun);
    expect(idxJun).toBeLessThan(idxJan);
  });

  it("renders upcoming quizzes ('IN_BERAAD' and 'GEPLAND') in chronological ascending order", () => {
    const quizzes = [
      makeQuiz("q1", "Upcoming Later Dec 2027", "2027-12-20T19:00:00.000Z", "OPEN"),
      makeQuiz("q2", "Upcoming Soon Jan 2027", "2027-01-15T19:00:00.000Z", "OPEN"),
      makeQuiz(
        "q3",
        "Planned Later Dec 2027",
        "2027-12-25T19:00:00.000Z",
        "OPEN",
        "2027-01-01T00:00:00.000Z"
      ),
      makeQuiz(
        "q4",
        "Planned Soon Feb 2027",
        "2027-02-10T19:00:00.000Z",
        "OPEN",
        "2027-01-01T00:00:00.000Z"
      ),
    ];

    const htmlInBeraad = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={quizzes} initialTab="IN_BERAAD" />
    );
    const idxSoonBeraad = htmlInBeraad.indexOf("Upcoming Soon Jan 2027");
    const idxLaterBeraad = htmlInBeraad.indexOf("Upcoming Later Dec 2027");
    expect(idxSoonBeraad).toBeLessThan(idxLaterBeraad);

    const htmlGepland = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={quizzes} initialTab="GEPLAND" />
    );
    const idxSoonGepland = htmlGepland.indexOf("Planned Soon Feb 2027");
    const idxLaterGepland = htmlGepland.indexOf("Planned Later Dec 2027");
    expect(idxSoonGepland).toBeLessThan(idxLaterGepland);
  });

  it("does not mutate the initialQuizzes prop array", () => {
    const quizzes = [
      makeQuiz("q1", "Archived Jan", "2026-01-10T19:00:00.000Z", "ARCHIVED"),
      makeQuiz("q2", "Archived Nov", "2026-11-20T19:00:00.000Z", "ARCHIVED"),
    ];
    const clone = [...quizzes];

    renderToStaticMarkup(<QuizzesDashboard initialQuizzes={quizzes} initialTab="ARCHIEF" />);

    expect(quizzes[0].id).toBe(clone[0].id);
    expect(quizzes[1].id).toBe(clone[1].id);
  });

  it("handles empty arrays and single-item tabs gracefully", () => {
    const htmlEmpty = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={[]} initialTab="ARCHIEF" />
    );
    expect(htmlEmpty).toContain("Nog geen quizzen gepland");

    const singleQuiz = [makeQuiz("q1", "Lone Quiz", "2026-05-01T19:00:00.000Z", "ARCHIVED")];
    const htmlSingle = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={singleQuiz} initialTab="ARCHIEF" />
    );
    expect(htmlSingle).toContain("Lone Quiz");
  });

  it("preserves stable relative order when multiple quizzes have identical startsAt timestamps", () => {
    const quizzes = [
      makeQuiz("q1", "Identical First", "2026-06-01T19:00:00.000Z", "ARCHIVED"),
      makeQuiz("q2", "Identical Second", "2026-06-01T19:00:00.000Z", "ARCHIVED"),
    ];

    const html = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={quizzes} initialTab="ARCHIEF" />
    );
    const idxFirst = html.indexOf("Identical First");
    const idxSecond = html.indexOf("Identical Second");
    expect(idxFirst).toBeLessThan(idxSecond);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/QuizzesDashboardOrdering.test.tsx`
Expected: FAIL because `ARCHIEF` currently renders in ascending order (`Quiz A Jan 2026` first).

- [x] **Step 3: Implement derived sorting in `src/components/QuizzesDashboard.tsx`**

Update lines 128-129 in `src/components/QuizzesDashboard.tsx`:

```tsx
const tabQuizzes = initialQuizzes.filter((q) => categorizeQuizForTabs(q) === activeTab);
const filteredQuizzes = [...tabQuizzes].sort((a, b) => {
  const timeA = new Date(a.startsAt).getTime();
  const timeB = new Date(b.startsAt).getTime();
  return activeTab === "ARCHIEF" ? timeB - timeA : timeA - timeB;
});
```

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/QuizzesDashboardOrdering.test.tsx`
Expected: PASS.

- [x] **Step 5: Run full project verification & static gates**

Run: `npm run check:all`
Expected: All checks pass (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
