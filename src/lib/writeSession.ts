import type { Member } from "@prisma/client";
import { getSessionMember, isGuestRole, READ_ONLY_GUEST_ERROR } from "@/lib/auth";

export async function requireWriteMemberSession(
  unauthError = "Niet ingelogd"
): Promise<{ ok: true; member: Member } | { ok: false; error: string }> {
  const member = await getSessionMember();
  if (!member) {
    return { ok: false, error: unauthError };
  }
  if (isGuestRole(member.role)) {
    return { ok: false, error: READ_ONLY_GUEST_ERROR };
  }
  return { ok: true, member };
}
