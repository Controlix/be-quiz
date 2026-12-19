import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Member } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashToken, generateSecureToken } from "@/lib/crypto";
import * as auth from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { adminAddMemberAction, adminDeleteGuestAction } from "@/actions/adminActions";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("Admin guest management Server Actions", () => {
  let adminMember: Member;
  let userMember: Member;
  let guestCaller: Member;
  const createdMemberIds: string[] = [];

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(revalidatePath).mockClear();

    const suffix = `${Date.now()}-${generateSecureToken().slice(0, 8)}`;

    adminMember = await prisma.member.create({
      data: {
        name: `Admin-${suffix}`,
        role: "ADMIN",
        pinHash: hashToken("1111"),
      },
    });
    createdMemberIds.push(adminMember.id);

    userMember = await prisma.member.create({
      data: {
        name: `User-${suffix}`,
        role: "USER",
        pinHash: hashToken("2222"),
      },
    });
    createdMemberIds.push(userMember.id);

    guestCaller = await prisma.member.create({
      data: {
        name: `GuestCaller-${suffix}`,
        role: "GUEST",
        pinHash: hashToken("3333"),
      },
    });
    createdMemberIds.push(guestCaller.id);
  });

  afterEach(async () => {
    if (createdMemberIds.length > 0) {
      await prisma.member.deleteMany({ where: { id: { in: createdMemberIds } } });
      createdMemberIds.length = 0;
    }
  });

  describe("adminAddMemberAction", () => {
    it("creates a GUEST member and invite URL when called by ADMIN and revalidates admin/login paths", async () => {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminMember);

      const res = await adminAddMemberAction("Gast Piet", "GUEST");

      expect(res.success).toBe(true);
      expect(res.role).toBe("GUEST");
      expect(res.memberId).toBeTruthy();
      expect(res.inviteUrl).toContain("/auth/join?token=");

      if (res.memberId) {
        createdMemberIds.push(res.memberId);
      }

      const created = await prisma.member.findUnique({
        where: { id: res.memberId },
        include: { invite: true },
      });
      expect(created?.name).toBe("Gast Piet");
      expect(created?.role).toBe("GUEST");
      expect(created?.invite).not.toBeNull();

      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
      expect(revalidatePath).toHaveBeenCalledWith("/admin");
      expect(revalidatePath).toHaveBeenCalledWith("/auth/login");
    });

    it("defaults to USER role when role parameter is omitted", async () => {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminMember);

      const res = await adminAddMemberAction("Nieuw Teamlid");

      expect(res.success).toBe(true);
      expect(res.role).toBe("USER");
      if (res.memberId) {
        createdMemberIds.push(res.memberId);
      }

      const created = await prisma.member.findUnique({ where: { id: res.memberId } });
      expect(created?.role).toBe("USER");
    });

    it("rejects unauthenticated, USER, and GUEST callers with Niet geautoriseerd.", async () => {
      for (const caller of [null, userMember, guestCaller]) {
        vi.spyOn(auth, "getSessionMember").mockResolvedValue(caller);
        const res = await adminAddMemberAction("Gast Piet", "GUEST");
        expect(res).toEqual({ success: false, error: "Niet geautoriseerd." });
      }
    });

    it("rejects ADMIN role at runtime", async () => {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminMember);

      const res = await adminAddMemberAction("Stiekeme Admin", "ADMIN" as never);

      expect(res.success).toBe(false);
      expect(res.error).toBe("Ongeldige rol.");
    });

    it("rejects empty or whitespace-only names", async () => {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminMember);

      const resEmpty = await adminAddMemberAction("", "GUEST");
      expect(resEmpty.success).toBe(false);
      expect(resEmpty.error).toBe("Naam is verplicht.");

      const resWhitespace = await adminAddMemberAction("   \t  ", "GUEST");
      expect(resWhitespace.success).toBe(false);
      expect(resWhitespace.error).toBe("Naam is verplicht.");
    });
  });

  describe("adminDeleteGuestAction", () => {
    it("deletes a GUEST member when called by ADMIN and revalidates admin/login paths", async () => {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminMember);
      const targetGuest = await prisma.member.create({
        data: {
          name: `TargetGuest-${Date.now()}`,
          role: "GUEST",
        },
      });
      createdMemberIds.push(targetGuest.id);

      const res = await adminDeleteGuestAction(targetGuest.id);

      expect(res).toEqual({ success: true });
      expect(await prisma.member.findUnique({ where: { id: targetGuest.id } })).toBeNull();
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
      expect(revalidatePath).toHaveBeenCalledWith("/admin");
      expect(revalidatePath).toHaveBeenCalledWith("/auth/login");
    });

    it("rejects unauthenticated, USER, and GUEST callers with Niet geautoriseerd.", async () => {
      const targetGuest = await prisma.member.create({
        data: {
          name: `ProtectedGuest-${Date.now()}`,
          role: "GUEST",
        },
      });
      createdMemberIds.push(targetGuest.id);

      for (const caller of [null, userMember, guestCaller]) {
        vi.spyOn(auth, "getSessionMember").mockResolvedValue(caller);
        const res = await adminDeleteGuestAction(targetGuest.id);
        expect(res).toEqual({ success: false, error: "Niet geautoriseerd." });
      }

      expect(await prisma.member.findUnique({ where: { id: targetGuest.id } })).not.toBeNull();
    });

    it("rejects deleting non-GUEST targets with Alleen gastaccounts kunnen verwijderd worden.", async () => {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminMember);

      const res = await adminDeleteGuestAction(userMember.id);

      expect(res).toEqual({
        success: false,
        error: "Alleen gastaccounts kunnen verwijderd worden.",
      });
      expect(await prisma.member.findUnique({ where: { id: userMember.id } })).not.toBeNull();
    });
  });
});
