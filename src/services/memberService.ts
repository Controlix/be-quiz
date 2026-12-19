import { prisma } from "@/lib/db";
import type { Member } from "@prisma/client";

export async function getAllMembers(): Promise<Array<{ id: string; name: string }>> {
  return prisma.member.findMany({
    where: {
      role: { in: ["USER", "ADMIN"] },
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: {
      name: "asc",
    },
  });
}

export async function createMemberWithInvite(
  rawName: string,
  role: "USER" | "GUEST",
  tokenHash: string
): Promise<Member> {
  const trimmedName = rawName.trim();
  if (!trimmedName) {
    throw new Error("Naam is verplicht.");
  }

  if (role !== "USER" && role !== "GUEST") {
    throw new Error("Ongeldige rol.");
  }

  return prisma.$transaction(async (tx) => {
    const member = await tx.member.create({
      data: {
        name: trimmedName,
        role,
      },
    });

    await tx.invite.create({
      data: {
        memberId: member.id,
        tokenHash,
      },
    });

    return member;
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
  if (newRole !== "USER" && newRole !== "ADMIN") {
    throw new Error("Ongeldige rol.");
  }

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

    if (newRole === "USER" && target.role === "ADMIN") {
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

export async function deleteGuestMember(targetMemberId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const target = await tx.member.findUnique({
      where: { id: targetMemberId },
      select: {
        id: true,
        role: true,
        _count: {
          select: {
            quizzesCreated: true,
            teamsRegistered: true,
            teamsPaid: true,
            rsvps: true,
            overridesGiven: true,
            guestRsvps: true,
          },
        },
      },
    });

    if (!target) {
      throw new Error("Lid niet gevonden.");
    }

    if (target.role !== "GUEST") {
      throw new Error("Alleen gastaccounts kunnen verwijderd worden.");
    }

    const restrictRelationCount =
      target._count.quizzesCreated +
      target._count.teamsRegistered +
      target._count.teamsPaid +
      target._count.rsvps +
      target._count.overridesGiven +
      target._count.guestRsvps;

    if (restrictRelationCount > 0) {
      throw new Error("Dit account heeft gekoppelde quizgegevens en kan niet worden verwijderd.");
    }

    await tx.member.delete({
      where: { id: targetMemberId },
    });
  });
}
