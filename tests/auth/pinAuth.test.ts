import { describe, it, expect } from "vitest";
import { prisma } from "../../src/lib/db";
import { hashToken } from "../../src/lib/crypto";
import {
  verifyMemberPin,
  setMemberPin,
  resetMemberPin,
  resetMemberPinAndIssueResetInvite,
  createSession,
} from "../../src/lib/auth";

describe("Name + 4-Digit PIN Authentication", () => {
  it("sets a 4-digit PIN for a new member and verifies it", async () => {
    const member = await prisma.member.create({
      data: { name: `PIN-User-${Date.now()}`, role: "USER" },
    });

    await setMemberPin(member.id, "4821");
    const isValid = await verifyMemberPin(member.id, "4821");
    const isInvalid = await verifyMemberPin(member.id, "0000");

    expect(isValid).toBe(true);
    expect(isInvalid).toBe(false);
  });

  it("resets a member PIN successfully", async () => {
    const member = await prisma.member.create({
      data: { name: `PIN-Reset-${Date.now()}`, role: "USER" },
    });

    await setMemberPin(member.id, "1234");
    expect(await verifyMemberPin(member.id, "1234")).toBe(true);

    await resetMemberPin(member.id);
    expect(await verifyMemberPin(member.id, "1234")).toBe(false);

    const refreshed = await prisma.member.findUnique({ where: { id: member.id } });
    expect(refreshed?.pinHash).toBeNull();
  });

  it("clears pinHash, revokes sessions, and upserts reset invite atomically", async () => {
    const member = await prisma.member.create({
      data: { name: `PIN-AtomicReset-${Date.now()}`, role: "USER" },
    });
    await setMemberPin(member.id, "5678");
    await createSession(member.id);

    const tokenHash = hashToken(`reset-tok-${Date.now()}`);
    await resetMemberPinAndIssueResetInvite(member.id, tokenHash);

    const refreshed = await prisma.member.findUnique({
      where: { id: member.id },
      include: { sessions: true, invite: true },
    });
    expect(refreshed?.pinHash).toBeNull();
    expect(refreshed?.sessions).toHaveLength(0);
    expect(refreshed?.invite?.tokenHash).toBe(tokenHash);
    expect(refreshed?.invite?.usedAt).toBeNull();
  });
});
