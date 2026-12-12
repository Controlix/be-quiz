"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  verifyMemberPin,
  setMemberPin,
  resetMemberPinAndIssueResetInvite,
  createSession,
  getSessionMember,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { getClientIp, UNIDENTIFIED_IP } from "@/lib/clientIp";
import { checkLockout, recordFailure, resetRateLimit } from "@/lib/rateLimit";
import { getAppOriginFromHeaders } from "@/lib/requestUrl";
import { getErrorMessage } from "@/lib/errors";

function formatPinCooldownError(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = minutes === 1 ? "minuut" : "minuten";
  return `Te veel mislukte pogingen. Probeer het over ${minutes} ${unit} opnieuw.`;
}

export async function loginWithPinAction(
  memberId: string,
  pin: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const clientIp = await getClientIp();
    const ipPolicy = clientIp === UNIDENTIFIED_IP ? "pin_ip_unidentified" : "pin_ip";

    const [memberLockout, ipLockout] = await Promise.all([
      checkLockout("pin_member", memberId),
      checkLockout(ipPolicy, clientIp),
    ]);

    if (!memberLockout.allowed) {
      return { success: false, error: formatPinCooldownError(memberLockout.retryAfterSeconds) };
    }
    if (!ipLockout.allowed) {
      return { success: false, error: formatPinCooldownError(ipLockout.retryAfterSeconds) };
    }

    const isValid = await verifyMemberPin(memberId, pin);
    if (!isValid) {
      const [memberFailure, ipFailure] = await Promise.all([
        recordFailure("pin_member", memberId),
        recordFailure(ipPolicy, clientIp),
      ]);

      if (!memberFailure.allowed) {
        return { success: false, error: formatPinCooldownError(memberFailure.retryAfterSeconds) };
      }
      if (!ipFailure.allowed) {
        return { success: false, error: formatPinCooldownError(ipFailure.retryAfterSeconds) };
      }

      return { success: false, error: "Ongeldige PIN. Probeer opnieuw." };
    }

    await resetRateLimit("pin_member", memberId);

    const { token, expiresAt } = await createSession(memberId);
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij aanmelden.") };
  }
}

export async function setupInitialPinAction(
  pin: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const sessionMember = await getSessionMember();
    if (!sessionMember) {
      return { success: false, error: "Niet ingelogd." };
    }

    if (sessionMember.pinHash !== null) {
      return { success: false, error: "PIN is al ingesteld." };
    }

    await setMemberPin(sessionMember.id, pin);
    await resetRateLimit("pin_member", sessionMember.id);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij instellen van PIN.") };
  }
}

export async function adminResetMemberPinAction(
  memberId: string
): Promise<{ success: boolean; resetUrl?: string; error?: string }> {
  try {
    const currentMember = await getSessionMember();
    if (!currentMember || currentMember.role !== "ADMIN") {
      return { success: false, error: "Niet geautoriseerd." };
    }

    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    await resetMemberPinAndIssueResetInvite(memberId, tokenHash);

    const appUrl = await getAppOriginFromHeaders();
    const resetUrl = `${appUrl}/auth/join?token=${rawToken}`;

    try {
      revalidatePath("/admin/members");
    } catch {}
    return { success: true, resetUrl };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Fout bij resetten van PIN.") };
  }
}
