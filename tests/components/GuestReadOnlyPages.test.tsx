import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QuizzesDashboard, DashboardQuizItem } from "@/components/QuizzesDashboard";
import { QuizDetailClient, QuizDetailQuizInput } from "@/components/QuizDetailClient";
import { CapabilitiesProvider } from "@/features/capabilities";

const fullCapabilities = {
  vision: true,
  icalExport: true,
  whatsappShare: true,
  emailRegistration: true,
  sharedGoogleCalendar: true,
  feedback: false,
  addressLookup: false,
};

function findButtonHtmlByLabel(html: string, label: string): string | null {
  const buttons = html.split("<button");
  for (let i = 1; i < buttons.length; i++) {
    const endIdx = buttons[i].indexOf("</button>");
    if (endIdx !== -1) {
      const segment = `<button${buttons[i].slice(0, endIdx + "</button>".length)}`;
      if (segment.includes(label)) {
        return segment;
      }
    }
  }
  return null;
}

function makeDashboardQuiz(overrides: Partial<DashboardQuizItem> = {}): DashboardQuizItem {
  return {
    id: "quiz-dash-1",
    title: "Lente Kwis",
    startsAt: new Date(Date.now() + 86_400_000),
    venueName: "Parochiezaal",
    address: null,
    entryFee: "€20 / ploeg",
    status: "OPEN",
    team: {
      name: "De Quizvrienden",
      maxTeamSize: 4,
      registeredAt: null,
      paidAt: null,
      rsvps: [],
    },
    ...overrides,
  };
}

function makeDetailQuiz(overrides: Partial<QuizDetailQuizInput> = {}): QuizDetailQuizInput {
  return {
    id: "quiz-detail-1",
    title: "Grote Zomerquiz",
    startsAt: new Date(Date.now() + 86_400_000),
    durationMinutes: 180,
    venueName: "Zaal Centrum",
    address: null,
    organizerEmail: "org@quiz.be",
    registrationUrl: "https://forms.gle/zomerquiz",
    registrationNote: "Inschrijven via formulier of aan de toog",
    entryFee: "€20 / ploeg",
    flyerImageUrl: "/uploads/flyer.png",
    status: "OPEN",
    team: {
      id: "team-1",
      name: "De Quizvrienden",
      maxTeamSize: 4,
      registeredAt: null,
      paidAt: null,
      rsvps: [
        {
          id: "rsvp-1",
          memberId: "member-1",
          member: { id: "member-1", name: "Alice" },
          status: "ATTENDING",
          createdAt: new Date("2026-01-01T10:00:00Z"),
        },
      ],
    },
    ...overrides,
  };
}

describe("Guest Read-Only Pages", () => {
  describe("QuizzesDashboard (isReadOnly: true)", () => {
    it("renders guest banner, disabled Nieuwe Quiz button, omits Beheer link, and keeps Afmelden active", () => {
      const html = renderToStaticMarkup(
        <QuizzesDashboard
          initialQuizzes={[makeDashboardQuiz()]}
          isAdmin={false}
          isReadOnly={true}
        />
      );

      expect(html).toContain("Gastmodus (alleen-lezen)");
      expect(html).not.toContain('href="/quizzes/new"');
      expect(findButtonHtmlByLabel(html, "Nieuwe Quiz")).toContain("disabled");
      expect(html).not.toContain("Beheer");
      expect(html).not.toContain('href="/admin"');
      expect(html).toContain('href="/auth/logout"');
      expect(html).toContain('title="Afmelden"');
    });

    it("renders Eerste Quiz Toevoegen as a disabled button instead of link when initialQuizzes is empty", () => {
      const html = renderToStaticMarkup(
        <QuizzesDashboard initialQuizzes={[]} isAdmin={false} isReadOnly={true} />
      );

      expect(html).toContain("Gastmodus (alleen-lezen)");
      expect(html).not.toContain('href="/quizzes/new"');
      expect(findButtonHtmlByLabel(html, "Nieuwe Quiz")).toContain("disabled");
      expect(findButtonHtmlByLabel(html, "Eerste Quiz Toevoegen")).toContain("disabled");
      expect(html).not.toContain("Beheer");
      expect(html).toContain('href="/auth/logout"');
    });
  });

  describe("QuizDetailClient (isReadOnly: true)", () => {
    it("renders guest banner, disabled Bewerken and + Gast toevoegen, read-only RsvpControl & ActionToolbar, and active flyer button on future open quiz", () => {
      const html = renderToStaticMarkup(
        <CapabilitiesProvider capabilities={fullCapabilities}>
          <QuizDetailClient
            quiz={makeDetailQuiz()}
            currentMemberId="guest-1"
            currentMemberName="Gast Speler"
            isAdmin={false}
            isReadOnly={true}
          />
        </CapabilitiesProvider>
      );

      expect(html).toContain("Gastmodus (alleen-lezen)");
      expect(findButtonHtmlByLabel(html, "Bewerken")).toContain("disabled");
      expect(findButtonHtmlByLabel(html, "+ Gast toevoegen")).toContain("disabled");

      // RsvpControl read-only wiring
      expect(html).toContain("Gastmodus — aanmelden of afmelden is uitgeschakeld");
      expect(findButtonHtmlByLabel(html, "Ik doe mee")).toContain("disabled");
      expect(findButtonHtmlByLabel(html, "Kan niet")).toContain("disabled");

      // ActionToolbar read-only wiring
      expect(html).toContain("Alleen-lezen gastmodus");
      expect(findButtonHtmlByLabel(html, "Schrijf Ploeg In (Open Link)")).toContain("disabled");

      // Flyer lightbox trigger remains active (not disabled)
      const flyerButton = findButtonHtmlByLabel(html, "Bekijk volledige flyer");
      expect(flyerButton).not.toBeNull();
      expect(flyerButton).not.toContain("disabled");
    });

    it("omits Bewerken/+ Gast toevoegen and lock notice, keeps Inschrijfinstructies/disabled ActionToolbar, and renders 5 disabled rating stars on concluded past quiz", () => {
      const pastStart = new Date(Date.now() - 5 * 60 * 60 * 1000);
      const html = renderToStaticMarkup(
        <CapabilitiesProvider capabilities={fullCapabilities}>
          <QuizDetailClient
            quiz={makeDetailQuiz({
              startsAt: pastStart,
              durationMinutes: 180,
            })}
            currentMemberId="guest-1"
            currentMemberName="Gast Speler"
            isAdmin={false}
            isReadOnly={true}
            initialRatingSummary={{
              average: 4.3,
              count: 3,
              totalEligible: 4,
              userScore: null,
            }}
          />
        </CapabilitiesProvider>
      );

      expect(html).toContain("Gastmodus (alleen-lezen)");
      expect(html).not.toContain("Bewerken");
      expect(html).not.toContain("+ Gast toevoegen");

      // RsvpControl shows guest notice instead of locked-after-start notice
      expect(html).not.toContain("Quiz gestart — opstelling definitief");
      expect(html).toContain("Gastmodus — aanmelden of afmelden is uitgeschakeld");

      // ActionToolbar keeps Inschrijfinstructies & disabled buttons visible instead of locked banner
      expect(html).not.toContain("Status vergrendeld na starttijd");
      expect(html).toContain("Inschrijfinstructies");
      expect(html).toContain("Inschrijven via formulier of aan de toog");
      expect(findButtonHtmlByLabel(html, "Schrijf Ploeg In (Open Link)")).toContain("disabled");

      // QuizRatingWidget renders 5 disabled rating stars
      expect(html).toContain("Gastmodus — beoordelen is uitgeschakeld");
      const starButtons = [1, 2, 3, 4, 5].map((star) =>
        findButtonHtmlByLabel(html, `aria-label="${star} sterren"`)
      );
      for (const starButton of starButtons) {
        expect(starButton).toContain('role="radio"');
        expect(starButton).toContain("disabled");
      }
    });
  });
});
