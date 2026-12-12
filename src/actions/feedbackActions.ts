"use server";

import { prisma } from "@/lib/db";
import { getSessionMember } from "@/lib/auth";
import { getClientIp, UNIDENTIFIED_IP } from "@/lib/clientIp";
import { consumeRateLimit } from "@/lib/rateLimit";
import { detectImageMimeType } from "@/lib/imageValidation";
import { saveUploadedFeedbackImage, deleteFeedbackImage } from "@/lib/feedbackStorage";
import { getErrorMessage } from "@/lib/errors";
import { FeedbackCategory } from "@prisma/client";
import { revalidatePath } from "next/cache";

const MAX_MESSAGE_LENGTH = 2000;
const MAX_METADATA_LENGTH = 500;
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
  if (rawCategory === "IDEA") return FeedbackCategory.IDEA;
  if (rawCategory === "QUESTION") return FeedbackCategory.QUESTION;
  return FeedbackCategory.BUG;
}

async function consumeFeedbackRateLimit(sessionMemberId: string | null) {
  if (sessionMemberId) {
    return consumeRateLimit("feedback_member", sessionMemberId);
  }
  const clientIp = await getClientIp();
  const policy = clientIp === UNIDENTIFIED_IP ? "feedback_ip_unidentified" : "feedback_ip";
  return consumeRateLimit(policy, clientIp);
}

async function extractValidatedScreenshotUrl(
  rawScreenshot: FormDataEntryValue | null,
  isAuthenticated: boolean
): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  if (rawScreenshot === null) {
    return { ok: true, url: null };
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
    return { ok: true, url: null };
  }
  const buffer = Buffer.from(await rawScreenshot.arrayBuffer());
  const detectedMime = detectImageMimeType(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      error: "Ongeldig afbeeldingsformaat (alleen JPEG, PNG of WebP toegestaan).",
    };
  }
  const url = await saveUploadedFeedbackImage(buffer, detectedMime);
  return { ok: true, url };
}

export async function submitFeedbackAction(formData: FormData) {
  try {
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
    const memberId = sessionMember?.id ?? null;

    const limitResult = await consumeFeedbackRateLimit(memberId);
    if (!limitResult.allowed) {
      return {
        success: false,
        error: formatFeedbackCooldownError(limitResult.retryAfterSeconds),
      };
    }

    const screenshotResult = await extractValidatedScreenshotUrl(
      formData.get("screenshot"),
      Boolean(sessionMember)
    );
    if (!screenshotResult.ok) {
      return { success: false, error: screenshotResult.error };
    }

    const feedback = await prisma.feedback.create({
      data: {
        category,
        message,
        pageUrl,
        userAgent,
        screenshot: screenshotResult.url,
        memberId,
      },
    });

    try {
      revalidatePath("/admin/feedback");
      revalidatePath("/admin");
    } catch {}

    return { success: true, feedbackId: feedback.id };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij opslaan van feedback.") };
  }
}

export async function toggleFeedbackResolvedAction(feedbackId: string) {
  try {
    const currentMember = await getSessionMember().catch(() => null);
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    const existing = await prisma.feedback.findUnique({
      where: { id: feedbackId },
    });

    if (!existing) {
      return { success: false, error: "Feedback item niet gevonden." };
    }

    const nextResolved = !existing.isResolved;
    const updated = await prisma.feedback.update({
      where: { id: feedbackId },
      data: {
        isResolved: nextResolved,
        resolvedAt: nextResolved ? new Date() : null,
      },
    });

    try {
      revalidatePath("/admin/feedback");
      revalidatePath("/admin");
    } catch {}

    return { success: true, isResolved: updated.isResolved };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij bijwerken van status.") };
  }
}

export async function deleteFeedbackAction(feedbackId: string) {
  try {
    const currentMember = await getSessionMember().catch(() => null);
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    const existing = await prisma.feedback.findUnique({
      where: { id: feedbackId },
    });

    if (!existing) {
      return { success: false, error: "Feedback item niet gevonden." };
    }

    if (existing.screenshot) {
      await deleteFeedbackImage(existing.screenshot);
    }

    await prisma.feedback.delete({
      where: { id: feedbackId },
    });

    try {
      revalidatePath("/admin/feedback");
      revalidatePath("/admin");
    } catch {}

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij verwijderen.") };
  }
}
