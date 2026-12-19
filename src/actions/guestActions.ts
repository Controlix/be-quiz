"use server";

import { requireWriteMemberSession } from "@/lib/writeSession";
import { prisma } from "@/lib/db";
import { isQuizLockedForUser, QUIZ_LOCKED_MUTATION_ERROR } from "@/lib/quizLock";
import { consumeRateLimit } from "@/lib/rateLimit";
import { addGuestRsvp, removeGuestRsvp } from "@/services/rsvpService";
import { getErrorMessage } from "@/lib/errors";
import { revalidatePath } from "next/cache";

function formatGuestCooldownError(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = minutes === 1 ? "minuut" : "minuten";
  return `Te veel gastspelers toegevoegd. Probeer het over ${minutes} ${unit} opnieuw.`;
}

export type GuestActionResult =
  | {
      success: true;
      rsvp: {
        id: string;
        guestName: string;
        invitedById: string;
        invitedByName: string;
        queuedSince: Date;
      };
    }
  | {
      success: false;
      error: string;
    };

export async function addGuestAction(
  teamId: string,
  guestName: string
): Promise<GuestActionResult> {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const sessionMember = session.member;

    const team = await prisma.team.findUnique({
      where: { id: teamId },
      include: { quiz: true },
    });

    if (!team) {
      return { success: false, error: "Ploeg niet gevonden" };
    }

    if (isQuizLockedForUser(team.quiz, sessionMember.role)) {
      return {
        success: false,
        error: QUIZ_LOCKED_MUTATION_ERROR,
      };
    }

    const limit = await consumeRateLimit("guest_member", sessionMember.id);
    if (!limit.allowed) {
      return {
        success: false,
        error: formatGuestCooldownError(limit.retryAfterSeconds),
      };
    }

    const rsvp = await addGuestRsvp(teamId, guestName, sessionMember.id);

    try {
      revalidatePath(`/quizzes/${team.quizId}`);
      revalidatePath("/quizzes");
    } catch {}

    return {
      success: true,
      rsvp: {
        id: rsvp.id,
        guestName: rsvp.guestName!,
        invitedById: rsvp.invitedById!,
        invitedByName: rsvp.invitedBy?.name || sessionMember.name,
        queuedSince: rsvp.queuedSince || new Date(),
      },
    };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij toevoegen van gast") };
  }
}

export async function removeGuestAction(
  rsvpId: string,
  _teamId?: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const session = await requireWriteMemberSession();
    if (!session.ok) {
      return { success: false, error: session.error };
    }
    const sessionMember = session.member;

    const rsvp = await prisma.rsvp.findUnique({
      where: { id: rsvpId },
      include: {
        team: {
          include: { quiz: true },
        },
      },
    });

    if (!rsvp || !rsvp.guestName || !rsvp.team) {
      return { success: false, error: "Gast niet gevonden" };
    }

    if (isQuizLockedForUser(rsvp.team.quiz, sessionMember.role)) {
      return {
        success: false,
        error: QUIZ_LOCKED_MUTATION_ERROR,
      };
    }

    await removeGuestRsvp(rsvpId, sessionMember.id, sessionMember.role);

    try {
      revalidatePath(`/quizzes/${rsvp.team.quizId}`);
      revalidatePath("/quizzes");
    } catch {}

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij verwijderen van gast") };
  }
}
