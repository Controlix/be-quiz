import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Role } from "@prisma/client";
import { prisma } from "../../src/lib/db";
import * as auth from "../../src/lib/auth";
import { updateQuizDetailsAction } from "../../src/actions/quizActions";
import { QUIZ_LOCKED_MUTATION_ERROR } from "../../src/lib/quizLock";
import { domainEvents, DomainEvent } from "../../src/lib/events";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("updateQuizDetailsAction", () => {
  let regularUser: { id: string; name: string; role: Role };
  let adminUser: { id: string; name: string; role: Role };
  let futureQuiz: any;
  let startedQuiz: any;
  let cancelledQuiz: any;
  let archivedQuiz: any;

  beforeEach(async () => {
    vi.restoreAllMocks();
    domainEvents.clear();
    const suffix = `${Date.now()}-${Math.random()}`;

    regularUser = await prisma.member.create({
      data: { name: `EditUser-${suffix}`, role: "USER" },
    });
    adminUser = await prisma.member.create({
      data: { name: `EditAdmin-${suffix}`, role: "ADMIN" },
    });

    const baseStart = new Date(Date.now() + 86400000);
    futureQuiz = await prisma.quiz.create({
      data: {
        title: "Originele Titel",
        startsAt: baseStart,
        venueName: "Zaal A",
        address: "Korenmarkt 1, 9000 Gent",
        organizerEmail: "old@quiz.be",
        registrationUrl: "https://old.quiz.be/inschrijven",
        registrationNote: "Oude instructies",
        entryFee: "€20 / ploeg",
        flyerImageUrl: "/uploads/original.jpg",
        createdById: adminUser.id,
        team: { create: { name: "Ploeg", maxTeamSize: 4 } },
      },
      include: { team: true },
    });

    startedQuiz = await prisma.quiz.create({
      data: {
        title: "Gestarte Quiz",
        startsAt: new Date(Date.now() - 60000),
        address: "Antwerpen",
        createdById: adminUser.id,
        team: { create: { name: "Ploeg", maxTeamSize: 4 } },
      },
    });

    cancelledQuiz = await prisma.quiz.create({
      data: {
        title: "Geannuleerde Quiz",
        startsAt: baseStart,
        status: "CANCELLED",
        address: "Brugge",
        createdById: adminUser.id,
        team: { create: { name: "Ploeg", maxTeamSize: 4 } },
      },
    });

    archivedQuiz = await prisma.quiz.create({
      data: {
        title: "Gearchiveerde Quiz",
        startsAt: baseStart,
        status: "ARCHIVED",
        address: "Leuven",
        createdById: adminUser.id,
        team: { create: { name: "Ploeg", maxTeamSize: 4 } },
      },
    });
  });

  afterEach(async () => {
    const ids = [futureQuiz?.id, startedQuiz?.id, cancelledQuiz?.id, archivedQuiz?.id].filter(
      (id): id is string => Boolean(id)
    );
    if (ids.length > 0) {
      await prisma.quiz.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("rejects unauthenticated callers without modifying the database", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(null);
    const res = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Hacked",
      startsAt: new Date(Date.now() + 172800000),
      venueName: null,
      address: "Brussel",
      organizerEmail: null,
      entryFee: null,
    });
    expect(res).toEqual({ success: false, error: "Niet ingelogd" });
    const fresh = await prisma.quiz.findUnique({ where: { id: futureQuiz.id } });
    expect(fresh?.title).toBe("Originele Titel");
  });

  it("returns an error when quizId does not exist", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const res = await updateQuizDetailsAction("non-existent-quiz-id", {
      title: "Titel",
      startsAt: new Date(Date.now() + 172800000),
      venueName: null,
      address: "Gent",
      organizerEmail: null,
      entryFee: null,
    });
    expect(res).toEqual({ success: false, error: "Quiz niet gevonden" });
  });

  it("blocks regular USER from editing started, CANCELLED, or ARCHIVED quizzes while allowing ADMIN", async () => {
    for (const locked of [startedQuiz, cancelledQuiz, archivedQuiz]) {
      vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
      const userRes = await updateQuizDetailsAction(locked.id, {
        title: "Geblokkeerde Update",
        startsAt: new Date(Date.now() + 172800000),
        venueName: null,
        address: "Nieuw",
        organizerEmail: null,
        entryFee: null,
      });
      expect(userRes).toEqual({ success: false, error: QUIZ_LOCKED_MUTATION_ERROR });

      vi.spyOn(auth, "getSessionMember").mockResolvedValue(adminUser as any);
      const adminRes = await updateQuizDetailsAction(locked.id, {
        title: `Admin Fix ${locked.id}`,
        startsAt: new Date(Date.now() + 172800000),
        venueName: "Herstelde Zaal",
        address: "Herstelde Locatie",
        organizerEmail: "admin@quiz.be",
        entryFee: "€5 / persoon",
      });
      expect(adminRes.success).toBe(true);
    }
  });

  it("allows USER on open future quiz, updates venueName/address, clears optional fields with null, preserves governance fields, and emits quiz.details_updated", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const emitted: Array<Extract<DomainEvent, { type: "quiz.details_updated" }>> = [];
    domainEvents.subscribe("quiz.details_updated", (event) => {
      emitted.push(event);
    });

    const nextStart = new Date(2027, 2, 15, 20, 30);
    const res = await updateQuizDetailsAction(futureQuiz.id, {
      title: "  Aangepaste Titel  ",
      startsAt: nextStart.toISOString(),
      venueName: "  Zaal B  ",
      address: "  Veldstraat 5, 9000 Gent  ",
      organizerEmail: "",
      entryFee: null,
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.quiz.title).toBe("Aangepaste Titel");
      expect(new Date(res.quiz.startsAt).getTime()).toBe(nextStart.getTime());
      expect(res.quiz.venueName).toBe("Zaal B");
      expect(res.quiz.address).toBe("Veldstraat 5, 9000 Gent");
      expect(res.quiz.organizerEmail).toBeNull();
      expect(res.quiz.entryFee).toBeNull();
    }

    const updated = await prisma.quiz.findUnique({
      where: { id: futureQuiz.id },
      include: { team: true },
    });
    expect(updated?.title).toBe("Aangepaste Titel");
    expect(updated?.startsAt.getTime()).toBe(nextStart.getTime());
    expect(updated?.venueName).toBe("Zaal B");
    expect(updated?.address).toBe("Veldstraat 5, 9000 Gent");
    expect(updated?.organizerEmail).toBeNull();
    expect(updated?.entryFee).toBeNull();
    expect(updated?.flyerImageUrl).toBe("/uploads/original.jpg");
    expect(updated?.status).toBe("OPEN");
    expect(updated?.team?.maxTeamSize).toBe(4);
    expect(emitted).toHaveLength(1);
    expect(emitted[0].quizId).toBe(futureQuiz.id);
  });

  it("rejects empty title, both location fields empty, invalid/empty/null startsAt, invalid email, and overlong fields", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const validStart = new Date(Date.now() + 172800000);

    const emptyTitle = await updateQuizDetailsAction(futureQuiz.id, {
      title: "   ",
      startsAt: validStart,
      venueName: null,
      address: "Gent",
      organizerEmail: null,
      entryFee: null,
    });
    expect(emptyTitle.success).toBe(false);

    const emptyLocation = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Geldige Titel",
      startsAt: validStart,
      venueName: "  ",
      address: "   ",
      organizerEmail: null,
      entryFee: null,
    });
    expect(emptyLocation).toEqual({
      success: false,
      error: "Vul minstens een adres of zaalnaam in",
    });

    const nullStart = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Geldige Titel",
      startsAt: null as unknown as string,
      venueName: null,
      address: "Gent",
      organizerEmail: null,
      entryFee: null,
    });
    expect(nullStart.success).toBe(false);

    const emptyStart = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Geldige Titel",
      startsAt: "",
      venueName: null,
      address: "Gent",
      organizerEmail: null,
      entryFee: null,
    });
    expect(emptyStart.success).toBe(false);

    const invalidStart = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Geldige Titel",
      startsAt: "not-a-date",
      venueName: null,
      address: "Gent",
      organizerEmail: null,
      entryFee: null,
    });
    expect(invalidStart.success).toBe(false);

    const badEmail = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Geldige Titel",
      startsAt: validStart,
      venueName: null,
      address: "Gent",
      organizerEmail: "geen-email",
      entryFee: null,
    });
    expect(badEmail).toEqual({
      success: false,
      error: "Ongeldig e-mailadres voor organisatie",
    });

    const longTitle = await updateQuizDetailsAction(futureQuiz.id, {
      title: "A".repeat(101),
      startsAt: validStart,
      venueName: null,
      address: "Gent",
      organizerEmail: null,
      entryFee: null,
    });
    expect(longTitle).toEqual({
      success: false,
      error: "Titel mag maximaal 100 tekens bevatten",
    });
  });

  it("normalizes registrationUrl, trims registrationNote, and returns both on res.quiz", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const validStart = new Date(Date.now() + 172800000);

    const res = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Originele Titel",
      startsAt: validStart,
      venueName: "Zaal A",
      address: "Gent",
      organizerEmail: "old@quiz.be",
      entryFee: "€20 / ploeg",
      registrationUrl: "forms.gle/updated",
      registrationNote: "  Stuur bericht via WhatsApp  ",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.quiz.registrationUrl).toBe("https://forms.gle/updated");
      expect(res.quiz.registrationNote).toBe("Stuur bericht via WhatsApp");
    }

    const stored = await prisma.quiz.findUnique({ where: { id: futureQuiz.id } });
    expect(stored?.registrationUrl).toBe("https://forms.gle/updated");
    expect(stored?.registrationNote).toBe("Stuur bericht via WhatsApp");
  });

  it("clears registrationUrl and registrationNote to null when passed empty or whitespace strings", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const validStart = new Date(Date.now() + 172800000);

    const res = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Originele Titel",
      startsAt: validStart,
      venueName: null,
      address: "Zaal A, Gent",
      organizerEmail: "old@quiz.be",
      entryFee: "€20 / ploeg",
      registrationUrl: "",
      registrationNote: "   ",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.quiz.registrationUrl).toBeNull();
      expect(res.quiz.registrationNote).toBeNull();
    }

    const stored = await prisma.quiz.findUnique({ where: { id: futureQuiz.id } });
    expect(stored?.registrationUrl).toBeNull();
    expect(stored?.registrationNote).toBeNull();
  });

  it("preserves existing registrationUrl and registrationNote when omitted (undefined)", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const validStart = new Date(Date.now() + 172800000);

    const res = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Aangepaste Titel",
      startsAt: validStart,
      venueName: null,
      address: "Zaal A, Gent",
      organizerEmail: "old@quiz.be",
      entryFee: "€20 / ploeg",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.quiz.registrationUrl).toBe("https://old.quiz.be/inschrijven");
      expect(res.quiz.registrationNote).toBe("Oude instructies");
    }

    const stored = await prisma.quiz.findUnique({ where: { id: futureQuiz.id } });
    expect(stored?.registrationUrl).toBe("https://old.quiz.be/inschrijven");
    expect(stored?.registrationNote).toBe("Oude instructies");
  });

  it("rejects unsafe registrationUrl without overwriting existing registrationUrl in DB", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(regularUser as any);
    const validStart = new Date(Date.now() + 172800000);

    const res = await updateQuizDetailsAction(futureQuiz.id, {
      title: "Originele Titel",
      startsAt: validStart,
      venueName: null,
      address: "Zaal A, Gent",
      organizerEmail: "old@quiz.be",
      entryFee: "€20 / ploeg",
      registrationUrl: "javascript:alert(1)",
    });

    expect(res).toEqual({
      success: false,
      error: "Inschrijflink moet beginnen met http:// of https://",
    });

    const stored = await prisma.quiz.findUnique({ where: { id: futureQuiz.id } });
    expect(stored?.registrationUrl).toBe("https://old.quiz.be/inschrijven");
  });
});
