import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forwardFeedbackToPocketBase } from "@/lib/pocketbaseFeedback";

describe("forwardFeedbackToPocketBase", () => {
  const testToken = "pb-secret-intake";
  const testUrl = "https://pb.example.com///";
  const basePayload = {
    category: "BUG" as const,
    message: "Knop reageert niet op mobiel",
    pageUrl: "https://quiz.example.com/quizzes/123",
    userAgent: "Mozilla/5.0",
    memberName: "Marc",
    appOrigin: "https://quiz.example.com",
    screenshot: {
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      mimeType: "image/png" as const,
    },
  };

  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    { label: "missing URL", env: { POCKETBASE_FEEDBACK_TOKEN: testToken } },
    {
      label: "whitespace-only URL",
      env: { POCKETBASE_FEEDBACK_URL: "   ", POCKETBASE_FEEDBACK_TOKEN: testToken },
    },
    { label: "missing token", env: { POCKETBASE_FEEDBACK_URL: testUrl } },
    {
      label: "whitespace-only token",
      env: { POCKETBASE_FEEDBACK_URL: testUrl, POCKETBASE_FEEDBACK_TOKEN: " \t\n " },
    },
  ])("returns { ok: false } without calling fetch when $label", async ({ env }) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await forwardFeedbackToPocketBase(basePayload, env);

    expect(result).toEqual({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("normalizes trailing slashes, sends multipart FormData with X-Feedback-Token and AbortSignal, and returns feedbackId", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "pb-rec-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await forwardFeedbackToPocketBase(basePayload, {
      POCKETBASE_FEEDBACK_URL: testUrl,
      POCKETBASE_FEEDBACK_TOKEN: testToken,
    });

    expect(result).toEqual({ ok: true, feedbackId: "pb-rec-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [requestUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestUrl).toBe("https://pb.example.com/api/collections/feedback/records");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-Feedback-Token": testToken });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.body).toBeInstanceOf(FormData);

    const formData = init.body as FormData;
    expect(formData.get("category")).toBe("BUG");
    expect(formData.get("message")).toBe("Knop reageert niet op mobiel");
    expect(formData.get("pageUrl")).toBe("https://quiz.example.com/quizzes/123");
    expect(formData.get("userAgent")).toBe("Mozilla/5.0");
    expect(formData.get("memberName")).toBe("Marc");
    expect(formData.get("appOrigin")).toBe("https://quiz.example.com");
    expect(formData.get("isResolved")).toBe("false");

    const screenshotEntry = formData.get("screenshot");
    expect(screenshotEntry).toBeInstanceOf(Blob);
    const screenshotFile = screenshotEntry as File;
    expect(screenshotFile.name).toBe("screenshot.png");
    expect(screenshotFile.type).toBe("image/png");
    expect(Buffer.from(await screenshotFile.arrayBuffer())).toEqual(basePayload.screenshot.buffer);
  });

  it("omits optional fields when null and maps jpeg/webp extensions accurately", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "pb-rec-2" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "pb-rec-3" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "pb-rec-4" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const env = {
      POCKETBASE_FEEDBACK_URL: "https://pb.example.com",
      POCKETBASE_FEEDBACK_TOKEN: testToken,
    };

    await forwardFeedbackToPocketBase(
      {
        ...basePayload,
        category: "IDEA",
        userAgent: null,
        memberName: null,
        screenshot: null,
      },
      env
    );

    const firstForm = (fetchMock.mock.calls[0][1] as RequestInit).body as FormData;
    expect(firstForm.has("userAgent")).toBe(false);
    expect(firstForm.has("memberName")).toBe(false);
    expect(firstForm.has("screenshot")).toBe(false);
    expect(firstForm.get("isResolved")).toBe("false");

    await forwardFeedbackToPocketBase(
      {
        ...basePayload,
        category: "QUESTION",
        screenshot: { buffer: Buffer.from([0xff, 0xd8, 0xff]), mimeType: "image/jpeg" },
      },
      env
    );
    const jpegFile = ((fetchMock.mock.calls[1][1] as RequestInit).body as FormData).get(
      "screenshot"
    ) as File;
    expect(jpegFile.name).toBe("screenshot.jpg");
    expect(jpegFile.type).toBe("image/jpeg");

    await forwardFeedbackToPocketBase(
      {
        ...basePayload,
        screenshot: { buffer: Buffer.from("RIFF1234WEBP"), mimeType: "image/webp" },
      },
      env
    );
    const webpFile = ((fetchMock.mock.calls[2][1] as RequestInit).body as FormData).get(
      "screenshot"
    ) as File;
    expect(webpFile.name).toBe("screenshot.webp");
    expect(webpFile.type).toBe("image/webp");
  });

  it("returns { ok: true, feedbackId: undefined } when PocketBase returns 200 with non-JSON or missing id", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("OK", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "created" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const env = {
      POCKETBASE_FEEDBACK_URL: "https://pb.example.com",
      POCKETBASE_FEEDBACK_TOKEN: testToken,
    };

    const nonJsonResult = await forwardFeedbackToPocketBase(basePayload, env);
    expect(nonJsonResult).toEqual({ ok: true, feedbackId: undefined });

    const missingIdResult = await forwardFeedbackToPocketBase(basePayload, env);
    expect(missingIdResult).toEqual({ ok: true, feedbackId: undefined });
  });

  it("returns { ok: false } on 403 Forbidden and never logs the intake token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(`Forbidden for ${testToken}`, { status: 403, statusText: "Forbidden" })
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await forwardFeedbackToPocketBase(basePayload, {
      POCKETBASE_FEEDBACK_URL: testUrl,
      POCKETBASE_FEEDBACK_TOKEN: testToken,
    });

    expect(result).toEqual({ ok: false });
    expect(consoleErrorSpy).toHaveBeenCalled();
    const loggedText = consoleErrorSpy.mock.calls.flat().map(String).join(" ");
    expect(loggedText).not.toContain(testToken);
  });

  it("returns { ok: false } without throwing or leaking token on timeout or network error", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("The operation was aborted", "TimeoutError"))
      .mockRejectedValueOnce(new Error(`ECONNREFUSED ${testToken}`));
    vi.stubGlobal("fetch", fetchMock);

    const env = {
      POCKETBASE_FEEDBACK_URL: testUrl,
      POCKETBASE_FEEDBACK_TOKEN: testToken,
    };

    const timeoutResult = await forwardFeedbackToPocketBase(basePayload, env);
    expect(timeoutResult).toEqual({ ok: false });

    const networkResult = await forwardFeedbackToPocketBase(basePayload, env);
    expect(networkResult).toEqual({ ok: false });

    expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
    const loggedText = consoleErrorSpy.mock.calls.flat().map(String).join(" ");
    expect(loggedText).not.toContain(testToken);
  });
});
