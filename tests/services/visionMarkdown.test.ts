import { describe, it, expect } from "vitest";
import { parseVisionExtractionResponse } from "../../src/services/visionService";

describe("Vision Extraction Markdown Handling", () => {
  it("parses JSON wrapped in markdown code blocks with venueName and address", () => {
    const rawAiOutput =
      "```json\n" +
      JSON.stringify({
        title: "Café Quiz",
        date: "2026-11-20",
        time: "20:00",
        venueName: "Turnzaal",
        address: "Opwijksestraat 22, 9280 Lebbeke",
        maxTeamSize: 4,
        entryFee: "€20 / ploeg",
      }) +
      "\n```";

    const result = parseVisionExtractionResponse(rawAiOutput);
    expect(result.isValid).toBe(true);
    expect(result.data.title).toBe("Café Quiz");
    expect(result.data.venueName).toBe("Turnzaal");
    expect(result.data.address).toBe("Opwijksestraat 22, 9280 Lebbeke");
  });
});
