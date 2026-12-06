"use server";

import { prisma } from "@/lib/db";
import { getSessionMember } from "@/lib/auth";
import { getClientIp, UNIDENTIFIED_IP } from "@/lib/clientIp";
import { consumeRateLimit } from "@/lib/rateLimit";
import { detectImageMimeType } from "@/lib/imageValidation";
import { saveUploadedFeedbackImage, deleteFeedbackImage } from "@/lib/feedbackStorage";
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

export async function submitFeedbackAction(formData: FormData) {
  try {
    const rawMessage = (formData.get("message") as string) || "";
    const message = rawMessage.trim();

    if (message.length < 3) {
      return { success: false, error: "Bericht is te kort (minimaal 3 tekens)." };
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return {
        success: false,
        error: `Bericht is te lang (maximaal ${MAX_MESSAGE_LENGTH} tekens).`,
      };
    }

    const rawCategory = (formData.get("category") as string) || "BUG";
    let category: FeedbackCategory = FeedbackCategory.BUG;
    if (rawCategory === "IDEA") {
      category = FeedbackCategory.IDEA;
    } else if (rawCategory === "QUESTION") {
      category = FeedbackCategory.QUESTION;
    }

    const pageUrl = ((formData.get("pageUrl") as string) || "/").slice(0, MAX_METADATA_LENGTH);
    const rawUserAgent = (formData.get("userAgent") as string) || null;
    const userAgent = rawUserAgent ? rawUserAgent.slice(0, MAX_METADATA_LENGTH) : null;

    const sessionMember = await getSessionMember().catch(() => null);
    const memberId = sessionMember?.id ?? null;

    const maxBytes = sessionMember
      ? AUTHENTICATED_MAX_SCREENSHOT_BYTES
      : ANONYMOUS_MAX_SCREENSHOT_BYTES;
    const maxMbLabel = sessionMember ? "5MB" : "2MB";

    const rawScreenshot = formData.get("screenshot");
    if (rawScreenshot !== null && !(rawScreenshot instanceof File)) {
      return { success: false, error: "Ongeldig bestand ontvangen." };
    }
    const file = rawScreenshot;
    if (file && file.size > maxBytes) {
      return { success: false, error: `Afbeelding is te groot (maximaal ${maxMbLabel}).` };
    }

    const limitResult = sessionMember
      ? await consumeRateLimit("feedback_member", sessionMember.id)
      : await (async () => {
          const clientIp = await getClientIp();
          const policy = clientIp === UNIDENTIFIED_IP ? "feedback_ip_unidentified" : "feedback_ip";
          return consumeRateLimit(policy, clientIp);
        })();

    if (!limitResult.allowed) {
      return {
        success: false,
        error: formatFeedbackCooldownError(limitResult.retryAfterSeconds),
      };
    }

    let screenshotUrl: string | null = null;
    if (file && file.size > 0) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const detectedMime = detectImageMimeType(buffer);
      if (!detectedMime) {
        return {
          success: false,
          error: "Ongeldig afbeeldingsformaat (alleen JPEG, PNG of WebP toegestaan).",
        };
      }
      screenshotUrl = await saveUploadedFeedbackImage(buffer, detectedMime);
    }

    const feedback = await prisma.feedback.create({
      data: {
        category,
        message,
        pageUrl,
        userAgent,
        screenshot: screenshotUrl,
        memberId,
      },
    });

    try {
      revalidatePath("/admin/feedback");
      revalidatePath("/admin");
    } catch {}

    return { success: true, feedbackId: feedback.id };
  } catch (err: any) {
    return { success: false, error: err.message || "Fout bij opslaan van feedback." };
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
  } catch (err: any) {
    return { success: false, error: err.message || "Fout bij bijwerken van status." };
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
  } catch (err: any) {
    return { success: false, error: err.message || "Fout bij verwijderen." };
  }
}
