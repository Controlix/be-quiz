import { prisma } from "@/lib/db";
import type { Member } from "@prisma/client";

export async function getAllMembers(): Promise<Array<{ id: string; name: string }>> {
  return prisma.member.findMany({
    select: {
      id: true,
      name: true,
    },
    orderBy: {
      name: "asc",
    },
  });
}

export async function getLoginMembers(): Promise<
  Array<{ id: string; name: string; hasPin: boolean }>
> {
  const members = await prisma.member.findMany({
    select: {
      id: true,
      name: true,
      pinHash: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  return members.map((m) => ({
    id: m.id,
    name: m.name,
    hasPin: m.pinHash !== null,
  }));
}

export async function updateMemberRole(
  targetMemberId: string,
  newRole: "USER" | "ADMIN",
  actorId: string
): Promise<Member> {
  if (targetMemberId === actorId && newRole === "USER") {
    throw new Error("Je kunt je eigen beheerder-rol niet intrekken.");
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.member.findUnique({
      where: { id: targetMemberId },
    });

    if (!target) {
      throw new Error("Lid niet gevonden.");
    }

    if (target.role === newRole) {
      return target;
    }

    if (newRole === "USER") {
      const adminCount = await tx.member.count({
        where: { role: "ADMIN" },
      });
      if (adminCount <= 1) {
        throw new Error("Er moet minstens één beheerder overblijven.");
      }
    }

    return tx.member.update({
      where: { id: targetMemberId },
      data: { role: newRole },
    });
  });
}
