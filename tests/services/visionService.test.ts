import { describe, it, expect } from "vitest";
import { parseVisionExtractionResponse } from "../../src/services/visionService";

describe("Vision Extraction Validation & Error Handling", () => {
  it("flags missing location or maxTeamSize as invalid", () => {
    const rawAiOutput = JSON.stringify({
      title: "Café Quiz",
      date: "2026-11-20",
      time: "20:00",
      location: null,
      maxTeamSize: null,
      organizerEmail: "info@cafe.be",
    });
    const result = parseVisionExtractionResponse(rawAiOutput);
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toContain("location");
    expect(result.missingFields).toContain("maxTeamSize");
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
      location: "Markt 1, Gent",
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
        location: "Markt 1, Gent",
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
      expect(result.data.location).toBe("Markt 1, Gent");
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
