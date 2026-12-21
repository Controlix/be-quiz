import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { lookupAddressWithGemini } from "@/features/addressLookup/addressLookupService";

function makeGeminiSuccessResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text }],
          },
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

describe("addressLookupService — Gemini Google Search Grounding", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls gemini-3.5-flash-lite with x-goog-api-key header and google_search tool", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        makeGeminiSuccessResponse(
          '```json\n{"found":true,"venueName":"De Sjalet va Lebbeek","address":"Grote Plaats, 9280 Lebbeke","note":"Pop-up winterchalet op de Grote Plaats"}\n```'
        )
      );

    const result = await lookupAddressWithGemini(
      { venueName: "De Sjalet va Lebbeek" },
      "secret-gemini-key"
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-gemini-key");
    expect(typeof init?.body).toBe("string");
    const parsedBody = JSON.parse(init?.body as string);
    expect(parsedBody.tools).toEqual([{ google_search: {} }]);
    expect(parsedBody.generationConfig?.response_mime_type).toBeUndefined();

    expect(result).toEqual({
      ok: true,
      found: true,
      venueName: "De Sjalet va Lebbeek",
      address: "Grote Plaats, 9280 Lebbeke",
      note: "Pop-up winterchalet op de Grote Plaats",
    });
  });

  it("resolves all 6 recorded real Belgian venues accurately including secondary campus context", async () => {
    const cases = [
      {
        input: { venueName: "De Sjalet va Lebbeek" },
        modelJson: {
          found: true,
          venueName: "De Sjalet va Lebbeek",
          address: "Grote Plaats, 9280 Lebbeke, België",
          note: "Winterchalet op de Grote Plaats in Lebbeke",
        },
        expected: {
          ok: true,
          found: true,
          venueName: "De Sjalet va Lebbeek",
          address: "Grote Plaats, 9280 Lebbeke",
          note: "Winterchalet op de Grote Plaats in Lebbeke",
        },
      },
      {
        input: { venueName: "Turnzaal", address: "Opwijksestraat 22 9280 Lebbeke" },
        modelJson: {
          found: true,
          venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)",
          address: "Opwijksestraat 22, 9280 Lebbeke",
          note: "Turnzaal van vestigingsplaats Het Puzzeltje van GBS De Puzzel",
        },
        expected: {
          ok: true,
          found: true,
          venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)",
          address: "Opwijksestraat 22, 9280 Lebbeke",
          note: "Turnzaal van vestigingsplaats Het Puzzeltje van GBS De Puzzel",
        },
      },
      {
        input: { venueName: "De Wattenfabriek", address: "Solleveld 34, Herzele" },
        modelJson: {
          found: true,
          venueName: "De Wattenfabriek",
          address: "Solleveld 35, 9550 Herzele",
          note: "Huisnummer gecorrigeerd naar 35",
        },
        expected: {
          ok: true,
          found: true,
          venueName: "De Wattenfabriek",
          address: "Solleveld 35, 9550 Herzele",
          note: "Huisnummer gecorrigeerd naar 35",
        },
      },
      {
        input: { venueName: "Zaal De Bron, Lede" },
        modelJson: {
          found: true,
          venueName: "Zaal De Bron",
          address: "Kerkevijverstraat 19A, 9340 Lede",
          note: "Parochiezaal De Bron",
        },
        expected: {
          ok: true,
          found: true,
          venueName: "Zaal De Bron",
          address: "Kerkevijverstraat 19A, 9340 Lede",
          note: "Parochiezaal De Bron",
        },
      },
      {
        input: { venueName: "De Spot Denderhoutem" },
        modelJson: {
          found: true,
          venueName: "De Spot",
          address: "Molenstraat 17, 9450 Denderhoutem",
          note: null,
        },
        expected: {
          ok: true,
          found: true,
          venueName: "De Spot",
          address: "Molenstraat 17, 9450 Denderhoutem",
          note: null,
        },
      },
      {
        input: { venueName: "Zaal 't Kapelleken", address: "Meuleschettestraat 34, Aalst" },
        modelJson: {
          found: true,
          venueName: "Zaal 't Kapelleken",
          address: "Meuleschettestraat 34, 9300 Aalst, Belgium",
          note: null,
        },
        expected: {
          ok: true,
          found: true,
          venueName: "Zaal 't Kapelleken",
          address: "Meuleschettestraat 34, 9300 Aalst",
          note: null,
        },
      },
    ];

    for (const c of cases) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        makeGeminiSuccessResponse("```json\n" + JSON.stringify(c.modelJson) + "\n```")
      );
      const res = await lookupAddressWithGemini(c.input, "test-key");
      expect(res).toEqual(c.expected);
    }
  });

  it("returns venueName: null for street-only residential query without venue input", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeGeminiSuccessResponse(
        JSON.stringify({
          found: true,
          venueName: null,
          address: "Kerkstraat 12, 9280 Lebbeke",
          note: null,
        })
      )
    );

    const res = await lookupAddressWithGemini({ address: "Kerkstraat 12 Lebbeke" }, "test-key");
    expect(res).toEqual({
      ok: true,
      found: true,
      venueName: null,
      address: "Kerkstraat 12, 9280 Lebbeke",
      note: null,
    });
  });

  it("preserves user-supplied venueName when model returns venueName: null with verified address", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeGeminiSuccessResponse(
        JSON.stringify({
          found: true,
          venueName: null,
          address: "Kerkstraat 12, 9280 Lebbeke",
          note: null,
        })
      )
    );

    const res = await lookupAddressWithGemini(
      { venueName: "Bovenzaal", address: "Kerkstraat 12 Lebbeke" },
      "test-key"
    );
    expect(res).toEqual({
      ok: true,
      found: true,
      venueName: "Bovenzaal",
      address: "Kerkstraat 12, 9280 Lebbeke",
      note: null,
    });
  });

  it("returns found: false cleanly when no match is verified", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeGeminiSuccessResponse(
        '```json\n{"found":false,"venueName":null,"address":null,"note":null}\n```'
      )
    );

    const res = await lookupAddressWithGemini({ venueName: "Onbestaande Zaal XYZ" }, "test-key");
    expect(res).toEqual({
      ok: true,
      found: false,
      venueName: null,
      address: null,
      note: null,
    });
  });

  it("handles HTTP 400/403/500, AbortError timeouts, malformed JSON, and missing keys without throwing", async () => {
    const missingKey = await lookupAddressWithGemini({ venueName: "De Bron" }, "");
    expect(missingKey.ok).toBe(false);

    for (const status of [400, 403, 500]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response("upstream error", { status })
      );
      const errRes = await lookupAddressWithGemini({ venueName: "De Bron" }, "test-key");
      expect(errRes.ok).toBe(false);
    }

    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      Object.assign(new Error("The operation was aborted"), { name: "AbortError" })
    );
    const timeoutRes = await lookupAddressWithGemini({ venueName: "De Bron" }, "test-key");
    expect(timeoutRes.ok).toBe(false);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      makeGeminiSuccessResponse("Sorry, ik kan dit niet als JSON teruggeven.")
    );
    const malformedRes = await lookupAddressWithGemini({ venueName: "De Bron" }, "test-key");
    expect(malformedRes.ok).toBe(false);
  });
});
