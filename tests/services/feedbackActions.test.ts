import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

const mockState = vi.hoisted(() => ({
  headers: new Headers(),
  sessionMember: null as { id: string; name: string; role: "USER" | "ADMIN" } | null,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => Promise.resolve(mockState.headers)),
}));

vi.mock("@/lib/auth", () => ({
  getSessionMember: vi.fn(() => Promise.resolve(mockState.sessionMember)),
}));

import * as rateLimit from "@/lib/rateLimit";
import { submitFeedbackAction } from "@/actions/feedbackActions";

describe("Feedback Actions", () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    vi.restoreAllMocks();
    process.env = {
      ...originalEnv,
      ENABLE_FEEDBACK: "true",
      POCKETBASE_FEEDBACK_URL: "https://pb.example.com",
      POCKETBASE_FEEDBACK_TOKEN: "pb-test-token",
    };
    mockState.sessionMember = null;
    mockState.headers = new Headers({
      "x-forwarded-host": "quiz.example.com",
      "x-forwarded-proto": "https",
    });
    await resetRateLimitersForTest();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("rejects feedback with message shorter than 3 characters without calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const formData = new FormData();
    formData.append("message", "hi");
    formData.append("category", "BUG");
    formData.append("pageUrl", "/quizzes");

    const result = await submitFeedbackAction(formData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("Bericht is te kort (minimaal 3 tekens).");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects immediately when ENABLE_FEEDBACK is unset or false without consuming rate limits or calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const rateLimitSpy = vi.spyOn(rateLimit, "consumeRateLimit");

    const formData = new FormData();
    formData.append("message", "Feedback wanneer uitgeschakeld");
    formData.append("category", "BUG");
    formData.append("pageUrl", "/quizzes");

    delete process.env.ENABLE_FEEDBACK;
    const unsetResult = await submitFeedbackAction(formData);
    expect(unsetResult.success).toBe(false);
    if (!unsetResult.success) {
      expect(unsetResult.error).toBe("Feedback is momenteel uitgeschakeld.");
    }

    process.env.ENABLE_FEEDBACK = "false";
    const falseResult = await submitFeedbackAction(formData);
    expect(falseResult.success).toBe(false);
    if (!falseResult.success) {
      expect(falseResult.error).toBe("Feedback is momenteel uitgeschakeld.");
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(rateLimitSpy).not.toHaveBeenCalled();
  });

  it("forwards valid feedback to PocketBase with headers, memberName, appOrigin, and returns feedbackId", async () => {
    mockState.sessionMember = { id: "member-1", name: "Marc", role: "USER" };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "pb-rec-123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const formData = new FormData();
    formData.append("message", "Knop werkt niet goed op mobile");
    formData.append("category", "IDEA");
    formData.append("pageUrl", "/quizzes/new");
    formData.append("userAgent", "TestBrowser 1.0");

    const result = await submitFeedbackAction(formData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.feedbackId).toBe("pb-rec-123");
    }

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://pb.example.com/api/collections/feedback/records");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-Feedback-Token"]).toBe("pb-test-token");

    const forwarded = init.body as FormData;
    expect(forwarded).toBeInstanceOf(FormData);
    expect(forwarded.get("category")).toBe("IDEA");
    expect(forwarded.get("message")).toBe("Knop werkt niet goed op mobile");
    expect(forwarded.get("pageUrl")).toBe("/quizzes/new");
    expect(forwarded.get("userAgent")).toBe("TestBrowser 1.0");
    expect(forwarded.get("memberName")).toBe("Marc");
    expect(forwarded.get("appOrigin")).toBe("https://quiz.example.com");
  });

  it("truncates memberName to 100 characters and appOrigin to 255 characters before forwarding", async () => {
    const longMemberName = "M".repeat(140);
    const longHost = `${"a".repeat(260)}.example.com`;
    mockState.sessionMember = { id: "member-1", name: longMemberName, role: "USER" };
    mockState.headers = new Headers({
      "x-forwarded-host": longHost,
      "x-forwarded-proto": "https",
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "pb-rec-456" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const formData = new FormData();
    formData.append("message", "Testbericht met lange metadata");
    formData.append("category", "BUG");
    formData.append("pageUrl", "/quizzes");

    const result = await submitFeedbackAction(formData);
    expect(result.success).toBe(true);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const forwarded = init.body as FormData;
    const forwardedMemberName = forwarded.get("memberName");
    const forwardedAppOrigin = forwarded.get("appOrigin");

    expect(typeof forwardedMemberName).toBe("string");
    expect(forwardedMemberName).toHaveLength(100);
    expect(forwardedMemberName).toBe(longMemberName.slice(0, 100));

    expect(typeof forwardedAppOrigin).toBe("string");
    expect(forwardedAppOrigin).toHaveLength(255);
    expect(forwardedAppOrigin).toBe(`https://${longHost}`.slice(0, 255));
  });

  it("returns Dutch error when upstream PocketBase responds with HTTP 500 or fetch rejects", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Internal Server Error", {
        status: 500,
      })
    );

    const formData = new FormData();
    formData.append("message", "Server fout testbericht");
    formData.append("category", "QUESTION");
    formData.append("pageUrl", "/quizzes");

    const httpErrorRes = await submitFeedbackAction(formData);
    expect(httpErrorRes.success).toBe(false);
    if (!httpErrorRes.success) {
      expect(httpErrorRes.error).toBe(
        "Fout bij versturen van feedback. Probeer het later opnieuw."
      );
    }

    fetchSpy.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

    const networkErrorRes = await submitFeedbackAction(formData);
    expect(networkErrorRes.success).toBe(false);
    if (!networkErrorRes.success) {
      expect(networkErrorRes.error).toBe(
        "Fout bij versturen van feedback. Probeer het later opnieuw."
      );
    }

    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
