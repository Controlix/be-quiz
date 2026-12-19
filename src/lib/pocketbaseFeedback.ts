type FeedbackScreenshotMimeType = "image/jpeg" | "image/png" | "image/webp";

interface FeedbackScreenshotInput {
  buffer: Buffer;
  mimeType: FeedbackScreenshotMimeType;
}

interface FeedbackIntakePayload {
  category: "BUG" | "IDEA" | "QUESTION";
  message: string;
  pageUrl: string;
  userAgent: string | null;
  memberName: string | null;
  appOrigin: string;
  screenshot: FeedbackScreenshotInput | null;
}

interface FeedbackIntakeResult {
  ok: boolean;
  feedbackId?: string;
}

const SCREENSHOT_EXTENSIONS: Record<FeedbackScreenshotMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const REQUEST_TIMEOUT_MS = 10_000;

function normalizeBaseUrl(rawUrl: string | undefined): string | undefined {
  let trimmed = rawUrl?.trim();
  if (!trimmed) {
    return undefined;
  }
  while (trimmed.endsWith("/")) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed || undefined;
}

function getSafeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "invalid-url";
  }
}

export async function forwardFeedbackToPocketBase(
  payload: FeedbackIntakePayload,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env
): Promise<FeedbackIntakeResult> {
  const baseUrl = normalizeBaseUrl(env.POCKETBASE_FEEDBACK_URL);
  const token = env.POCKETBASE_FEEDBACK_TOKEN?.trim();

  if (!baseUrl || !token) {
    return { ok: false };
  }

  const formData = new FormData();
  formData.append("category", payload.category);
  formData.append("message", payload.message);
  formData.append("pageUrl", payload.pageUrl);
  formData.append("appOrigin", payload.appOrigin);
  formData.append("isResolved", "false");

  if (payload.userAgent) {
    formData.append("userAgent", payload.userAgent);
  }

  if (payload.memberName) {
    formData.append("memberName", payload.memberName);
  }

  if (payload.screenshot) {
    const ext = SCREENSHOT_EXTENSIONS[payload.screenshot.mimeType];
    const blob = new Blob([new Uint8Array(payload.screenshot.buffer)], {
      type: payload.screenshot.mimeType,
    });
    formData.append("screenshot", blob, `screenshot.${ext}`);
  }

  const safeOrigin = getSafeOrigin(baseUrl);
  const endpoint = `${baseUrl}/api/collections/feedback/records`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "X-Feedback-Token": token,
      },
      body: formData,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.error(
        `[PocketBase Feedback] Intake request to ${safeOrigin} failed with HTTP ${String(res.status)}`
      );
      return { ok: false };
    }

    let feedbackId: string | undefined;
    try {
      const body = (await res.json()) as unknown;
      if (
        typeof body === "object" &&
        body !== null &&
        "id" in body &&
        typeof body.id === "string"
      ) {
        feedbackId = body.id;
      }
    } catch {
      // Non-JSON 2xx responses still indicate successful persistence
    }

    return { ok: true, feedbackId };
  } catch (err: unknown) {
    const reason =
      err instanceof Error
        ? `${err.name}: ${err.message.replaceAll(token, "[REDACTED]")}`
        : "UnknownError";
    console.error(`[PocketBase Feedback] Intake request to ${safeOrigin} failed (${reason})`);
    return { ok: false };
  }
}
