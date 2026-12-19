"use server";

import { prisma } from "@/lib/db";
import { requireWriteMemberSession } from "@/lib/writeSession";
import { registerTeam } from "@/services/registrationService";
import { toggleFeePayment } from "@/services/paymentService";
import { getErrorMessage } from "@/lib/errors";
import { revalidatePath } from "next/cache";

export async function setRegisteredAction(teamId: string, _memberId?: string) {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const sessionMember = session.member;

    await registerTeam(teamId, sessionMember.id, sessionMember.role);

    const team = await prisma.team.findUnique({
      where: { id: teamId },
      select: { quizId: true },
    });

    try {
      if (team?.quizId) {
        revalidatePath(`/quizzes/${team.quizId}`);
      }
      revalidatePath("/quizzes");
    } catch {}

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function toggleFeePaidAction(teamId: string, _memberId?: string) {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const sessionMember = session.member;

    const isPaid = await toggleFeePayment(teamId, sessionMember.id, sessionMember.role);

    const team = await prisma.team.findUnique({
      where: { id: teamId },
      select: { quizId: true },
    });

    try {
      if (team?.quizId) {
        revalidatePath(`/quizzes/${team.quizId}`);
      }
      revalidatePath("/quizzes");
    } catch {}

    return { success: true, isPaid };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}
