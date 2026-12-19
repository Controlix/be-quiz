"use server";

import { prisma } from "@/lib/db";
import { requireWriteMemberSession } from "@/lib/writeSession";
import { setRsvp } from "@/services/rsvpService";
import { getQuizRatingSummary } from "@/services/ratingService";
import { getErrorMessage } from "@/lib/errors";
import { revalidatePath } from "next/cache";

async function updateRsvpAction(teamId: string, status: "ATTENDING" | "DECLINED", quizId?: string) {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const sessionMember = session.member;

    await setRsvp(teamId, sessionMember.id, status);
    let resolvedQuizId = quizId;
    if (!resolvedQuizId) {
      const team = await prisma.team.findUnique({
        where: { id: teamId },
        select: { quizId: true },
      });
      resolvedQuizId = team?.quizId;
    }

    try {
      if (resolvedQuizId) {
        revalidatePath(`/quizzes/${resolvedQuizId}`);
      }
      revalidatePath("/quizzes");
    } catch {}

    const ratingSummary = resolvedQuizId
      ? await getQuizRatingSummary(resolvedQuizId, sessionMember.id)
      : undefined;
    return { success: true, ratingSummary };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function joinQuizRsvpAction(teamId: string, _memberId?: string, quizId?: string) {
  return updateRsvpAction(teamId, "ATTENDING", quizId);
}

export async function declineQuizRsvpAction(teamId: string, _memberId?: string, quizId?: string) {
  return updateRsvpAction(teamId, "DECLINED", quizId);
}
