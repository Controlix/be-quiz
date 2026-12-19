"use server";

import { getCapabilities } from "@/features/capabilities";
import { getSessionMember } from "@/lib/auth";
import { getClientIp, UNIDENTIFIED_IP } from "@/lib/clientIp";
import { getErrorMessage } from "@/lib/errors";
import { detectImageMimeType, type AllowedImageMimeType } from "@/lib/imageValidation";
import { forwardFeedbackToPocketBase } from "@/lib/pocketbaseFeedback";
import { consumeRateLimit } from "@/lib/rateLimit";
import { getAppOriginFromHeaders } from "@/lib/requestUrl";

type FeedbackCategory = "BUG" | "IDEA" | "QUESTION";

type SubmitFeedbackResult =
  { success: true; feedbackId?: string } | { success: false; error: string };

const MAX_MESSAGE_LENGTH = 2000;
const MAX_METADATA_LENGTH = 500;
const MAX_MEMBER_NAME_LENGTH = 100;
const MAX_APP_ORIGIN_LENGTH = 255;
const ANONYMOUS_MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
const AUTHENTICATED_MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

function formatFeedbackCooldownError(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = minutes === 1 ? "minuut" : "minuten";
  return `Te veel feedbackmeldingen verstuurd. Probeer het over ${minutes} ${unit} opnieuw.`;
}

function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseFeedbackCategory(rawCategory: string): FeedbackCategory {
  if (rawCategory === "IDEA") return "IDEA";
  if (rawCategory === "QUESTION") return "QUESTION";
  return "BUG";
}

async function consumeFeedbackRateLimit(sessionMemberId: string | null) {
  if (sessionMemberId) {
    return consumeRateLimit("feedback_member", sessionMemberId);
  }
  const clientIp = await getClientIp();
  const policy = clientIp === UNIDENTIFIED_IP ? "feedback_ip_unidentified" : "feedback_ip";
  return consumeRateLimit(policy, clientIp);
}

async function extractValidatedScreenshot(
  rawScreenshot: FormDataEntryValue | null,
  isAuthenticated: boolean
): Promise<
  | { ok: true; screenshot: { buffer: Buffer; mimeType: AllowedImageMimeType } | null }
  | { ok: false; error: string }
> {
  if (rawScreenshot === null) {
    return { ok: true, screenshot: null };
  }
  if (!(rawScreenshot instanceof File)) {
    return { ok: false, error: "Ongeldig bestand ontvangen." };
  }
  const maxBytes = isAuthenticated
    ? AUTHENTICATED_MAX_SCREENSHOT_BYTES
    : ANONYMOUS_MAX_SCREENSHOT_BYTES;
  const maxMbLabel = isAuthenticated ? "5MB" : "2MB";
  if (rawScreenshot.size > maxBytes) {
    return { ok: false, error: `Afbeelding is te groot (maximaal ${maxMbLabel}).` };
  }
  if (rawScreenshot.size === 0) {
    return { ok: true, screenshot: null };
  }
  const buffer = Buffer.from(await rawScreenshot.arrayBuffer());
  const detectedMime = detectImageMimeType(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      error: "Ongeldig afbeeldingsformaat (alleen JPEG, PNG of WebP toegestaan).",
    };
  }
  return { ok: true, screenshot: { buffer, mimeType: detectedMime } };
}

export async function submitFeedbackAction(formData: FormData): Promise<SubmitFeedbackResult> {
  try {
    if (!getCapabilities().feedback) {
      return { success: false, error: "Feedback is momenteel uitgeschakeld." };
    }

    const message = getFormString(formData, "message").trim();
    if (message.length < 3) {
      return { success: false, error: "Bericht is te kort (minimaal 3 tekens)." };
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      return {
        success: false,
        error: `Bericht is te lang (maximaal ${MAX_MESSAGE_LENGTH} tekens).`,
      };
    }

    const category = parseFeedbackCategory(getFormString(formData, "category") || "BUG");
    const pageUrl = (getFormString(formData, "pageUrl") || "/").slice(0, MAX_METADATA_LENGTH);
    const rawUserAgent = getFormString(formData, "userAgent");
    const userAgent = rawUserAgent ? rawUserAgent.slice(0, MAX_METADATA_LENGTH) : null;

    const sessionMember = await getSessionMember().catch(() => null);
    const memberName = sessionMember?.name
      ? sessionMember.name.slice(0, MAX_MEMBER_NAME_LENGTH)
      : null;
    const appOrigin = (await getAppOriginFromHeaders()).slice(0, MAX_APP_ORIGIN_LENGTH);

    const limitResult = await consumeFeedbackRateLimit(sessionMember?.id ?? null);
    if (!limitResult.allowed) {
      return {
        success: false,
        error: formatFeedbackCooldownError(limitResult.retryAfterSeconds),
      };
    }

    const screenshotResult = await extractValidatedScreenshot(
      formData.get("screenshot"),
      Boolean(sessionMember)
    );
    if (!screenshotResult.ok) {
      return { success: false, error: screenshotResult.error };
    }

    const forwarded = await forwardFeedbackToPocketBase({
      category,
      message,
      pageUrl,
      userAgent,
      memberName,
      appOrigin,
      screenshot: screenshotResult.screenshot,
    });

    if (!forwarded.ok) {
      return {
        success: false,
        error: "Fout bij versturen van feedback. Probeer het later opnieuw.",
      };
    }

    return { success: true, feedbackId: forwarded.feedbackId };
  } catch (err: unknown) {
    return {
      success: false,
      error: getErrorMessage(err, "Fout bij versturen van feedback. Probeer het later opnieuw."),
    };
  }
}
