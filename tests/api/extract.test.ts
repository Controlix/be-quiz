import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/quizzes/extract/route";
import * as auth from "@/lib/auth";
import * as capabilities from "@/features/capabilities/capabilities";
import * as rateLimit from "@/lib/rateLimit";
import * as storage from "@/lib/storage";
import * as visionService from "@/services/visionService";
import * as addressLookupService from "@/features/addressLookup/addressLookupService";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

function makeJpegFile(name = "flyer.jpg"): File {
  return new File([new Uint8Array([0xff, 0xd8, 0xff])], name, { type: "image/jpeg" });
}

function makeExtractRequest(file?: File | string): NextRequest {
  const formData = new FormData();
  if (file !== undefined) {
    formData.append("file", file);
  }
  return new NextRequest("http://localhost:3000/api/quizzes/extract", {
    method: "POST",
    body: formData,
  });
}

describe("POST /api/quizzes/extract", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "member-extract-test",
      name: "Test Member",
      role: "USER",
    } as any);
    vi.spyOn(capabilities, "getCapabilities").mockReturnValue({
      vision: true,
      icalExport: false,
      sharedGoogleCalendar: false,
      whatsappShare: false,
      emailRegistration: false,
      feedback: false,
      addressLookup: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(null);

    const res = await POST(makeExtractRequest(makeJpegFile()));
    expect(res.status).toBe(401);
  });

  it("returns 403 for GUEST role even when vision is disabled, without calling getCapabilities, consumeRateLimit, or extractQuizDetailsFromImage", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "guest-1",
      name: "Gast",
      role: "GUEST",
    } as any);
    const getCapSpy = vi.spyOn(capabilities, "getCapabilities").mockReturnValue({
      vision: false,
      icalExport: false,
      sharedGoogleCalendar: false,
      whatsappShare: false,
      emailRegistration: false,
      feedback: false,
      addressLookup: false,
    });
    const rateLimitSpy = vi.spyOn(rateLimit, "consumeRateLimit");
    const extractSpy = vi.spyOn(visionService, "extractQuizDetailsFromImage");

    const res = await POST(makeExtractRequest(makeJpegFile()));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe(auth.READ_ONLY_GUEST_ERROR);
    expect(getCapSpy).not.toHaveBeenCalled();
    expect(rateLimitSpy).not.toHaveBeenCalled();
    expect(extractSpy).not.toHaveBeenCalled();
  });

  it("returns 501 when vision capability is disabled without calling consumeRateLimit", async () => {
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

    const res = await POST(makeExtractRequest(makeJpegFile()));
    expect(res.status).toBe(501);
    expect(rateLimitSpy).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After header when rate-limited", async () => {
    vi.spyOn(rateLimit, "consumeRateLimit").mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 120,
    });

    const res = await POST(makeExtractRequest(makeJpegFile()));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("120");
    const json = await res.json();
    expect(json.error).toBeDefined();
  });

  it("returns 400 when file is missing or invalid", async () => {
    const missingRes = await POST(makeExtractRequest());
    expect(missingRes.status).toBe(400);

    const stringRes = await POST(makeExtractRequest("not-a-file"));
    expect(stringRes.status).toBe(400);

    const invalidMimeFile = new File([Buffer.from("not-an-image")], "fake.jpg", {
      type: "image/jpeg",
    });
    const invalidMimeRes = await POST(makeExtractRequest(invalidMimeFile));
    expect(invalidMimeRes.status).toBe(400);
  });

  it("saves the flyer, extracts quiz details, and returns 200 preserving raw OCR when addressLookup is disabled", async () => {
    vi.spyOn(storage, "saveUploadedFlyer").mockResolvedValue("/uploads/extracted-flyer.jpg");
    vi.spyOn(visionService, "extractQuizDetailsFromImage").mockResolvedValue({
      isValid: true,
      missingFields: [],
      data: {
        title: "De Grote Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Zaal De Bron",
        address: "Lede",
        maxTeamSize: 4,
      },
    });
    const lookupSpy = vi.spyOn(addressLookupService, "lookupAddressWithGemini");

    const res = await POST(makeExtractRequest(makeJpegFile()));
    expect(res.status).toBe(200);
    expect(lookupSpy).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json).toEqual({
      flyerImageUrl: "/uploads/extracted-flyer.jpg",
      isValid: true,
      missingFields: [],
      data: {
        title: "De Grote Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Zaal De Bron",
        address: "Lede",
        maxTeamSize: 4,
      },
      addressLookupNote: null,
    });
  });

  it("enriches OCR venue/address with lookupAddressWithGemini when addressLookup is true without charging address_lookup_member", async () => {
    vi.spyOn(capabilities, "getCapabilities").mockReturnValue({
      vision: true,
      icalExport: false,
      sharedGoogleCalendar: false,
      whatsappShare: false,
      emailRegistration: false,
      feedback: false,
      addressLookup: true,
    });
    vi.spyOn(storage, "saveUploadedFlyer").mockResolvedValue("/uploads/extracted-flyer.jpg");
    vi.spyOn(visionService, "extractQuizDetailsFromImage").mockResolvedValue({
      isValid: true,
      missingFields: [],
      data: {
        title: "Turnzaal Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Turnzaal",
        address: "Opwijksestraat 22 9280 Lebbeke",
        maxTeamSize: 4,
      },
    });
    const rateLimitSpy = vi.spyOn(rateLimit, "consumeRateLimit");
    const lookupSpy = vi.spyOn(addressLookupService, "lookupAddressWithGemini").mockResolvedValue({
      ok: true,
      found: true,
      venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)",
      address: "Opwijksestraat 22, 9280 Lebbeke",
      note: "Turnzaal van vestigingsplaats Het Puzzeltje",
    });

    const res = await POST(makeExtractRequest(makeJpegFile()));
    expect(res.status).toBe(200);
    expect(lookupSpy).toHaveBeenCalledWith({
      venueName: "Turnzaal",
      address: "Opwijksestraat 22 9280 Lebbeke",
    });
    expect(rateLimitSpy).toHaveBeenCalledTimes(1);
    expect(rateLimitSpy).toHaveBeenCalledWith("flyer_member", "member-extract-test");
    expect(rateLimitSpy).not.toHaveBeenCalledWith("address_lookup_member", expect.anything());

    const json = await res.json();
    expect(json).toEqual({
      flyerImageUrl: "/uploads/extracted-flyer.jpg",
      isValid: true,
      missingFields: [],
      data: {
        title: "Turnzaal Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)",
        address: "Opwijksestraat 22, 9280 Lebbeke",
        maxTeamSize: 4,
      },
      addressLookupNote: "Turnzaal van vestigingsplaats Het Puzzeltje",
    });
  });

  it("preserves raw OCR venue/address and returns addressLookupNote: null when enrichment fails or finds no match", async () => {
    vi.spyOn(capabilities, "getCapabilities").mockReturnValue({
      vision: true,
      icalExport: false,
      sharedGoogleCalendar: false,
      whatsappShare: false,
      emailRegistration: false,
      feedback: false,
      addressLookup: true,
    });
    vi.spyOn(storage, "saveUploadedFlyer").mockResolvedValue("/uploads/extracted-flyer.jpg");
    vi.spyOn(visionService, "extractQuizDetailsFromImage").mockResolvedValue({
      isValid: true,
      missingFields: [],
      data: {
        title: "Lokale Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Zaal Onbekend",
        maxTeamSize: 4,
      },
    });

    vi.spyOn(addressLookupService, "lookupAddressWithGemini").mockResolvedValueOnce({
      ok: false,
      error: "Upstream 500",
    });
    const errRes = await POST(makeExtractRequest(makeJpegFile()));
    expect(errRes.status).toBe(200);
    expect(await errRes.json()).toEqual({
      flyerImageUrl: "/uploads/extracted-flyer.jpg",
      isValid: true,
      missingFields: [],
      data: {
        title: "Lokale Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Zaal Onbekend",
        maxTeamSize: 4,
      },
      addressLookupNote: null,
    });

    vi.spyOn(addressLookupService, "lookupAddressWithGemini").mockResolvedValueOnce({
      ok: true,
      found: false,
      venueName: null,
      address: null,
      note: null,
    });
    const missRes = await POST(makeExtractRequest(makeJpegFile()));
    expect(missRes.status).toBe(200);
    expect(await missRes.json()).toEqual({
      flyerImageUrl: "/uploads/extracted-flyer.jpg",
      isValid: true,
      missingFields: [],
      data: {
        title: "Lokale Quiz",
        date: "2026-12-20",
        time: "20:00",
        venueName: "Zaal Onbekend",
        maxTeamSize: 4,
      },
      addressLookupNote: null,
    });
  });
});
