"use server";

import { prisma } from "@/lib/db";
import { hashToken, generateSecureToken } from "@/lib/crypto";
import { getSessionMember } from "@/lib/auth";
import {
  adminOverrideDecline,
  adminOverrideAttend,
  updateTeamCapacity,
} from "@/services/rsvpService";
import { unregisterTeam } from "@/services/registrationService";
import { cancelQuiz } from "@/services/quizService";
import {
  createMemberWithInvite,
  deleteGuestMember,
  updateMemberRole,
} from "@/services/memberService";
import { revalidatePath } from "next/cache";

import { adminResetMemberPinAction } from "@/actions/authActions";
import { getAppOriginFromHeaders } from "@/lib/requestUrl";
import { getErrorMessage } from "@/lib/errors";
export { adminResetMemberPinAction };

export async function adminCancelQuizAction(quizId: string) {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    await cancelQuiz(quizId);
    try {
      revalidatePath("/quizzes");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminResetRegistrationAction(teamId: string) {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    await unregisterTeam(teamId);
    try {
      revalidatePath("/quizzes");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminOverrideDeclineAction(
  teamId: string,
  memberId: string,
  adminId: string
) {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    await adminOverrideDecline(teamId, memberId, adminId);
    try {
      revalidatePath("/quizzes");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminUpdateTeamCapacityAction(teamId: string, newMaxTeamSize: number) {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    if (newMaxTeamSize < 1 || newMaxTeamSize > 10) {
      return { success: false, error: "Ploeggrootte moet tussen 1 en 10 liggen" };
    }
    await updateTeamCapacity(teamId, newMaxTeamSize);
    try {
      revalidatePath("/quizzes");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminAddMemberAction(
  name: string,
  role: "USER" | "GUEST" = "USER"
): Promise<{
  success: boolean;
  inviteUrl?: string;
  memberId?: string;
  role?: "USER" | "GUEST";
  error?: string;
}> {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    if (role !== "USER" && role !== "GUEST") {
      return { success: false, error: "Ongeldige rol." };
    }

    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const member = await createMemberWithInvite(name, role, tokenHash);

    const appUrl = await getAppOriginFromHeaders();
    const inviteUrl = `${appUrl}/auth/join?token=${rawToken}`;

    try {
      revalidatePath("/admin/members");
      revalidatePath("/admin");
      revalidatePath("/auth/login");
    } catch {}
    return {
      success: true,
      inviteUrl,
      memberId: member.id,
      role: member.role as "USER" | "GUEST",
    };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminUpdateDefaultTeamNameAction(newName: string) {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    await prisma.teamSetting.upsert({
      where: { id: "singleton" },
      update: { defaultTeamName: newName },
      create: { id: "singleton", defaultTeamName: newName },
    });
    try {
      revalidatePath("/quizzes");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminOverrideAttendAction(
  teamId: string,
  memberId: string,
  _adminId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    const result = await adminOverrideAttend(teamId, memberId, currentMember.id);
    try {
      revalidatePath("/quizzes");
      if (result?.quizId) {
        revalidatePath(`/quizzes/${result.quizId}`);
      }
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminUpdateMemberRoleAction(
  memberId: string,
  newRole: "USER" | "ADMIN"
): Promise<{ success: boolean; error?: string }> {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    await updateMemberRole(memberId, newRole, currentMember.id);
    try {
      revalidatePath("/admin/members");
      revalidatePath("/admin");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function adminDeleteGuestAction(
  memberId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    await deleteGuestMember(memberId);
    try {
      revalidatePath("/admin/members");
      revalidatePath("/admin");
      revalidatePath("/auth/login");
    } catch {}
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}
