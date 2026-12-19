"use server";

import { requireWriteMemberSession } from "@/lib/writeSession";
import { submitQuizRating, QuizRatingSummary } from "@/services/ratingService";
import { getErrorMessage } from "@/lib/errors";
import { revalidatePath } from "next/cache";

export async function rateQuizAction(
  quizId: string,
  score: number
): Promise<{ success: true; summary: QuizRatingSummary } | { success: false; error: string }> {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const member = session.member;

    const summary = await submitQuizRating({
      quizId,
      memberId: member.id,
      score,
    });

    try {
      revalidatePath(`/quizzes/${quizId}`);
      revalidatePath("/quizzes");
    } catch {}

    return { success: true, summary };
  } catch (err: unknown) {
    const errorMap: Record<string, string> = {
      QUIZ_NOT_FOUND: "Quiz niet gevonden.",
      QUIZ_CANCELLED: "Geannuleerde quizzen kunnen niet beoordeeld worden.",
      QUIZ_NOT_CONCLUDED: "Deze quiz is nog niet afgelopen.",
      NOT_ELIGIBLE: "Alleen spelers uit de vaste opstelling kunnen deze quiz beoordelen.",
    };
    const msg = getErrorMessage(err, "");

    return {
      success: false,
      error: errorMap[msg] || msg || "Er is een fout opgetreden bij het beoordelen.",
    };
  }
}
