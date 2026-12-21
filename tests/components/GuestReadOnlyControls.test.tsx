import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CapabilitiesProvider } from "@/features/capabilities";
import { RsvpControl } from "@/components/RsvpControl";
import { ActionToolbar } from "@/components/ActionToolbar";
import { QuizRatingWidget } from "@/components/QuizRatingWidget";

const fullCapabilities = {
  vision: false,
  icalExport: true,
  whatsappShare: true,
  emailRegistration: true,
  sharedGoogleCalendar: false,
  feedback: false,
  addressLookup: false,
};

const baseToolbarProps = {
  quizId: "quiz-guest-1",
  quizTitle: "Voorjaarsquiz",
  quizDate: new Date("2026-12-20T20:00:00Z"),
  address: "Gent",
  durationMinutes: 180,
  organizerEmail: "quiz@example.com",
  registrationUrl: "https://forms.gle/guest-test",
  registrationNote: "Inschrijven via het formulier of aan de toog.",
  isPaid: false,
  teamName: "De Kwissers",
  onRegisterToggle: vi.fn(),
  onPaymentToggle: vi.fn(),
};

describe("GuestReadOnlyControls", () => {
  describe("RsvpControl", () => {
    it.each([false, true])(
      "renders disabled RSVP buttons and guest notice (never lock banner) when isReadOnly=true and isLocked=%s",
      (isLocked) => {
        const html = renderToStaticMarkup(
          <RsvpControl
            currentStatus={null}
            onRsvpChange={vi.fn()}
            isLocked={isLocked}
            isReadOnly={true}
          />
        );

        expect(html).toContain("Gastmodus");
        expect(html).toContain("Gastmodus — aanmelden of afmelden is uitgeschakeld");
        expect(html).not.toContain("Quiz gestart — opstelling definitief");
        expect(html).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Ik doe mee[\s\S]*?<\/button>/);
        expect(html).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Kan niet[\s\S]*?<\/button>/);
      }
    );
  });

  describe("ActionToolbar", () => {
    it.each([false, true])(
      "renders disabled action buttons without external registration/outreach hrefs while keeping instructions and calendar links active when isReadOnly=true, isRegistered=false, isLocked=%s",
      (isLocked) => {
        const html = renderToStaticMarkup(
          <CapabilitiesProvider capabilities={fullCapabilities}>
            <ActionToolbar
              {...baseToolbarProps}
              isRegistered={false}
              isLocked={isLocked}
              isReadOnly={true}
            />
          </CapabilitiesProvider>
        );

        expect(html).toContain("Alleen-lezen gastmodus");
        expect(html).not.toContain("Status vergrendeld na starttijd");

        // All registration/outreach/payment buttons must be <button ... disabled
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*>[\s\S]*?Schrijf Ploeg In \(Open Link\)[\s\S]*?<\/button>/
        );
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*>[\s\S]*?Schrijf Ploeg In \(Open Mail\)[\s\S]*?<\/button>/
        );
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*>[\s\S]*?Ingeschreven\? Bevestig registratie[\s\S]*?<\/button>/
        );
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*>[\s\S]*?Kopieer mailtekst[\s\S]*?<\/button>/
        );
        expect(html).not.toContain("cursor-not-allowedborder-");
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*class="[^"]*\bcursor-not-allowed\b[^"]*\bborder-slate-200\b[^"]*"[^>]*>[\s\S]*?Inschrijfgeld[\s\S]*?<\/button>/
        );
        expect(html).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?WhatsApp[\s\S]*?<\/button>/);

        // Must never leak clickable hrefs for registrationUrl, mailto:, or WhatsApp
        expect(html).not.toContain('href="https://forms.gle/guest-test"');
        expect(html).not.toContain('href="mailto:');
        expect(html).not.toContain('href="https://wa.me/');

        // Read-only instructions and calendar links must remain visible and active
        expect(html).toContain("Inschrijfinstructies");
        expect(html).toContain("Inschrijven via het formulier of aan de toog.");
        expect(html).toMatch(
          /<a[^>]*href="https:\/\/calendar\.google\.com\/[^"]*"[^>]*>[\s\S]*?Google Agenda[\s\S]*?<\/a>/
        );
        expect(html).toMatch(
          /<a[^>]*href="\/api\/quizzes\/quiz-guest-1\/calendar\.ics"[^>]*>[\s\S]*?\.ics[\s\S]*?<\/a>/
        );
      }
    );

    it.each([false, true])(
      "renders disabled reopen/cancel registration button when isReadOnly=true, isRegistered=true, isLocked=%s",
      (isLocked) => {
        const html = renderToStaticMarkup(
          <CapabilitiesProvider capabilities={fullCapabilities}>
            <ActionToolbar
              {...baseToolbarProps}
              isRegistered={true}
              isPaid={true}
              paidByName="Bob"
              isLocked={isLocked}
              isReadOnly={true}
            />
          </CapabilitiesProvider>
        );

        expect(html).toContain("Alleen-lezen gastmodus");
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*>[\s\S]*?Inschrijving heropenen \/ annuleren[\s\S]*?<\/button>/
        );
        expect(html).not.toContain("cursor-not-allowedborder-");
        expect(html).toMatch(
          /<button[^>]*disabled[^>]*class="[^"]*\bcursor-not-allowed\b[^"]*\bborder-emerald-200\b[^"]*"[^>]*>[\s\S]*?Betaald ✓[\s\S]*?<\/button>/
        );
        expect(html).not.toContain('href="https://forms.gle/guest-test"');
        expect(html).not.toContain('href="mailto:');
        expect(html).not.toContain('href="https://wa.me/');
      }
    );
  });

  describe("QuizRatingWidget", () => {
    it("renders disabled 5-star controls, guest notice, and team score summary on concluded quiz", () => {
      const html = renderToStaticMarkup(
        <QuizRatingWidget
          quizId="q1"
          isConcluded={true}
          isEligible={false}
          isCancelled={false}
          isReadOnly={true}
          summary={{ average: 4.3, count: 3, totalEligible: 4, userScore: null }}
        />
      );

      expect(html).toContain("Hoe was deze quiz?");
      expect(html).toContain("Gastmodus — beoordelen is uitgeschakeld");
      expect(html).not.toContain("Jouw stem");
      expect(html).toContain("Teamscore: ★ 4.3 / 5 (3 van 4 spelers gestemd)");

      const disabledStars = html.match(
        /<button[^>]*role="radio"[^>]*aria-checked="false"[^>]*disabled[^>]*>/g
      );
      expect(disabledStars).toHaveLength(5);
    });

    it("renders 'Nog geen beoordelingen' when summary has zero votes in guest mode", () => {
      const html = renderToStaticMarkup(
        <QuizRatingWidget
          quizId="q1"
          isConcluded={true}
          isEligible={false}
          isCancelled={false}
          isReadOnly={true}
          summary={{ average: null, count: 0, totalEligible: 4, userScore: null }}
        />
      );

      expect(html).toContain("Hoe was deze quiz?");
      expect(html).toContain("Gastmodus — beoordelen is uitgeschakeld");
      expect(html).toContain("Nog geen beoordelingen");
    });
  });
});
