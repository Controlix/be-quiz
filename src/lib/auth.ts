import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import {
  hashPin,
  verifyPin,
  isLegacySha256PinHash,
  hashToken,
  generateSecureToken,
} from "@/lib/crypto";
import { Member, Role } from "@prisma/client";

export const SESSION_COOKIE_NAME = "session_token";
export const SESSION_DURATION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
export const READ_ONLY_GUEST_ERROR = "Alleen-lezen gasttoegang: wijzigingen zijn niet toegestaan.";

export function isGuestRole(role: Role): boolean {
  return role === "GUEST";
}

export function canMutateRole(role: Role): boolean {
  return !isGuestRole(role);
}

export async function setMemberPin(memberId: string, pin: string): Promise<void> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error("PIN moet exact 4 cijfers bevatten");
  }
  const pinHash = await hashPin(pin);
  await prisma.member.update({
    where: { id: memberId },
    data: { pinHash },
  });
}

export async function verifyMemberPin(memberId: string, pin: string): Promise<boolean> {
  if (!/^\d{4}$/.test(pin)) return false;
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: { pinHash: true },
  });
  if (!member || !member.pinHash) return false;

  const { valid, needsRehash } = await verifyPin(pin, member.pinHash);
  if (!valid) return false;

  if (needsRehash) {
    const upgradedHash = await hashPin(pin);
    await prisma.member.updateMany({
      where: { id: memberId, pinHash: member.pinHash },
      data: { pinHash: upgradedHash },
    });
  }

  return true;
}

export async function resetMemberPin(
  memberId: string,
  db: Pick<typeof prisma, "member"> = prisma
): Promise<void> {
  await db.member.update({
    where: { id: memberId },
    data: { pinHash: null },
  });
}

export async function resetMemberPinAndIssueResetInvite(
  memberId: string,
  tokenHash: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await resetMemberPin(memberId, tx);
    await tx.session.deleteMany({ where: { memberId } });
    await tx.invite.upsert({
      where: { memberId },
      update: {
        tokenHash,
        usedAt: null,
        expiresAt: null,
      },
      create: {
        memberId,
        tokenHash,
        usedAt: null,
        expiresAt: null,
      },
    });
  });
}

export async function createSession(memberId: string): Promise<{ token: string; expiresAt: Date }> {
  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      memberId,
      tokenHash,
      expiresAt,
    },
  });

  return { token: rawToken, expiresAt };
}

export async function validateSession(token: string): Promise<{ member: Member } | null> {
  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { member: true },
  });

  if (!session) return null;

  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  if (isLegacySha256PinHash(session.member.pinHash)) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  // Rolling session: extend expiry
  const newExpiresAt = new Date(Date.now() + SESSION_DURATION_MS);
  await prisma.session
    .update({
      where: { id: session.id },
      data: { expiresAt: newExpiresAt },
    })
    .catch(() => {});

  return { member: session.member };
}

export async function getSessionMember(): Promise<Member | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const result = await validateSession(token);
    return result?.member || null;
  } catch {
    return null;
  }
}

export async function requireAdminSession(): Promise<Member | null> {
  const currentMember = await getSessionMember();
  if (!currentMember || currentMember.role !== "ADMIN") {
    return null;
  }
  return currentMember;
}
