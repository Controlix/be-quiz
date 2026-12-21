import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CapabilitiesProvider } from "@/features/capabilities";
import { QuizDetailClient } from "@/components/QuizDetailClient";
import { FlyerLightbox } from "@/components/FlyerLightbox";

describe("QuizDetailClient Flyer Display", () => {
  const baseQuiz = {
    id: "quiz-1",
    title: "Pubquiz De Vagant",
    startsAt: new Date("2026-11-20T20:00:00Z"),
    address: "Gent",
    durationMinutes: 180,
    entryFee: "€20 / ploeg",
    team: {
      id: "team-1",
      name: "De Kwissers",
      maxTeamSize: 4,
      registeredAt: null,
      paidAt: null,
      rsvps: [],
    },
  };

  const defaultCaps = {
    vision: false,
    icalExport: false,
    whatsappShare: false,
    emailRegistration: false,
    sharedGoogleCalendar: false,
    feedback: false,
    addressLookup: false,
  };

  it("renders interactive flyer trigger and keeps lightbox closed initially when flyerImageUrl is present", () => {
    const quizWithFlyer = {
      ...baseQuiz,
      flyerImageUrl: "/uploads/quiz-flyer-poster.jpg",
    };

    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={defaultCaps}>
        <QuizDetailClient
          quiz={quizWithFlyer}
          currentMemberId="member-1"
          currentMemberName="Marc"
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain('src="/uploads/quiz-flyer-poster.jpg"');
    expect(html).toContain('alt="Flyer voor Pubquiz De Vagant"');
    expect(html).toContain('aria-label="Bekijk volledige flyer"');
    expect(html).toContain("Bekijk volledige flyer");
    expect(html).not.toContain('role="dialog"');
    // Ensure <h2> title overlay is not nested inside the <button>
    expect(html).toMatch(/<button[^>]*aria-label="Bekijk volledige flyer"/);
    expect(html).not.toMatch(
      /<button[^>]*aria-label="Bekijk volledige flyer"[^>]*>(?:(?!<\/button>)[\s\S])*<h2/
    );
    expect(html).toContain("<h2");
  });

  it.each([undefined, null])(
    "renders default gradient banner without lightbox trigger when quiz.flyerImageUrl is %s",
    (flyerImageUrl) => {
      const html = renderToStaticMarkup(
        <CapabilitiesProvider capabilities={defaultCaps}>
          <QuizDetailClient
            quiz={{ ...baseQuiz, flyerImageUrl }}
            currentMemberId="member-1"
            currentMemberName="Marc"
          />
        </CapabilitiesProvider>
      );

      expect(html).not.toContain("<img");
      expect(html).not.toContain("Bekijk volledige flyer");
      expect(html).not.toContain('role="dialog"');
      expect(html).toContain("🏆");
    }
  );
});

describe("FlyerLightbox", () => {
  it("renders nothing when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <FlyerLightbox
        isOpen={false}
        imageUrl="/uploads/quiz-flyer-poster.jpg"
        title="Pubquiz De Vagant"
        onClose={() => {}}
      />
    );
    expect(html).toBe("");
  });

  it("renders accessible full uncropped flyer dialog without extra footer links when isOpen is true", () => {
    const html = renderToStaticMarkup(
      <FlyerLightbox
        isOpen={true}
        imageUrl="/uploads/quiz-flyer-poster.jpg"
        title="Pubquiz De Vagant"
        onClose={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Volledige flyer voor Pubquiz De Vagant"');
    expect(html).toContain('aria-label="Sluiten"');
    expect(html).toContain("Sluiten");
    expect(html).toContain('src="/uploads/quiz-flyer-poster.jpg"');
    expect(html).toContain('alt="Volledige flyer voor Pubquiz De Vagant"');
    expect(html).toContain("object-contain");
    expect(html).not.toContain("Origineel openen");
  });
});
