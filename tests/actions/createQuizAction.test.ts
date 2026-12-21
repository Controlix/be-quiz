import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { prisma } from "../../src/lib/db";
import * as auth from "../../src/lib/auth";
import { createQuizAction } from "../../src/actions/quizActions";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("createQuizAction — venue/address & registration channels", () => {
  const createdQuizIds: string[] = [];
  const createdMemberIds: string[] = [];

  async function createTestMember() {
    const member = await prisma.member.create({
      data: {
        name: `CreateQuizUser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role: "USER",
      },
    });
    createdMemberIds.push(member.id);
    return member;
  }

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();
  });

  afterEach(async () => {
    if (createdQuizIds.length > 0) {
      await prisma.quiz.deleteMany({ where: { id: { in: createdQuizIds } } });
      createdQuizIds.length = 0;
    }
    if (createdMemberIds.length > 0) {
      await prisma.quiz.deleteMany({ where: { createdById: { in: createdMemberIds } } });
      await prisma.member.deleteMany({ where: { id: { in: createdMemberIds } } });
      createdMemberIds.length = 0;
    }
    await resetRateLimitersForTest();
  });

  it("persists separated venueName, address, normalized registrationUrl, and trimmed registrationNote into PostgreSQL", async () => {
    const member = await createTestMember();
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(member);

    const res = await createQuizAction({
      title: "Lente Quiz",
      startsAt: new Date(Date.now() + 86400000),
      venueName: "  Zaal Centrum  ",
      address: "  Korenmarkt 10, 9000 Gent  ",
      maxTeamSize: 4,
      registrationUrl: "forms.gle/abc123",
      registrationNote: "  Via WhatsApp 0470...  ",
    });

    expect(res.success).toBe(true);
    expect(res.quizId).toBeDefined();
    if (res.quizId) createdQuizIds.push(res.quizId);

    const stored = await prisma.quiz.findUnique({ where: { id: res.quizId! } });
    expect(stored?.venueName).toBe("Zaal Centrum");
    expect(stored?.address).toBe("Korenmarkt 10, 9000 Gent");
    expect(stored?.registrationUrl).toBe("https://forms.gle/abc123");
    expect(stored?.registrationNote).toBe("Via WhatsApp 0470...");
  });

  it("rejects empty location, unsafe registrationUrl, and overlong registrationNote without creating a quiz row", async () => {
    const member = await createTestMember();
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(member);
    const startsAt = new Date(Date.now() + 86400000);

    const emptyLocRes = await createQuizAction({
      title: "Zonder Adres Quiz",
      startsAt,
      venueName: "   ",
      address: "",
      maxTeamSize: 4,
    });
    expect(emptyLocRes).toEqual({
      success: false,
      error: "Vul minstens een adres of zaalnaam in",
    });

    const badUrlRes = await createQuizAction({
      title: "Onveilige Link Quiz",
      startsAt,
      address: "Gent",
      maxTeamSize: 4,
      registrationUrl: "javascript:alert(1)",
    });
    if (badUrlRes.quizId) createdQuizIds.push(badUrlRes.quizId);

    expect(badUrlRes).toEqual({
      success: false,
      error: "Inschrijflink moet beginnen met http:// of https://",
    });

    const longNoteRes = await createQuizAction({
      title: "Te Lange Instructies Quiz",
      startsAt,
      address: "Gent",
      maxTeamSize: 4,
      registrationNote: "A".repeat(301),
    });
    if (longNoteRes.quizId) createdQuizIds.push(longNoteRes.quizId);

    expect(longNoteRes).toEqual({
      success: false,
      error: "Inschrijfinstructies mogen maximaal 300 tekens bevatten",
    });

    const createdCount = await prisma.quiz.count({
      where: { createdById: member.id },
    });
    expect(createdCount).toBe(0);
  });
});
