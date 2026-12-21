import { describe, it, expect } from "vitest";
import { parseVisionExtractionResponse } from "../../src/services/visionService";

describe("Vision Extraction Validation & Error Handling", () => {
  it("flags missing location or maxTeamSize as invalid only when both venueName and address are missing", () => {
    const rawAiOutput = JSON.stringify({
      title: "Café Quiz",
      date: "2026-11-20",
      time: "20:00",
      venueName: null,
      address: null,
      maxTeamSize: null,
      organizerEmail: "info@cafe.be",
    });
    const result = parseVisionExtractionResponse(rawAiOutput);
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toContain("location");
    expect(result.missingFields).toContain("maxTeamSize");
  });

  it("extracts separate venueName and address, address-only, and venueName-only without flagging location missing", () => {
    const both = parseVisionExtractionResponse(
      JSON.stringify({
        title: "Turnzaal Quiz",
        date: "2026-11-20",
        time: "20:00",
        venueName: "Turnzaal",
        address: "Opwijksestraat 22, 9280 Lebbeke",
        maxTeamSize: 4,
      })
    );
    expect(both.isValid).toBe(true);
    expect(both.missingFields).toEqual([]);
    expect(both.data.venueName).toBe("Turnzaal");
    expect(both.data.address).toBe("Opwijksestraat 22, 9280 Lebbeke");

    const addressOnly = parseVisionExtractionResponse(
      JSON.stringify({
        title: "Straat Quiz",
        date: "2026-11-20",
        time: "20:00",
        venueName: null,
        address: "Markt 1, 9000 Gent",
        maxTeamSize: 4,
      })
    );
    expect(addressOnly.isValid).toBe(true);
    expect(addressOnly.missingFields).toEqual([]);
    expect(addressOnly.data.venueName).toBeUndefined();
    expect(addressOnly.data.address).toBe("Markt 1, 9000 Gent");

    const venueOnly = parseVisionExtractionResponse(
      JSON.stringify({
        title: "Pop-up Quiz",
        date: "2026-11-20",
        time: "20:00",
        venueName: "De Sjalet va Lebbeek",
        address: null,
        maxTeamSize: 4,
      })
    );
    expect(venueOnly.isValid).toBe(true);
    expect(venueOnly.missingFields).toEqual([]);
    expect(venueOnly.data.venueName).toBe("De Sjalet va Lebbeek");
    expect(venueOnly.data.address).toBeUndefined();
  });

  it("falls back from legacy location field to address (with digits) or venueName (without digits)", () => {
    const withDigits = parseVisionExtractionResponse(
      JSON.stringify({
        title: "Legacy Adres",
        date: "2026-11-20",
        time: "20:00",
        location: "Markt 1, Gent",
        maxTeamSize: 4,
      })
    );
    expect(withDigits.isValid).toBe(true);
    expect(withDigits.data.address).toBe("Markt 1, Gent");
    expect(withDigits.data.venueName).toBeUndefined();

    const withoutDigits = parseVisionExtractionResponse(
      JSON.stringify({
        title: "Legacy Zaal",
        date: "2026-11-20",
        time: "20:00",
        location: "Zaal De Bron, Lede",
        maxTeamSize: 4,
      })
    );
    expect(withoutDigits.isValid).toBe(true);
    expect(withoutDigits.data.venueName).toBe("Zaal De Bron, Lede");
    expect(withoutDigits.data.address).toBeUndefined();
  });

  // Review Focus #1: Vision AI 15s Timeout / 5xx Fallback
  it("handles provider timeout or 5xx gracefully without throwing", () => {
    const timeoutResult = parseVisionExtractionResponse("TIMEOUT");
    expect(timeoutResult.isValid).toBe(false);
    expect(timeoutResult.error).toContain("time-out");
  });

  it("extracts trimmed registrationUrl and registrationNote from valid JSON output", () => {
    const rawAiOutput = JSON.stringify({
      title: "De Vagant Quiz",
      date: "2026-11-20",
      time: "20:00",
      venueName: "De Vagant",
      address: "Markt 1, Gent",
      maxTeamSize: 4,
      organizerEmail: "quiz@devagant.be",
      registrationUrl: "  https://forms.gle/abc  ",
      registrationNote: "  Inschrijven via WhatsApp op 0470 12 34 56  ",
      entryFee: "€20 / ploeg",
    });

    const result = parseVisionExtractionResponse(rawAiOutput);
    expect(result.isValid).toBe(true);
    expect(result.missingFields).toEqual([]);
    expect(result.data.registrationUrl).toBe("https://forms.gle/abc");
    expect(result.data.registrationNote).toBe("Inschrijven via WhatsApp op 0470 12 34 56");
  });

  it("ignores null, whitespace-only, and non-string values for registrationUrl and registrationNote", () => {
    const invalidChannelVariants: Array<{ registrationUrl: unknown; registrationNote: unknown }> = [
      { registrationUrl: null, registrationNote: null },
      { registrationUrl: "   ", registrationNote: "   " },
      { registrationUrl: 123, registrationNote: {} },
      { registrationUrl: {}, registrationNote: 123 },
    ];

    for (const variant of invalidChannelVariants) {
      const rawAiOutput = JSON.stringify({
        title: "Café Quiz",
        date: "2026-11-20",
        time: "20:00",
        address: "Markt 1, Gent",
        maxTeamSize: 5,
        registrationUrl: variant.registrationUrl,
        registrationNote: variant.registrationNote,
      });

      const result = parseVisionExtractionResponse(rawAiOutput);
      expect(result.isValid).toBe(true);
      expect(result.missingFields).toEqual([]);
      expect(result.data.title).toBe("Café Quiz");
      expect(result.data.date).toBe("2026-11-20");
      expect(result.data.time).toBe("20:00");
      expect(result.data.address).toBe("Markt 1, Gent");
      expect(result.data.maxTeamSize).toBe(5);
      expect(result.data.registrationUrl).toBeUndefined();
      expect(result.data.registrationNote).toBeUndefined();
    }
  });

  it("rejects unclosed fenced JSON blocks with long trailing whitespace in linear time", () => {
    const adversarialOutput = '```json\n{"title":"Q"}' + " ".repeat(25000);
    const start = performance.now();
    const result = parseVisionExtractionResponse(adversarialOutput);
    const elapsedMs = performance.now() - start;

    expect(result.isValid).toBe(false);
    expect(elapsedMs).toBeLessThan(50);
  });
});
