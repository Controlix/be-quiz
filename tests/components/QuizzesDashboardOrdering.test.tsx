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
