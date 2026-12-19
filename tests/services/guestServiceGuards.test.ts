import { describe, it, expect } from "vitest";
import { prisma } from "../../src/lib/db";
import { READ_ONLY_GUEST_ERROR } from "../../src/lib/auth";
import { createQuiz } from "../../src/services/quizService";
import { adminOverrideAttend, adminOverrideDecline } from "../../src/services/rsvpService";
import { registerTeam } from "../../src/services/registrationService";
import { toggleFeePayment } from "../../src/services/paymentService";

describe("read-only GUEST service safeguards", () => {
  async function createUnlockedQuizFixture(prefix: string) {
    const suffix = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const admin = await prisma.member.create({
      data: { name: `Admin-${suffix}`, role: "ADMIN" },
    });
    const guest = await prisma.member.create({
      data: { name: `Guest-${suffix}`, role: "GUEST" },
    });
    const quiz = await createQuiz(
      {
        title: `Guest Guard Quiz ${suffix}`,
        startsAt: new Date(Date.now() + 86_400_000),
        location: "Gent",
        maxTeamSize: 4,
      },
      admin.id
    );
    return { admin, guest, quiz };
  }

  it("rejects adminOverrideAttend and adminOverrideDecline for GUEST targets without creating Rsvp rows", async () => {
    const { admin, guest, quiz } = await createUnlockedQuizFixture("override");

    await expect(adminOverrideAttend(quiz.team.id, guest.id, admin.id)).rejects.toThrow(
      "Gastaccounts kunnen niet ingeschreven worden voor een quiz."
    );

    await expect(adminOverrideDecline(quiz.team.id, guest.id, admin.id)).rejects.toThrow(
      "Gastaccounts kunnen niet ingeschreven worden voor een quiz."
    );

    const rsvpCount = await prisma.rsvp.count({
      where: {
        teamId: quiz.team.id,
        memberId: guest.id,
      },
    });
    expect(rsvpCount).toBe(0);
  });

  it("rejects registerTeam and toggleFeePayment for GUEST actorRole even on unlocked future quizzes", async () => {
    const { guest, quiz } = await createUnlockedQuizFixture("logistics");

    await expect(registerTeam(quiz.team.id, guest.id, "GUEST")).rejects.toThrow(
      READ_ONLY_GUEST_ERROR
    );

    await expect(toggleFeePayment(quiz.team.id, guest.id, "GUEST")).rejects.toThrow(
      READ_ONLY_GUEST_ERROR
    );

    const reloadedTeam = await prisma.team.findUniqueOrThrow({
      where: { id: quiz.team.id },
      select: {
        registeredAt: true,
        registeredById: true,
        paidAt: true,
        paidById: true,
      },
    });
    expect(reloadedTeam.registeredAt).toBeNull();
    expect(reloadedTeam.registeredById).toBeNull();
    expect(reloadedTeam.paidAt).toBeNull();
    expect(reloadedTeam.paidById).toBeNull();
  });
});
