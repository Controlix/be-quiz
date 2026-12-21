import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QuizCard } from "../../src/components/QuizCard";

describe("QuizCard Rating Badge & Location Display", () => {
  const dummyQuiz: any = {
    id: "q1",
    title: "Past Quiz Night",
    startsAt: new Date(Date.now() - 86400000),
    venueName: "Turnzaal",
    address: "Opwijksestraat 22, 9280 Lebbeke",
    status: "OPEN",
    team: { maxTeamSize: 4, registeredAt: new Date(), rsvps: [] },
  };

  it("renders formatted location text cleanly with zero nested <a> tags", () => {
    const html = renderToStaticMarkup(
      <QuizCard quiz={dummyQuiz} rating={{ average: 4.3, count: 3 }} />
    );
    expect(html).toContain("★ 4.3");
    expect(html).toContain("Turnzaal · Opwijksestraat 22, 9280 Lebbeke");
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).not.toContain("google.com/maps");
    expect(html).not.toContain("geo:0,0");
  });

  it("omits rating badge when rating is null or count is 0", () => {
    const html = renderToStaticMarkup(<QuizCard quiz={dummyQuiz} rating={null} />);
    expect(html).not.toContain("★");
  });

  it("omits rating badge when quiz is cancelled even if rating is present", () => {
    const cancelledQuiz: any = {
      ...dummyQuiz,
      status: "CANCELLED",
    };
    const html = renderToStaticMarkup(
      <QuizCard quiz={cancelledQuiz} rating={{ average: 4.3, count: 3 }} />
    );
    expect(html).not.toContain("★");
    expect(html).toContain("Geannuleerd");
  });
});
