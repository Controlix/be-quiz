import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Member } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/crypto";
import * as auth from "@/lib/auth";
import { READ_ONLY_GUEST_ERROR } from "@/lib/auth";
import { createQuizAction, updateQuizDetailsAction } from "@/actions/quizActions";
import { joinQuizRsvpAction, declineQuizRsvpAction } from "@/actions/rsvpActions";
import { addGuestAction, removeGuestAction } from "@/actions/guestActions";
import { setRegisteredAction, toggleFeePaidAction } from "@/actions/registrationActions";
import { rateQuizAction } from "@/actions/ratingActions";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("GUEST read-only enforcement across mutating Server Actions", () => {
  let creatorMember: Member;
  let guestMember: Member;
  let futureQuizId: string;
  let futureTeamId: string;
  let concludedQuizId: string;
  let concludedTeamId: string;
  let guestRsvpId: string;
  const createdMemberIds: string[] = [];
  const createdQuizIds: string[] = [];

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();

    const suffix = `${Date.now()}-${randomUUID().slice(0, 8)}`;

    creatorMember = await prisma.member.create({
      data: {
        name: `Creator-${suffix}`,
        role: "USER",
        pinHash: hashToken("1111"),
      },
    });
    createdMemberIds.push(creatorMember.id);

    guestMember = await prisma.member.create({
      data: {
        name: `Guest-${suffix}`,
        role: "GUEST",
        pinHash: hashToken("2222"),
      },
    });
    createdMemberIds.push(guestMember.id);

    const futureQuiz = await prisma.quiz.create({
      data: {
        title: "Open Future Quiz",
        startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        location: "Gent",
        createdById: creatorMember.id,
        team: {
          create: {
            name: "Ploeg",
            maxTeamSize: 4,
          },
        },
      },
      include: { team: true },
    });
    futureQuizId = futureQuiz.id;
    futureTeamId = futureQuiz.team!.id;
    createdQuizIds.push(futureQuizId);

    const guestRsvp = await prisma.rsvp.create({
      data: {
        teamId: futureTeamId,
        guestName: "Bestaande Gast",
        invitedById: guestMember.id,
        status: "ATTENDING",
        queuedSince: new Date(),
      },
    });
    guestRsvpId = guestRsvp.id;

    const concludedQuiz = await prisma.quiz.create({
      data: {
        title: "Concluded Quiz",
        startsAt: new Date(Date.now() - 36_000_000),
        durationMinutes: 180,
        location: "Antwerpen",
        createdById: creatorMember.id,
        team: {
          create: {
            name: "Ploeg",
            maxTeamSize: 4,
          },
        },
      },
      include: { team: true },
    });
    concludedQuizId = concludedQuiz.id;
    concludedTeamId = concludedQuiz.team!.id;
    createdQuizIds.push(concludedQuizId);

    await prisma.rsvp.create({
      data: {
        teamId: concludedTeamId,
        memberId: guestMember.id,
        status: "ATTENDING",
        queuedSince: new Date(Date.now() - 36_000_000),
      },
    });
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

  it("rejects all 9 non-admin mutating Server Actions for a GUEST session and leaves DB unchanged", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(guestMember);

    const [quizCountBefore, rsvpCountBefore, ratingCountBefore, teamBefore] = await Promise.all([
      prisma.quiz.count(),
      prisma.rsvp.count(),
      prisma.quizRating.count(),
      prisma.team.findUniqueOrThrow({
        where: { id: futureTeamId },
        select: { registeredAt: true, paidAt: true },
      }),
    ]);

    const expectedError = { success: false, error: READ_ONLY_GUEST_ERROR };

    expect(
      await createQuizAction({
        title: "Guest Blocked Quiz",
        startsAt: new Date(Date.now() + 86_400_000),
        location: "Gent",
        maxTeamSize: 4,
      })
    ).toEqual(expectedError);

    expect(
      await updateQuizDetailsAction(futureQuizId, {
        title: "Hacked Title",
        startsAt: new Date(Date.now() + 172_800_000),
        location: "Brussel",
        organizerEmail: null,
        entryFee: null,
      })
    ).toEqual(expectedError);

    expect(await joinQuizRsvpAction(futureTeamId, guestMember.id, futureQuizId)).toEqual(
      expectedError
    );

    expect(await declineQuizRsvpAction(futureTeamId, guestMember.id, futureQuizId)).toEqual(
      expectedError
    );

    expect(await addGuestAction(futureTeamId, "Nieuwe Gast")).toEqual(expectedError);

    expect(await removeGuestAction(guestRsvpId, futureTeamId)).toEqual(expectedError);

    expect(await setRegisteredAction(futureTeamId, guestMember.id)).toEqual(expectedError);

    expect(await toggleFeePaidAction(futureTeamId, guestMember.id)).toEqual(expectedError);

    expect(await rateQuizAction(concludedQuizId, 5)).toEqual(expectedError);

    const [quizCountAfter, rsvpCountAfter, ratingCountAfter, teamAfter, quizAfter] =
      await Promise.all([
        prisma.quiz.count(),
        prisma.rsvp.count(),
        prisma.quizRating.count(),
        prisma.team.findUniqueOrThrow({
          where: { id: futureTeamId },
          select: { registeredAt: true, paidAt: true },
        }),
        prisma.quiz.findUniqueOrThrow({
          where: { id: futureQuizId },
          select: { title: true, location: true },
        }),
      ]);

    expect(quizCountAfter).toBe(quizCountBefore);
    expect(rsvpCountAfter).toBe(rsvpCountBefore);
    expect(ratingCountAfter).toBe(ratingCountBefore);
    expect(teamAfter.registeredAt).toEqual(teamBefore.registeredAt);
    expect(teamAfter.paidAt).toEqual(teamBefore.paidAt);
    expect(quizAfter.title).toBe("Open Future Quiz");
    expect(quizAfter.location).toBe("Gent");
  });
});
