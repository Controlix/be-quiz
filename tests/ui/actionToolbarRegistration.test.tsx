import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CapabilitiesProvider } from "@/features/capabilities";
import { ActionToolbar } from "@/components/ActionToolbar";

const baseCapabilities = {
  vision: false,
  icalExport: false,
  whatsappShare: false,
  emailRegistration: true,
  sharedGoogleCalendar: false,
  feedback: false,
  addressLookup: false,
};

const baseProps = {
  quizId: "quiz-1",
  quizTitle: "Voorjaarsquiz",
  quizDate: new Date("2026-12-10T20:00:00Z"),
  organizerEmail: "quiz@example.com",
  isPaid: false,
  teamName: "Onze Quizploeg",
  onRegisterToggle: vi.fn(),
  onPaymentToggle: vi.fn(),
};

describe("ActionToolbar - Decoupled Registration", () => {
  it("renders unified confirmation control and open badge when unregistered with emailRegistration enabled", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCapabilities}>
        <ActionToolbar {...baseProps} isRegistered={false} />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Nog open");
    expect(html).toContain("Ingeschreven? Bevestig registratie");
    expect(html).not.toContain("Mail verzonden? Bevestig registratie");
    expect(html).not.toContain("Inschrijving heropenen / annuleren");
  });

  it("renders unified confirmation label without mail controls when emailRegistration is disabled", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={{ ...baseCapabilities, emailRegistration: false }}>
        <ActionToolbar {...baseProps} isRegistered={false} />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Ingeschreven? Bevestig registratie");
    expect(html).not.toContain("Mail verzonden? Bevestig registratie");
  });

  it("renders registered badge and cancel/reopen button when isRegistered is true", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCapabilities}>
        <ActionToolbar {...baseProps} isRegistered={true} />
      </CapabilitiesProvider>
    );

    expect(html).toContain("✓ Ingeschreven");
    expect(html).toContain("Inschrijving heropenen / annuleren");
    expect(html).not.toContain("Ingeschreven? Bevestig registratie");
  });

  it("renders external Facebook link and suppresses mail controls when emailRegistration is true without organizerEmail", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCapabilities}>
        <ActionToolbar
          {...baseProps}
          organizerEmail={undefined}
          registrationUrl="https://www.facebook.com/events/99"
          isRegistered={false}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Schrijf Ploeg In (Open Link)");
    expect(html).toContain("Facebook");
    expect(html).not.toContain("Schrijf Ploeg In (Open Mail)");
    expect(html).not.toContain("Kopieer mailtekst");
    expect(html).toContain("Ingeschreven? Bevestig registratie");
    expect(html).not.toContain("Mail verzonden? Bevestig registratie");
  });

  it("renders registration note box and suppresses mail controls when only registrationNote is present", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCapabilities}>
        <ActionToolbar
          {...baseProps}
          organizerEmail={undefined}
          registrationNote="Inschrijven aan de toog"
          isRegistered={false}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Inschrijfinstructies");
    expect(html).toContain("Inschrijven aan de toog");
    expect(html).not.toContain("Schrijf Ploeg In (Open Mail)");
    expect(html).toContain("Ingeschreven? Bevestig registratie");
    expect(html).not.toContain("Mail verzonden? Bevestig registratie");
  });

  it("renders link, mail, and note together with multi-channel subtitle when all are configured", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCapabilities}>
        <ActionToolbar
          {...baseProps}
          registrationUrl="https://forms.gle/abc"
          registrationNote="Vermeld teamnaam"
          isRegistered={false}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Kies een inschrijfmethode");
    expect(html).toContain("Schrijf Ploeg In (Open Link)");
    expect(html).toContain("Schrijf Ploeg In (Open Mail)");
    expect(html).toContain("Inschrijfinstructies");
    expect(html).toContain("Vermeld teamnaam");
    expect(html).toContain("Ingeschreven? Bevestig registratie");
    expect(html).not.toContain("Mail verzonden? Bevestig registratie");
  });

  it("hides external links and notes behind lock message when isLocked is true", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={baseCapabilities}>
        <ActionToolbar
          {...baseProps}
          registrationUrl="https://forms.gle/abc"
          registrationNote="Inschrijven aan de toog"
          isRegistered={false}
          isLocked={true}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Inschrijving afgesloten");
    expect(html).toContain("Status vergrendeld na starttijd");
    expect(html).not.toContain("Schrijf Ploeg In (Open Link)");
    expect(html).not.toContain("Inschrijven aan de toog");
  });
});
