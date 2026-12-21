"use server";

import {
  createQuiz,
  CreateQuizInput,
  getQuizById,
  updateQuizDetails,
  UpdateQuizDetailsInput,
} from "@/services/quizService";
import { validateQuizFields } from "@/lib/quizValidation";
import { normalizeLocationParts } from "@/lib/quizLocation";
import { normalizeRegistrationUrl } from "@/lib/registrationChannels";
import { requireWriteMemberSession } from "@/lib/writeSession";
import { isQuizLockedForUser, QUIZ_LOCKED_MUTATION_ERROR } from "@/lib/quizLock";
import { consumeRateLimit } from "@/lib/rateLimit";
import { getErrorMessage } from "@/lib/errors";
import { revalidatePath } from "next/cache";

function formatQuizCooldownError(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = minutes === 1 ? "minuut" : "minuten";
  return `Te veel quizzen aangemaakt. Probeer het over ${minutes} ${unit} opnieuw.`;
}

export async function createQuizAction(data: CreateQuizInput, _creatorId?: string) {
  try {
    const session = await requireWriteMemberSession("Niet ingelogd.");
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const sessionMember = session.member;

    const validation = validateQuizFields({
      title: data.title,
      venueName: data.venueName,
      address: data.address,
      requireLocation: true,
      organizerEmail: data.organizerEmail,
      registrationUrl: data.registrationUrl,
      registrationNote: data.registrationNote,
      entryFee: data.entryFee,
    });
    if (!validation.isValid) {
      const firstError = Object.values(validation.errors)[0];
      return { success: false, error: firstError };
    }

    const limit = await consumeRateLimit("quiz_member", sessionMember.id);
    if (!limit.allowed) {
      return {
        success: false,
        error: formatQuizCooldownError(limit.retryAfterSeconds),
      };
    }

    const urlCheck = normalizeRegistrationUrl(data.registrationUrl);
    if (urlCheck.error) {
      return { success: false, error: urlCheck.error };
    }
    const trimmedNote = data.registrationNote?.trim();

    const quiz = await createQuiz(
      {
        ...data,
        registrationUrl: urlCheck.url ?? undefined,
        registrationNote: trimmedNote || undefined,
      },
      sessionMember.id
    );
    try {
      revalidatePath("/quizzes");
    } catch {
      // Ignore outside Next.js request context (e.g. Vitest node runs)
    }
    return { success: true, quizId: quiz.id };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export interface UpdateQuizMetadataInput {
  title: string;
  startsAt: Date | string;
  venueName?: string | null;
  address?: string | null;
  organizerEmail: string | null;
  registrationUrl?: string | null;
  registrationNote?: string | null;
  entryFee: string | null;
}

export type UpdateQuizDetailsActionResult =
  | {
      success: true;
      quiz: {
        id: string;
        title: string;
        startsAt: Date;
        venueName: string | null;
        address: string | null;
        organizerEmail: string | null;
        registrationUrl: string | null;
        registrationNote: string | null;
        entryFee: string | null;
      };
    }
  | {
      success: false;
      error: string;
    };

function normalizeUpdateQuizInput(
  rawInput: UpdateQuizMetadataInput
): { ok: true; data: UpdateQuizDetailsInput } | { ok: false; error: string } {
  const title = (rawInput.title ?? "").trim();
  if (!title) {
    return { ok: false, error: "Titel is verplicht." };
  }

  if (!rawInput.startsAt) {
    return { ok: false, error: "Ongeldige startdatum of -tijd." };
  }
  const startsAt = new Date(rawInput.startsAt);
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, error: "Ongeldige startdatum of -tijd." };
  }

  const organizerEmail = rawInput.organizerEmail?.trim() || null;
  const entryFee = rawInput.entryFee?.trim() || null;
  const hasBothLocationFields = rawInput.venueName !== undefined && rawInput.address !== undefined;
  const normalizedLocation = normalizeLocationParts({
    venueName: rawInput.venueName,
    address: rawInput.address,
  });

  const validation = validateQuizFields({
    title,
    venueName: rawInput.venueName,
    address: rawInput.address,
    requireLocation: hasBothLocationFields,
    organizerEmail,
    registrationUrl: rawInput.registrationUrl,
    registrationNote: rawInput.registrationNote,
    entryFee,
  });
  if (!validation.isValid) {
    return { ok: false, error: Object.values(validation.errors)[0] };
  }

  let registrationUrl: string | null | undefined;
  if (rawInput.registrationUrl !== undefined) {
    const urlCheck = normalizeRegistrationUrl(rawInput.registrationUrl);
    if (urlCheck.error) {
      return { ok: false, error: urlCheck.error };
    }
    registrationUrl = urlCheck.url;
  }

  const registrationNote =
    rawInput.registrationNote !== undefined ? rawInput.registrationNote?.trim() || null : undefined;

  return {
    ok: true,
    data: {
      title,
      startsAt,
      ...(rawInput.venueName !== undefined && { venueName: normalizedLocation.venueName }),
      ...(rawInput.address !== undefined && { address: normalizedLocation.address }),
      organizerEmail,
      ...(registrationUrl !== undefined && { registrationUrl }),
      ...(registrationNote !== undefined && { registrationNote }),
      entryFee,
    },
  };
}

export async function updateQuizDetailsAction(
  quizId: string,
  rawInput: UpdateQuizMetadataInput
): Promise<UpdateQuizDetailsActionResult> {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const currentMember = session.member;

    const existingQuiz = await getQuizById(quizId);
    if (!existingQuiz) {
      return { success: false, error: "Quiz niet gevonden" };
    }

    if (isQuizLockedForUser(existingQuiz, currentMember.role)) {
      return { success: false, error: QUIZ_LOCKED_MUTATION_ERROR };
    }

    const normalized = normalizeUpdateQuizInput(rawInput);
    if (!normalized.ok) {
      return { success: false, error: normalized.error };
    }

    const updated = await updateQuizDetails(quizId, normalized.data);

    try {
      revalidatePath("/quizzes");
      revalidatePath(`/quizzes/${quizId}`);
    } catch {
      // Ignore outside Next.js request context (e.g. Vitest node runs)
    }

    return {
      success: true,
      quiz: {
        id: updated.id,
        title: updated.title,
        startsAt: updated.startsAt,
        venueName: updated.venueName,
        address: updated.address,
        organizerEmail: updated.organizerEmail,
        registrationUrl: updated.registrationUrl,
        registrationNote: updated.registrationNote,
        entryFee: updated.entryFee,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: getErrorMessage(err, "Fout bij bijwerken van quizgegevens."),
    };
  }
}
