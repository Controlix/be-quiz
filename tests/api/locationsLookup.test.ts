import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/locations/lookup/route";
import * as auth from "@/lib/auth";
import * as capabilities from "@/features/capabilities/capabilities";
import * as rateLimit from "@/lib/rateLimit";
import * as addressLookupService from "@/features/addressLookup/addressLookupService";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

function makeLookupRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost:3000/api/locations/lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/locations/lookup", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();
    process.env.GEMINI_API_KEY = "super-secret-gemini-api-key-123";
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "member-lookup-test",
      name: "Test Member",
      role: "USER",
    } as any);
    vi.spyOn(capabilities, "getCapabilities").mockReturnValue({
      vision: false,
      icalExport: false,
      sharedGoogleCalendar: false,
      whatsappShare: false,
      emailRegistration: false,
      feedback: false,
      addressLookup: true,
    });
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalGeminiKey;
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(null);
    const res = await POST(makeLookupRequest({ venueName: "De Bron" }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for GUEST role without calling getCapabilities, consumeRateLimit, or lookupAddressWithGemini", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "guest-1",
      name: "Gast",
      role: "GUEST",
    } as any);
    const getCapSpy = vi.spyOn(capabilities, "getCapabilities");
    const rateLimitSpy = vi.spyOn(rateLimit, "consumeRateLimit");
    const lookupSpy = vi.spyOn(addressLookupService, "lookupAddressWithGemini");

    const res = await POST(makeLookupRequest({ venueName: "De Bron" }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe(auth.READ_ONLY_GUEST_ERROR);
    expect(getCapSpy).not.toHaveBeenCalled();
    expect(rateLimitSpy).not.toHaveBeenCalled();
    expect(lookupSpy).not.toHaveBeenCalled();
  });

  it("returns 501 when addressLookup capability is disabled without calling consumeRateLimit", async () => {
    vi.spyOn(capabilities, "getCapabilities").mockReturnValue({
      vision: false,
      icalExport: false,
      sharedGoogleCalendar: false,
      whatsappShare: false,
      emailRegistration: false,
      feedback: false,
      addressLookup: false,
    });
    const rateLimitSpy = vi.spyOn(rateLimit, "consumeRateLimit");

    const res = await POST(makeLookupRequest({ venueName: "De Bron" }));
    expect(res.status).toBe(501);
    expect(rateLimitSpy).not.toHaveBeenCalled();
  });

  it("returns 400 on empty input or oversized venueName/address/query", async () => {
    expect((await POST(makeLookupRequest({}))).status).toBe(400);
    expect((await POST(makeLookupRequest({ venueName: "   ", address: "" }))).status).toBe(400);
    expect((await POST(makeLookupRequest({ venueName: "V".repeat(121) }))).status).toBe(400);
    expect((await POST(makeLookupRequest({ address: "A".repeat(201) }))).status).toBe(400);
    expect((await POST(makeLookupRequest({ query: "Q".repeat(201) }))).status).toBe(400);
    expect((await POST(makeLookupRequest("{bad-json"))).status).toBe(400);
  });

  it("enforces 30/hr address_lookup_member rate limit using real test DB and returns 429 with Retry-After", async () => {
    vi.spyOn(addressLookupService, "lookupAddressWithGemini").mockResolvedValue({
      ok: true,
      found: true,
      venueName: "Zaal De Bron",
      address: "Kerkevijverstraat 19A, 9340 Lede",
      note: null,
    });

    for (let i = 0; i < 30; i++) {
      const res = await POST(makeLookupRequest({ venueName: "Zaal De Bron, Lede" }));
      expect(res.status).toBe(200);
    }

    const limitedRes = await POST(makeLookupRequest({ venueName: "Zaal De Bron, Lede" }));
    expect(limitedRes.status).toBe(429);
    expect(Number(limitedRes.headers.get("Retry-After"))).toBeGreaterThan(0);
    const json = await limitedRes.json();
    expect(json.error).toBeDefined();
  });

  it("forwards { venueName, address } context to lookupAddressWithGemini and returns 200 without leaking GEMINI_API_KEY", async () => {
    const lookupSpy = vi.spyOn(addressLookupService, "lookupAddressWithGemini").mockResolvedValue({
      ok: true,
      found: true,
      venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)",
      address: "Opwijksestraat 22, 9280 Lebbeke",
      note: "Turnzaal van vestigingsplaats Het Puzzeltje",
    });

    const res = await POST(
      makeLookupRequest({
        venueName: "Turnzaal",
        address: "Opwijksestraat 22 9280 Lebbeke",
      })
    );
    expect(res.status).toBe(200);
    expect(lookupSpy).toHaveBeenCalledWith({
      venueName: "Turnzaal",
      address: "Opwijksestraat 22 9280 Lebbeke",
    });
    const text = await res.text();
    expect(text).not.toContain("super-secret-gemini-api-key-123");
    expect(JSON.parse(text)).toEqual({
      found: true,
      venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)",
      address: "Opwijksestraat 22, 9280 Lebbeke",
      note: "Turnzaal van vestigingsplaats Het Puzzeltje",
    });
  });

  it("returns 502 on upstream failure without leaking GEMINI_API_KEY", async () => {
    vi.spyOn(addressLookupService, "lookupAddressWithGemini").mockResolvedValue({
      ok: false,
      error: "Upstream Gemini HTTP 500",
    });

    const res = await POST(makeLookupRequest({ query: "De Bron, Lede" }));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain("super-secret-gemini-api-key-123");
    expect(JSON.parse(text).error).toBeDefined();
  });
});
