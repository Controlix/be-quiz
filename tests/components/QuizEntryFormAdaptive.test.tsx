import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CapabilitiesProvider } from "@/features/capabilities";
import { QuizEntryForm } from "@/components/QuizEntryForm";

// Mock next/navigation
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("Adaptive Quiz Creation Form", () => {
  it("omits AI scanning tab and Zoek adres button when vision and addressLookup are false, showing split address/venue inputs", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider
        capabilities={{
          vision: false,
          icalExport: false,
          whatsappShare: false,
          emailRegistration: false,
          sharedGoogleCalendar: false,
          feedback: false,
          addressLookup: false,
        }}
      >
        <QuizEntryForm />
      </CapabilitiesProvider>
    );

    expect(html).not.toContain("Flyer Scannen");
    expect(html).not.toContain("Flyer analyseren met AI");
    expect(html).not.toContain("Zoek adres");
    expect(html).toContain("Titel");
    expect(html).toContain("Datum");
    expect(html).toMatch(/<input[^>]*id="quiz-address-input"[^>]*maxLength="200"/);
    expect(html).toMatch(/<input[^>]*id="quiz-venue-name-input"[^>]*maxLength="120"/);
    expect(html).toContain('id="quiz-registration-url-input"');
    expect(html).toContain('id="quiz-registration-note-input"');
    expect(html).toContain('type="file"');
  });

  it("renders AI scanning tab and Zoek adres button when vision and addressLookup are true", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider
        capabilities={{
          vision: true,
          icalExport: false,
          whatsappShare: false,
          emailRegistration: false,
          sharedGoogleCalendar: false,
          feedback: false,
          addressLookup: true,
        }}
      >
        <QuizEntryForm />
      </CapabilitiesProvider>
    );

    expect(html).toContain("Flyer Scannen");
    expect(html).toContain("Zoek adres");
  });
});
