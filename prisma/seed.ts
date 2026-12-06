import crypto from "crypto";
import path from "path";
import { pathToFileURL } from "url";
import { PrismaClient } from "@prisma/client";

export function resolveSeedAdminToken(
  nodeEnv = process.env.NODE_ENV,
  explicitToken = process.env.SEED_ADMIN_INVITE_TOKEN
): { token: string; isDefaultDevToken: boolean } {
  const trimmedExplicit = explicitToken?.trim();
  if (nodeEnv === "development" && !trimmedExplicit) {
    return { token: "admin-marc-login", isDefaultDevToken: true };
  }
  return {
    token: trimmedExplicit || crypto.randomBytes(24).toString("hex"),
    isDefaultDevToken: false,
  };
}

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log("Seeding database...");

    // Purge existing dummy quizzes, teams, and dummy members for clean production state
    await prisma.rsvp.deleteMany({});
    await prisma.team.deleteMany({});
    await prisma.quiz.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.invite.deleteMany({});
    await prisma.member.deleteMany({
      where: { id: { not: "admin-seed-id" } },
    });

    // Seed TeamSetting singleton
    await prisma.teamSetting.upsert({
      where: { id: "singleton" },
      update: {
        defaultTeamName: "Onze Quizploeg",
      },
      create: {
        id: "singleton",
        defaultTeamName: "Onze Quizploeg",
      },
    });

    // Seed initial Admin member (Marc)
    const admin = await prisma.member.upsert({
      where: { id: "admin-seed-id" },
      update: {
        name: "Marc",
        role: "ADMIN",
      },
      create: {
        id: "admin-seed-id",
        name: "Marc",
        role: "ADMIN",
      },
    });

    // Seed Marc's admin invite token (dev convenience token only in development)
    const { token: adminToken, isDefaultDevToken } = resolveSeedAdminToken();
    const adminHash = crypto.createHash("sha256").update(adminToken).digest("hex");
    await prisma.invite.upsert({
      where: { memberId: admin.id },
      update: { tokenHash: adminHash, usedAt: null },
      create: {
        memberId: admin.id,
        tokenHash: adminHash,
        usedAt: null,
      },
    });

    if (!isDefaultDevToken) {
      console.log(`Admin onboarding invite URL (one-time use): /auth/join?token=${adminToken}`);
    }

    console.log("Database seeded successfully with clean production state (Marc only, 0 quizzes).");
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(path.resolve(process.argv[1] || "")).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
