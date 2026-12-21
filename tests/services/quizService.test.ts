import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { prisma } from "../../src/lib/db";
import { createQuiz, updateQuizDetails } from "../../src/services/quizService";
import { domainEvents } from "../../src/lib/events";

describe("quizService — venueName & address separation", () => {
  const createdQuizIds: string[] = [];
  const createdMemberIds: string[] = [];

  async function createCreator() {
    const member = await prisma.member.create({
      data: {
        name: `QuizSvcUser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role: "ADMIN",
      },
    });
    createdMemberIds.push(member.id);
    return member;
  }

  beforeEach(() => {
    domainEvents.clear();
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
  });

  it("creates quizzes with address-only, venue-only, and both while normalizing blanks to null", async () => {
    const creator = await createCreator();
    const startsAt = new Date(Date.now() + 86400000);

    const addressOnly = await createQuiz(
      {
        title: "Adres Alleen Quiz",
        startsAt,
        address: "  Opwijksestraat 22, 9280 Lebbeke  ",
        venueName: "   ",
        maxTeamSize: 4,
      },
      creator.id
    );
    createdQuizIds.push(addressOnly.id);
    expect(addressOnly.address).toBe("Opwijksestraat 22, 9280 Lebbeke");
    expect(addressOnly.venueName).toBeNull();

    const venueOnly = await createQuiz(
      {
        title: "Zaal Alleen Quiz",
        startsAt,
        venueName: "  Bij Peter thuis  ",
        address: "",
        maxTeamSize: 4,
      },
      creator.id
    );
    createdQuizIds.push(venueOnly.id);
    expect(venueOnly.venueName).toBe("Bij Peter thuis");
    expect(venueOnly.address).toBeNull();

    const both = await createQuiz(
      {
        title: "Beide Velden Quiz",
        startsAt,
        venueName: "  Turnzaal  ",
        address: "  Opwijksestraat 22, 9280 Lebbeke ",
        maxTeamSize: 4,
      },
      creator.id
    );
    createdQuizIds.push(both.id);
    expect(both.venueName).toBe("Turnzaal");
    expect(both.address).toBe("Opwijksestraat 22, 9280 Lebbeke");
  });

  it("rejects creating a quiz when both venueName and address are empty or whitespace", async () => {
    const creator = await createCreator();
    const startsAt = new Date(Date.now() + 86400000);

    await expect(
      createQuiz(
        {
          title: "Zonder Locatie",
          startsAt,
          venueName: "   ",
          address: "",
          maxTeamSize: 4,
        },
        creator.id
      )
    ).rejects.toThrow("Vul minstens een adres of zaalnaam in");
  });

  it("preserves existing venueName and address on partial update and guards clearing the last location field", async () => {
    const creator = await createCreator();
    const startsAt = new Date(Date.now() + 86400000);

    const quiz = await createQuiz(
      {
        title: "Origineel",
        startsAt,
        venueName: "Turnzaal",
        address: "Opwijksestraat 22, 9280 Lebbeke",
        maxTeamSize: 4,
      },
      creator.id
    );
    createdQuizIds.push(quiz.id);

    const titleOnly = await updateQuizDetails(quiz.id, { title: "Nieuwe Titel" });
    expect(titleOnly.title).toBe("Nieuwe Titel");
    expect(titleOnly.venueName).toBe("Turnzaal");
    expect(titleOnly.address).toBe("Opwijksestraat 22, 9280 Lebbeke");

    // Clearing venueName succeeds while address remains non-empty
    const clearedVenue = await updateQuizDetails(quiz.id, { venueName: null });
    expect(clearedVenue.venueName).toBeNull();
    expect(clearedVenue.address).toBe("Opwijksestraat 22, 9280 Lebbeke");

    // Clearing address when venueName is already null must throw
    await expect(updateQuizDetails(quiz.id, { address: "   " })).rejects.toThrow(
      "Vul minstens een adres of zaalnaam in"
    );

    const stillStored = await prisma.quiz.findUnique({ where: { id: quiz.id } });
    expect(stillStored?.address).toBe("Opwijksestraat 22, 9280 Lebbeke");
  });
});
