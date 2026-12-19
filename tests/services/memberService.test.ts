import { describe, it, expect, vi } from "vitest";
import { prisma } from "../../src/lib/db";
import {
  updateMemberRole,
  getAllMembers,
  getLoginMembers,
  createMemberWithInvite,
  deleteGuestMember,
} from "../../src/services/memberService";

describe("memberService.updateMemberRole", () => {
  it("rejects self-demotion when actorId equals targetMemberId and newRole is USER", async () => {
    const admin = await prisma.member.create({
      data: { name: `Admin-Self-${Date.now()}`, role: "ADMIN" },
    });

    await expect(updateMemberRole(admin.id, "USER", admin.id)).rejects.toThrow(
      "Je kunt je eigen beheerder-rol niet intrekken."
    );
  });

  it("throws error when target member does not exist", async () => {
    const admin = await prisma.member.create({
      data: { name: `Admin-Actor-${Date.now()}`, role: "ADMIN" },
    });

    await expect(updateMemberRole("non-existent-id", "ADMIN", admin.id)).rejects.toThrow(
      "Lid niet gevonden."
    );
  });

  it("returns existing member idempotently when target already has the requested role", async () => {
    const admin = await prisma.member.create({
      data: { name: `Admin-Idempotent-${Date.now()}`, role: "ADMIN" },
    });
    const user = await prisma.member.create({
      data: { name: `User-Idempotent-${Date.now()}`, role: "USER" },
    });

    const resUser = await updateMemberRole(user.id, "USER", admin.id);
    expect(resUser.id).toBe(user.id);
    expect(resUser.role).toBe("USER");

    const otherAdmin = await prisma.member.create({
      data: { name: `Admin-Other-${Date.now()}`, role: "ADMIN" },
    });
    const resAdmin = await updateMemberRole(otherAdmin.id, "ADMIN", admin.id);
    expect(resAdmin.id).toBe(otherAdmin.id);
    expect(resAdmin.role).toBe("ADMIN");
  });

  it("rejects demoting an admin when they are the only administrator left", async () => {
    const admin = await prisma.member.create({
      data: { name: `Sole-Admin-${Date.now()}`, role: "ADMIN" },
    });
    const actor = await prisma.member.create({
      data: { name: `Other-Actor-${Date.now()}`, role: "USER" },
    });

    const txSpy = vi.spyOn(prisma, "$transaction").mockImplementation((callback: any) => {
      const mockTx = {
        member: {
          findUnique: () => Promise.resolve({ id: admin.id, role: "ADMIN" }),
          count: () => Promise.resolve(1),
          update: vi.fn(),
        },
      };
      return callback(mockTx);
    });

    try {
      await expect(updateMemberRole(admin.id, "USER", actor.id)).rejects.toThrow(
        "Er moet minstens één beheerder overblijven."
      );
    } finally {
      txSpy.mockRestore();
    }
  });

  it("successfully promotes a regular member to ADMIN", async () => {
    const admin = await prisma.member.create({
      data: { name: `Admin-Promoter-${Date.now()}`, role: "ADMIN" },
    });
    const user = await prisma.member.create({
      data: { name: `User-Candidate-${Date.now()}`, role: "USER" },
    });

    const updated = await updateMemberRole(user.id, "ADMIN", admin.id);
    expect(updated.id).toBe(user.id);
    expect(updated.role).toBe("ADMIN");

    const reloaded = await prisma.member.findUnique({ where: { id: user.id } });
    expect(reloaded?.role).toBe("ADMIN");
  });

  it("successfully demotes an admin to USER when multiple admins remain", async () => {
    const admin1 = await prisma.member.create({
      data: { name: `Admin-1-${Date.now()}`, role: "ADMIN" },
    });
    const admin2 = await prisma.member.create({
      data: { name: `Admin-2-${Date.now()}`, role: "ADMIN" },
    });

    const demoted = await updateMemberRole(admin2.id, "USER", admin1.id);
    expect(demoted.id).toBe(admin2.id);
    expect(demoted.role).toBe("USER");

    const reloaded = await prisma.member.findUnique({ where: { id: admin2.id } });
    expect(reloaded?.role).toBe("USER");
  });
});

describe("memberService.getAllMembers", () => {
  it("returns member id and name sorted alphabetically", async () => {
    const suffix = Date.now();
    await prisma.member.create({ data: { name: `Zara-${suffix}` } });
    await prisma.member.create({ data: { name: `Anna-${suffix}` } });

    const members = await getAllMembers();
    const zaraIndex = members.findIndex((m) => m.name === `Zara-${suffix}`);
    const annaIndex = members.findIndex((m) => m.name === `Anna-${suffix}`);

    expect(annaIndex).toBeGreaterThanOrEqual(0);
    expect(zaraIndex).toBeGreaterThan(annaIndex);
    expect(Object.keys(members[annaIndex]).sort((a, b) => a.localeCompare(b))).toEqual([
      "id",
      "name",
    ]);
  });

  it("excludes GUEST members from getAllMembers", async () => {
    const suffix = Date.now();
    const user = await prisma.member.create({
      data: { name: `Regular-${suffix}`, role: "USER" },
    });
    const guest = await prisma.member.create({
      data: { name: `GuestOnly-${suffix}`, role: "GUEST" },
    });

    const members = await getAllMembers();
    expect(members.some((m) => m.id === user.id)).toBe(true);
    expect(members.some((m) => m.id === guest.id)).toBe(false);
  });
});

describe("memberService.getLoginMembers", () => {
  it("returns { id, name, hasPin } for GUEST members without role or isGuest", async () => {
    const suffix = Date.now();
    const guest = await prisma.member.create({
      data: { name: `LoginGuest-${suffix}`, role: "GUEST", pinHash: "hash-123" },
    });

    const members = await getLoginMembers();
    const entry = members.find((m) => m.id === guest.id);

    expect(entry).toEqual({
      id: guest.id,
      name: `LoginGuest-${suffix}`,
      hasPin: true,
    });
    expect(entry).not.toHaveProperty("role");
    expect(entry).not.toHaveProperty("isGuest");
  });
});

describe("memberService.createMemberWithInvite", () => {
  it("trims name and creates Member with GUEST role and Invite atomically", async () => {
    const tokenHash = `guest-token-hash-${Date.now()}`;
    const member = await createMemberWithInvite("  Anna Gast  ", "GUEST", tokenHash);

    expect(member.name).toBe("Anna Gast");
    expect(member.role).toBe("GUEST");

    const invite = await prisma.invite.findUnique({
      where: { memberId: member.id },
    });
    expect(invite).not.toBeNull();
    expect(invite?.tokenHash).toBe(tokenHash);
  });

  it("rejects whitespace-only names", async () => {
    await expect(
      createMemberWithInvite("   \t\n  ", "GUEST", `empty-name-hash-${Date.now()}`)
    ).rejects.toThrow("Naam is verplicht.");
  });

  it("rejects invalid roles", async () => {
    await expect(
      createMemberWithInvite("Geen Admin", "ADMIN" as never, `bad-role-hash-${Date.now()}`)
    ).rejects.toThrow("Ongeldige rol.");
  });
});

describe("memberService.updateMemberRole guest transitions", () => {
  it("promotes a GUEST to USER without triggering sole-admin errors", async () => {
    const suffix = Date.now();
    const admin = await prisma.member.create({
      data: { name: `SoleAdminPromoter-${suffix}`, role: "ADMIN" },
    });
    const guest = await prisma.member.create({
      data: { name: `GuestToPromote-${suffix}`, role: "GUEST" },
    });

    // Verify with mocked sole-admin context that count() is skipped on GUEST -> USER promotion
    const countSpy = vi.fn().mockResolvedValue(1);
    const updateSpy = vi.fn().mockResolvedValue({ ...guest, role: "USER" });
    const txSpy = vi.spyOn(prisma, "$transaction").mockImplementation((callback: any) => {
      const mockTx = {
        member: {
          findUnique: () => Promise.resolve(guest),
          count: countSpy,
          update: updateSpy,
        },
      };
      return callback(mockTx);
    });

    try {
      const promotedMocked = await updateMemberRole(guest.id, "USER", admin.id);
      expect(promotedMocked.role).toBe("USER");
      expect(countSpy).not.toHaveBeenCalled();
    } finally {
      txSpy.mockRestore();
    }

    // Also verify real database persistence
    const promoted = await updateMemberRole(guest.id, "USER", admin.id);
    expect(promoted.id).toBe(guest.id);
    expect(promoted.role).toBe("USER");

    const reloaded = await prisma.member.findUnique({ where: { id: guest.id } });
    expect(reloaded?.role).toBe("USER");
  });

  it("forbids demoting USER or ADMIN to GUEST", async () => {
    const suffix = Date.now();
    const admin = await prisma.member.create({
      data: { name: `AdminNoGuestDemote-${suffix}`, role: "ADMIN" },
    });
    const user = await prisma.member.create({
      data: { name: `UserNoGuestDemote-${suffix}`, role: "USER" },
    });

    await expect(updateMemberRole(user.id, "GUEST" as never, admin.id)).rejects.toThrow(
      "Ongeldige rol."
    );
  });
});

describe("memberService.deleteGuestMember", () => {
  it("deletes GUEST along with cascaded Invite and Session and nulls Feedback.memberId", async () => {
    const suffix = Date.now();
    const guest = await createMemberWithInvite(
      `DeleteGuest-${suffix}`,
      "GUEST",
      `del-invite-${suffix}`
    );
    const session = await prisma.session.create({
      data: {
        memberId: guest.id,
        tokenHash: `del-session-${suffix}`,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const feedback = await prisma.feedback.create({
      data: {
        message: "Feedback van gast",
        pageUrl: "/quizzes",
        memberId: guest.id,
      },
    });

    await deleteGuestMember(guest.id);

    expect(await prisma.member.findUnique({ where: { id: guest.id } })).toBeNull();
    expect(await prisma.invite.findUnique({ where: { memberId: guest.id } })).toBeNull();
    expect(await prisma.session.findUnique({ where: { id: session.id } })).toBeNull();
    const reloadedFeedback = await prisma.feedback.findUnique({ where: { id: feedback.id } });
    expect(reloadedFeedback).not.toBeNull();
    expect(reloadedFeedback?.memberId).toBeNull();
  });

  it("rejects deleting a non-GUEST member", async () => {
    const user = await prisma.member.create({
      data: { name: `NonGuest-${Date.now()}`, role: "USER" },
    });

    await expect(deleteGuestMember(user.id)).rejects.toThrow(
      "Alleen gastaccounts kunnen verwijderd worden."
    );
  });

  it("rejects deleting a missing member", async () => {
    await expect(deleteGuestMember("missing-member-id")).rejects.toThrow("Lid niet gevonden.");
  });

  it("rejects deleting a GUEST with non-zero Restrict relation counts", async () => {
    const guestId = `constrained-guest-${Date.now()}`;
    const deleteSpy = vi.fn();

    const txSpy = vi.spyOn(prisma, "$transaction").mockImplementation((callback: any) => {
      const mockTx = {
        member: {
          findUnique: () =>
            Promise.resolve({
              id: guestId,
              role: "GUEST",
              _count: {
                quizzesCreated: 0,
                teamsRegistered: 0,
                teamsPaid: 0,
                rsvps: 1,
                overridesGiven: 0,
                guestRsvps: 0,
              },
            }),
          delete: deleteSpy,
        },
      };
      return callback(mockTx);
    });

    try {
      await expect(deleteGuestMember(guestId)).rejects.toThrow(
        "Dit account heeft gekoppelde quizgegevens en kan niet worden verwijderd."
      );
      expect(deleteSpy).not.toHaveBeenCalled();
    } finally {
      txSpy.mockRestore();
    }
  });
});
