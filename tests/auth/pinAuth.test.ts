import { afterEach, describe, it, expect, vi } from "vitest";
import { prisma } from "../../src/lib/db";
import { hashToken } from "../../src/lib/crypto";
import {
  verifyMemberPin,
  setMemberPin,
  resetMemberPin,
  resetMemberPinAndIssueResetInvite,
  createSession,
  validateSession,
} from "../../src/lib/auth";

describe("Name + 4-Digit PIN Authentication", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets a 4-digit PIN for a new member as salted scrypt and verifies it", async () => {
    const member = await prisma.member.create({
      data: { name: `PIN-User-${Date.now()}`, role: "USER" },
    });

    await setMemberPin(member.id, "4821");
    const saved = await prisma.member.findUnique({ where: { id: member.id } });
    expect(saved?.pinHash).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(saved?.pinHash).not.toBe(hashToken("4821"));

    const isValid = await verifyMemberPin(member.id, "4821");
    const isInvalid = await verifyMemberPin(member.id, "0000");

    expect(isValid).toBe(true);
    expect(isInvalid).toBe(false);
  });

  it("transparently upgrades legacy SHA-256 pinHash on valid PIN and leaves untouched on wrong PIN", async () => {
    const legacyHash = hashToken("1234");
    const member = await prisma.member.create({
      data: { name: `PIN-Legacy-${Date.now()}`, role: "USER", pinHash: legacyHash },
    });

    expect(await verifyMemberPin(member.id, "9999")).toBe(false);
    const afterWrong = await prisma.member.findUnique({ where: { id: member.id } });
    expect(afterWrong?.pinHash).toBe(legacyHash);

    expect(await verifyMemberPin(member.id, "1234")).toBe(true);
    const upgraded = await prisma.member.findUnique({ where: { id: member.id } });
    expect(upgraded?.pinHash).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(await verifyMemberPin(member.id, "1234")).toBe(true);
  });

  it("does not overwrite a concurrent admin PIN reset (pinHash: null) during login rehash", async () => {
    const legacyHash = hashToken("1234");
    const member = await prisma.member.create({
      data: { name: `PIN-Race-${Date.now()}`, role: "USER", pinHash: null },
    });

    vi.spyOn(prisma.member, "findUnique").mockResolvedValueOnce({ pinHash: legacyHash } as never);
    expect(await verifyMemberPin(member.id, "1234")).toBe(true);

    const refreshed = await prisma.member.findUnique({ where: { id: member.id } });
    expect(refreshed?.pinHash).toBeNull();
  });

  it("invalidates and deletes sessions for legacy SHA-256 pinHash while preserving null and scrypt sessions", async () => {
    const legacyMember = await prisma.member.create({
      data: { name: `Sess-Legacy-${Date.now()}`, role: "USER", pinHash: hashToken("1234") },
    });
    const onboardingMember = await prisma.member.create({
      data: { name: `Sess-NoPin-${Date.now()}`, role: "USER", pinHash: null },
    });
    const scryptMember = await prisma.member.create({
      data: { name: `Sess-Scrypt-${Date.now()}`, role: "USER" },
    });
    await setMemberPin(scryptMember.id, "5678");

    const legacySess = await createSession(legacyMember.id);
    const onboardingSess = await createSession(onboardingMember.id);
    const scryptSess = await createSession(scryptMember.id);

    expect(await validateSession(legacySess.token)).toBeNull();
    expect(
      await prisma.session.findUnique({ where: { tokenHash: hashToken(legacySess.token) } })
    ).toBeNull();

    expect((await validateSession(onboardingSess.token))?.member.id).toBe(onboardingMember.id);
    expect((await validateSession(scryptSess.token))?.member.id).toBe(scryptMember.id);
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
