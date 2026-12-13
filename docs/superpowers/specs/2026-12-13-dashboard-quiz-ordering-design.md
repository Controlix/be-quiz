# Design Document: Dashboard Quiz Ordering by Proximity to Now

- **Date:** 2026-12-13
- **Status:** Draft (Awaiting Partner Approval)
- **Author:** Team & AI Agent
- **Related ADRs:**
  - [ADR 0003: Single Source of Truth for Client State Management](../../adr/0003-single-source-of-truth-for-client-state.md)
  - [ADR 0004: Code Quality and Security Tooling](../../adr/0004-code-quality-and-security-tooling.md)
  - [ADR 0011: Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)

---

## 1. Intent & Work Size

**Work Size:** Small change (`src/components/QuizzesDashboard.tsx`, `tests/components/QuizzesDashboardOrdering.test.tsx`).

Quizzes on the dashboard (`/quizzes`) should always display events closest to "now" at the top of the list:

1. **Upcoming Quizzes ("In Beraad" & "Gepland"):** Ordered chronologically ascending (`startsAt` ASC) so the nearest upcoming events are at the top.
2. **Archived / Past Quizzes ("Archief"):** Ordered chronologically descending (`startsAt` DESC) so the most recently concluded or archived quizzes appear at the top, rather than forcing users to scroll past old quizzes.

---

## 2. Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - In `src/components/QuizzesDashboard.tsx`, ensure `filteredQuizzes` for `activeTab === "ARCHIEF"` is sorted descending by `startsAt` (`new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()`).
  - Keep `IN_BERAAD` and `GEPLAND` ordered ascending by `startsAt` (maintaining existing chronological order).
  - Preserve `initialQuizzes` as the single source of truth without mutating the original array or duplicating state.
- **Non-Goals:**
  - No database schema migrations or changes to `getAllQuizzes()` in `src/services/quizService.ts` (which continues to return quizzes ordered `startsAt: "asc"`).
  - No interactive user sort toggle or dropdown (date proximity is the standard rule).
- **Anti-Goals:**
  - No mutation of `initialQuizzes` in place (e.g., avoid `array.reverse()` or in-place `.sort()` without `.toSorted()` or `.slice().sort()`).
  - Zero new dependencies.

---

## 3. Approaches Considered

1. **Approach 1: Pure Derived Sorting in `QuizzesDashboard.tsx` _(Selected)_**
   - Keep `getAllQuizzes()` returning quizzes ordered `startsAt: "asc"`. In `QuizzesDashboard`, compute:
     ```ts
     const tabQuizzes = initialQuizzes.filter((q) => categorizeQuizForTabs(q) === activeTab);
     const filteredQuizzes =
       activeTab === "ARCHIEF"
         ? [...tabQuizzes].sort(
             (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()
           )
         : tabQuizzes;
     ```
   - Meets the single-source-of-truth invariant: derived purely from `initialQuizzes` and `activeTab` with no parallel state or mutations.
2. **Approach 2: Partition & Sort on Server / Database Queries _(Rejected)_**
   - Splitting `getAllQuizzes()` into multiple queries or returning grouped/sorted arrays from the server complicates the data model and increases server load without benefit for the dashboard list size.

---

## 4. ADR Compliance

- **ADR 0003:** Pure state derivation for filtered and sorted lists directly from `initialQuizzes` without duplicate/parallel state variables or in-place mutations.
- **ADR 0004:** Zero new dependencies, passes all static gates (`typecheck`, `lint`, `format:check`, `knip`).
- **ADR 0011:** High-value unit tests in Vitest (`environment: "node"`) verifying ordering via `renderToStaticMarkup` without brittle source-scraping.
- **New-ADR Trigger Check:** No new runtime dependency, no security/auth/deployment/testing invariant change, no lasting architectural trade-off. **No new ADR required.**

---

## 5. Review Focus & Testing Strategy

1. **`QuizzesDashboardOrdering` (`tests/components/QuizzesDashboardOrdering.test.tsx`):**
   - For `initialTab="ARCHIEF"`, given multiple archived quizzes with distinct dates (`2026-01-01`, `2026-06-01`, `2026-11-01`), verify that the rendered output lists quizzes with the latest date first (`2026-11-01` -> `2026-06-01` -> `2026-01-01`).
   - For `initialTab="IN_BERAAD"` and `initialTab="GEPLAND"`, verify that future quizzes are rendered chronologically ascending (earliest upcoming date first).
2. **Static Gates:**
   - `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`).
