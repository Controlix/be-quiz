import { PrismaClient } from "@prisma/client";

const DEFAULT_TEST_DATABASE_URL = "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test";

export async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL?.includes("schema=test")
    ? process.env.DATABASE_URL
    : DEFAULT_TEST_DATABASE_URL;

  const prisma = new PrismaClient({
    datasources: {
      db: { url },
    },
  });

  try {
    await prisma.rateLimiterFlexible.deleteMany({});
    await prisma.quiz.deleteMany({});
  } finally {
    await prisma.$disconnect();
  }
}
