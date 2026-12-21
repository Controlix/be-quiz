import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { requestAddressLookup } from "../../src/lib/addressLookupClient";

describe("requestAddressLookup client helper", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("posts trimmed venueName/address and returns success status when found", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          found: true,
          venueName: "Turnzaal Het Puzzeltje",
          address: "Opwijksestraat 22, 9280 Lebbeke",
          note: "Turnzaal van GBS De Puzzel",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await requestAddressLookup({
      venueName: "  Turnzaal  ",
      address: " Opwijksestraat 22 ",
    });

    expect(fetchSpy).toHaveBeenCalledWith("/api/locations/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        venueName: "Turnzaal",
        address: "Opwijksestraat 22",
      }),
    });
    expect(res).toEqual({
      found: true,
      venueName: "Turnzaal Het Puzzeltje",
      address: "Opwijksestraat 22, 9280 Lebbeke",
      status: {
        tone: "success",
        message: "Turnzaal van GBS De Puzzel",
      },
    });
  });

  it("returns info status when no match is found", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ found: false, venueName: null, address: null, note: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await requestAddressLookup({ venueName: "Onbekend", address: "" });
    expect(res).toEqual({
      found: false,
      status: {
        tone: "info",
        message: "Geen overeenkomst gevonden — vul handmatig aan",
      },
    });
  });

  it("surfaces server error JSON and falls back cleanly on non-JSON proxy HTML errors or network failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Te veel adresopzoekingen." }), { status: 429 })
    );
    const jsonErr = await requestAddressLookup({ venueName: "De Bron", address: "" });
    expect(jsonErr).toEqual({
      found: false,
      status: { tone: "error", message: "Te veel adresopzoekingen." },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<html><body>502 Bad Gateway</body></html>", { status: 502 })
    );
    const htmlErr = await requestAddressLookup({ venueName: "De Bron", address: "" });
    expect(htmlErr).toEqual({
      found: false,
      status: { tone: "error", message: "Adresopzoeking mislukt." },
    });

    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Network down"));
    const networkErr = await requestAddressLookup({ venueName: "De Bron", address: "" });
    expect(networkErr).toEqual({
      found: false,
      status: { tone: "error", message: "Network down" },
    });
  });
});
