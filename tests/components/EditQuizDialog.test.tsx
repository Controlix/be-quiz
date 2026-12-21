import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EditQuizDialog } from "../../src/components/EditQuizDialog";
import { CapabilitiesProvider } from "../../src/features/capabilities";

const baseCaps = {
  vision: false,
  icalExport: false,
  whatsappShare: false,
  emailRegistration: false,
  sharedGoogleCalendar: false,
  feedback: false,
  addressLookup: false,
};

describe("EditQuizDialog", () => {
  const sampleQuiz = {
    title: "Herfstkwis Gent",
    startsAt: new Date(2026, 10, 20, 20, 15),
    venueName: "Zaal Centrum",
    address: "Korenmarkt 1, 9000 Gent",
    organizerEmail: "info@kwis.be",
    registrationUrl: "https://forms.gle/herfst",
    registrationNote: "Of via WhatsApp bij Marc",
    entryFee: "€5 / persoon",
  };

  it("renders nothing when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <EditQuizDialog isOpen={false} quiz={sampleQuiz} onClose={vi.fn()} onSave={vi.fn()} />
    );
    expect(html).toBe("");
  });

  it("renders pre-populated European date/time, split address/venue inputs, and parsed fee unit when open", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCaps}>
        <EditQuizDialog isOpen={true} quiz={sampleQuiz} onClose={vi.fn()} onSave={vi.fn()} />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Quizgegevens bewerken");
    expect(html).toContain('value="Herfstkwis Gent"');
    expect(html).toContain('value="20/11/2026"');
    expect(html).toContain('value="20:15"');
    expect(html).toMatch(
      /<input[^>]*id="quiz-address-input"[^>]*maxLength="200"[^>]*value="Korenmarkt 1, 9000 Gent"/
    );
    expect(html).toMatch(
      /<input[^>]*id="quiz-venue-name-input"[^>]*maxLength="120"[^>]*value="Zaal Centrum"/
    );
    expect(html).not.toContain("Zoek adres");
    expect(html).toContain('value="info@kwis.be"');
    expect(html).toMatch(
      /<input[^>]*id="quiz-registration-url-input"[^>]*value="https:\/\/forms\.gle\/herfst"/
    );
    expect(html).toMatch(
      /<input[^>]*id="quiz-registration-note-input"[^>]*value="Of via WhatsApp bij Marc"/
    );
    expect(html).toContain('value="5"');
    expect(html).toMatch(/aria-pressed="false"[^>]*>\/ ploeg/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>\/ persoon/);
    expect(html).toContain("Annuleren");
    expect(html).toContain("Opslaan");
  });

  it("renders 'Zoek adres' lookup button when addressLookup capability is enabled", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={{ ...baseCaps, addressLookup: true }}>
        <EditQuizDialog isOpen={true} quiz={sampleQuiz} onClose={vi.fn()} onSave={vi.fn()} />
      </CapabilitiesProvider>
    );
    expect(html).toContain("Zoek adres");
  });

  it("handles null optional fields and legacy freeform entryFee safely", () => {
    const html = renderToStaticMarkup(
      <EditQuizDialog
        isOpen={true}
        quiz={{
          title: "Gratis Kwis",
          startsAt: new Date(2026, 11, 5, 19, 30),
          venueName: "Kaffee De Hoek",
          address: null,
          organizerEmail: null,
          registrationUrl: null,
          registrationNote: null,
          entryFee: "gratis",
        }}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect(html).toContain('value="Gratis Kwis"');
    expect(html).toContain('value="05/12/2026"');
    expect(html).toContain('value="19:30"');
    expect(html).toMatch(/<input[^>]*id="quiz-address-input"[^>]*value=""/);
    expect(html).toMatch(/<input[^>]*id="quiz-venue-name-input"[^>]*value="Kaffee De Hoek"/);
    expect(html).toMatch(/<input[^>]*id="quiz-registration-url-input"[^>]*value=""/);
    expect(html).toMatch(/<input[^>]*id="quiz-registration-note-input"[^>]*value=""/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>\/ ploeg/);
  });
});
