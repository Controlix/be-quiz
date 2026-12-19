import { PrismaClient } from "@prisma/client";
import { hashToken } from "@/lib/crypto";

const e2eDbUrl =
  process.env.E2E_DATABASE_URL || "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e";

const prisma = new PrismaClient({
  datasources: {
    db: { url: e2eDbUrl },
  },
});

export interface E2eSeedResult {
  adminId: string;
  userId: string;
  quizId: string;
  quizTitle: string;
}

export async function seedE2eState(): Promise<E2eSeedResult> {
  await prisma.rateLimiterFlexible.deleteMany({});
  await prisma.calendarEventMapping.deleteMany({});
  await prisma.feedback.deleteMany({});
  await prisma.quizRating.deleteMany({});
  await prisma.rsvp.deleteMany({});
  await prisma.team.deleteMany({});
  await prisma.quiz.deleteMany({});
  await prisma.session.deleteMany({});
  await prisma.invite.deleteMany({});
  await prisma.member.deleteMany({});
  await prisma.teamSetting.deleteMany({});

  await prisma.teamSetting.create({
    data: {
      id: "singleton",
      defaultTeamName: "Onze Quizploeg",
    },
  });

  const admin = await prisma.member.create({
    data: {
      name: "Marc",
      role: "ADMIN",
      pinHash: hashToken("1234"),
    },
  });

  const user = await prisma.member.create({
    data: {
      name: "Sarah",
      role: "USER",
      pinHash: hashToken("5678"),
    },
  });

  const startsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const quizTitle = "E2E Café Quiz";

  const quiz = await prisma.quiz.create({
    data: {
      title: quizTitle,
      location: "Gent",
      startsAt,
      createdById: admin.id,
      team: {
        create: {
          name: "Onze Quizploeg",
          maxTeamSize: 4,
        },
      },
    },
  });

  return {
    adminId: admin.id,
    userId: user.id,
    quizId: quiz.id,
    quizTitle,
  };
}

export async function seedMultiQuizE2eState(): Promise<E2eSeedResult> {
  const seeded = await seedE2eState();

  await prisma.member.create({
    data: {
      name: "Pieter",
      role: "ADMIN",
      pinHash: hashToken("9012"),
    },
  });

  await prisma.member.create({
    data: {
      name: "Gast",
      role: "GUEST",
      pinHash: hashToken("4321"),
    },
  });

  const extraQuizzes = [
    { title: "E2E Zondag Quiz", location: "Antwerpen", daysAhead: 14 },
    { title: "E2E Kwisavond", location: "Leuven", daysAhead: 21 },
    { title: "E2E Finale Quiz", location: "Brugge", daysAhead: 28 },
  ];

  for (const item of extraQuizzes) {
    await prisma.quiz.create({
      data: {
        title: item.title,
        location: item.location,
        startsAt: new Date(Date.now() + item.daysAhead * 24 * 60 * 60 * 1000),
        createdById: seeded.adminId,
        team: {
          create: {
            name: "Onze Quizploeg",
            maxTeamSize: 4,
          },
        },
      },
    });
  }

  await prisma.feedback.create({
    data: {
      category: "IDEA",
      message: "E2E Feedback voor responsieve kaartweergave",
      pageUrl: "/quizzes",
      memberId: seeded.adminId,
    },
  });

  return seeded;
}

export async function disconnectE2eDb(): Promise<void> {
  await prisma.$disconnect();
}
