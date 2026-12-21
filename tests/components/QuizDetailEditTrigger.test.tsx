import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QuizDetailClient } from "../../src/components/QuizDetailClient";
import { CapabilitiesProvider } from "../../src/features/capabilities";

const caps = {
  vision: false,
  icalExport: false,
  whatsappShare: false,
  emailRegistration: false,
  sharedGoogleCalendar: false,
  feedback: false,
  addressLookup: false,
};

function makeQuiz(overrides: Partial<any> = {}) {
  return {
    id: "quiz-edit-1",
    title: "Zomerquiz",
    startsAt: new Date(Date.now() + 86400000),
    durationMinutes: 180,
    venueName: "Zaal Centrum",
    address: null,
    organizerEmail: "org@quiz.be",
    entryFee: "€20 / ploeg",
    status: "OPEN",
    team: {
      id: "team-1",
      name: "De Kwissers",
      maxTeamSize: 4,
      registeredAt: null,
      paidAt: null,
      rsvps: [],
    },
    ...overrides,
  };
}

describe("QuizDetailClient Edit Trigger Visibility", () => {
  it("shows Bewerken button for regular USER on an open future quiz", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={caps}>
        <QuizDetailClient quiz={makeQuiz()} currentMemberId="user-1" isAdmin={false} />
      </CapabilitiesProvider>
    );
    expect(html).toContain("Bewerken");
  });

  it("hides Bewerken button for regular USER on started, CANCELLED, or ARCHIVED quizzes", () => {
    for (const locked of [
      makeQuiz({ startsAt: new Date(Date.now() - 60000) }),
      makeQuiz({ status: "CANCELLED" }),
      makeQuiz({ status: "ARCHIVED" }),
    ]) {
      const html = renderToStaticMarkup(
        <CapabilitiesProvider capabilities={caps}>
          <QuizDetailClient quiz={locked} currentMemberId="user-1" isAdmin={false} />
        </CapabilitiesProvider>
      );
      expect(html).not.toContain("Bewerken");
    }
  });

  it("keeps Bewerken button visible for ADMIN on started, CANCELLED, or ARCHIVED quizzes", () => {
    for (const locked of [
      makeQuiz({ startsAt: new Date(Date.now() - 60000) }),
      makeQuiz({ status: "CANCELLED" }),
      makeQuiz({ status: "ARCHIVED" }),
    ]) {
      const html = renderToStaticMarkup(
        <CapabilitiesProvider capabilities={caps}>
          <QuizDetailClient quiz={locked} currentMemberId="admin-1" isAdmin={true} />
        </CapabilitiesProvider>
      );
      expect(html).toContain("Bewerken");
    }
  });

  it("passes registrationUrl and registrationNote from quiz through to ActionToolbar", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={caps}>
        <QuizDetailClient
          quiz={makeQuiz({
            registrationUrl: "https://forms.gle/zomerquiz",
            registrationNote: "Of aan de toog",
          })}
          currentMemberId="user-1"
          isAdmin={false}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Schrijf Ploeg In (Open Link)");
    expect(html).toContain("Google Formulier");
    expect(html).toContain("Of aan de toog");
  });

  it("renders separate venueName and address spans plus clean SSR 1-tap Route link without app-switcher clutter when address is present", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={caps}>
        <QuizDetailClient
          quiz={makeQuiz({
            venueName: "Turnzaal",
            address: "Opwijksestraat 22, 9280 Lebbeke",
          })}
          currentMemberId="user-1"
          isAdmin={false}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Turnzaal");
    expect(html).toContain("Opwijksestraat 22, 9280 Lebbeke");
    expect(html).toContain(
      "https://www.google.com/maps/search/?api=1&amp;query=Opwijksestraat%2022%2C%209280%20Lebbeke"
    );
    expect(html).toContain("Route");
    expect(html).not.toContain("Google Maps");
    expect(html).not.toContain("Apple Maps");
    expect(html).not.toContain("Waze");
    expect(html).not.toContain("Standaard (Android)");
  });

  it("renders venueName and omits Route link entirely when address is null", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={caps}>
        <QuizDetailClient
          quiz={makeQuiz({
            venueName: "Bij Peter thuis",
            address: null,
          })}
          currentMemberId="user-1"
          isAdmin={false}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Bij Peter thuis");
    expect(html).not.toContain("google.com/maps");
    expect(html).not.toContain("maps.apple.com");
    expect(html).not.toContain("waze.com");
    expect(html).not.toContain(">Route<");
  });
});
