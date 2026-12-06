import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { resolveSeedAdminToken } from "../../prisma/seed";

describe("Seed & Legacy Invite Safety", () => {
  it("uses admin-marc-login only in development and generates a random token in production", () => {
    const dev = resolveSeedAdminToken("development");
    expect(dev.token).toBe("admin-marc-login");
    expect(dev.isDefaultDevToken).toBe(true);

    const prodA = resolveSeedAdminToken("production");
    const prodB = resolveSeedAdminToken("production");
    expect(prodA.isDefaultDevToken).toBe(false);
    expect(prodA.token).not.toBe("admin-marc-login");
    expect(prodA.token.length).toBeGreaterThanOrEqual(32);
    expect(prodA.token).not.toBe(prodB.token);

    const explicit = resolveSeedAdminToken("production", "custom-one-time-token");
    expect(explicit.token).toBe("custom-one-time-token");
    expect(explicit.isDefaultDevToken).toBe(false);
  });

  it("exposes the RateLimiterFlexible Prisma table and does not retain legacy admin-marc-login seed invites", async () => {
    const legacyHash = createHash("sha256").update("admin-marc-login").digest("hex");
    const legacyInvite = await prisma.invite.findUnique({ where: { tokenHash: legacyHash } });
    expect(legacyInvite).toBeNull();

    const key = `seed-safety-check-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: { key, points: 1, expire: new Date(Date.now() + 60_000) },
    });
    const row = await prisma.rateLimiterFlexible.findUnique({ where: { key } });
    expect(row?.points).toBe(1);
    await prisma.rateLimiterFlexible.delete({ where: { key } });
  });
});
