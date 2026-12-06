import { prisma } from "@/lib/db";
import { Quiz, Team } from "@prisma/client";
import { domainEvents } from "@/lib/events";

export async function getConfiguredTeamName(): Promise<string | null> {
  const settings = await prisma.teamSetting.findUnique({
    where: { id: "singleton" },
  });
  const name = settings?.defaultTeamName?.trim();
  return name && name.length > 0 ? name : null;
}

export async function getDefaultTeamName(): Promise<string> {
  const name = await getConfiguredTeamName();
  return name ?? "KwisVrienden";
}

export function formatStructuredEntryFee(
  amount?: number | string,
  unit: "TEAM" | "PERSON" = "TEAM"
): string | undefined {
  if (amount === undefined || amount === null) return undefined;
  const cleanAmount = String(amount)
    .replace(/[^0-9.,]/g, "")
    .trim();
  if (!cleanAmount) return undefined;

  const unitLabel = unit === "PERSON" ? "persoon" : "ploeg";
  return `€${cleanAmount} / ${unitLabel}`;
}

export function parseStructuredEntryFee(entryFee?: string | null): {
  amount: string;
  unit: "TEAM" | "PERSON";
} {
  if (!entryFee) {
    return { amount: "", unit: "TEAM" };
  }
  const unit: "TEAM" | "PERSON" = /persoon|pp|p\.p\./i.test(entryFee) ? "PERSON" : "TEAM";
  const match = entryFee.match(/[0-9]+([.,][0-9]+)?/);
  return {
    amount: match ? match[0] : "",
    unit,
  };
}

export interface CreateQuizInput {
  title: string;
  startsAt: Date;
  timeZone?: string;
  durationMinutes?: number;
  location: string;
  maxTeamSize: number;
  organizerEmail?: string;
  registrationUrl?: string;
  entryFee?: string;
  notes?: string;
  flyerImageUrl?: string;
}

export interface QuizValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

export function validateQuizFields(data: {
  title?: string;
  location?: string;
  organizerEmail?: string | null;
  entryFee?: string | null;
}): QuizValidationResult {
  const errors: Record<string, string> = {};

  if (data.title && data.title.trim().length > 100) {
    errors.title = "Titel mag maximaal 100 tekens bevatten";
  }

  if (data.location && data.location.trim().length > 120) {
    errors.location = "Locatie mag maximaal 120 tekens bevatten";
  }

  if (data.entryFee && data.entryFee.trim().length > 40) {
    errors.entryFee = "Inschrijfgeld mag maximaal 40 tekens bevatten";
  }

  if (data.organizerEmail && data.organizerEmail.trim().length > 0) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.organizerEmail.trim())) {
      errors.organizerEmail = "Ongeldig e-mailadres voor organisatie";
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export async function createQuiz(
  data: CreateQuizInput,
  creatorId: string,
  options?: { maxOpenQuizzes?: number }
): Promise<Quiz & { team: Team }> {
  // Fetch default team name from singleton
  const settings = await prisma.teamSetting.findUnique({
    where: { id: "singleton" },
  });
  const defaultTeamName = settings?.defaultTeamName || "De Quizvrienden";
  const maxOpenQuizzes = options?.maxOpenQuizzes ?? 50;

  return prisma.$transaction(async (tx) => {
    const openCount = await tx.quiz.count({
      where: {
        status: "OPEN",
        startsAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
    });
    if (openCount >= maxOpenQuizzes) {
      throw new Error(`Maximum aantal actieve quizzen (${maxOpenQuizzes}) bereikt.`);
    }

    const quiz = await tx.quiz.create({
      data: {
        title: data.title,
        startsAt: data.startsAt,
        timeZone: data.timeZone || "Europe/Brussels",
        durationMinutes: data.durationMinutes || 180,
        location: data.location,
        organizerEmail: data.organizerEmail,
        registrationUrl: data.registrationUrl,
        entryFee: data.entryFee,
        notes: data.notes,
        flyerImageUrl: data.flyerImageUrl,
        createdById: creatorId,
        team: {
          create: {
            name: defaultTeamName,
            maxTeamSize: data.maxTeamSize,
          },
        },
      },
      include: {
        team: true,
      },
    });

    return quiz as Quiz & { team: Team };
  });
}

export async function getAllQuizzes() {
  return prisma.quiz.findMany({
    include: {
      team: {
        include: {
          rsvps: {
            include: {
              member: true,
              invitedBy: true,
            },
          },
        },
      },
      createdBy: true,
    },
    orderBy: {
      startsAt: "asc",
    },
  });
}

export async function getQuizById(id: string) {
  return prisma.quiz.findUnique({
    where: { id },
    include: {
      team: {
        include: {
          rsvps: {
            include: {
              member: true,
              invitedBy: true,
            },
            orderBy: {
              queuedSince: "asc",
            },
          },
          paidBy: true,
          registeredBy: true,
        },
      },
      createdBy: true,
    },
  });
}

export interface UpdateQuizDetailsInput {
  title?: string;
  startsAt?: Date;
  timeZone?: string;
  durationMinutes?: number;
  location?: string;
  organizerEmail?: string | null;
  registrationUrl?: string | null;
  entryFee?: string | null;
  notes?: string | null;
  flyerImageUrl?: string | null;
  maxTeamSize?: number;
}

export async function updateQuizDetails(
  quizId: string,
  data: UpdateQuizDetailsInput
): Promise<Quiz> {
  const quiz = await prisma.quiz.update({
    where: { id: quizId },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.startsAt !== undefined && { startsAt: data.startsAt }),
      ...(data.timeZone !== undefined && { timeZone: data.timeZone }),
      ...(data.durationMinutes !== undefined && { durationMinutes: data.durationMinutes }),
      ...(data.location !== undefined && { location: data.location }),
      ...(data.organizerEmail !== undefined && { organizerEmail: data.organizerEmail }),
      ...(data.registrationUrl !== undefined && { registrationUrl: data.registrationUrl }),
      ...(data.entryFee !== undefined && { entryFee: data.entryFee }),
      ...(data.notes !== undefined && { notes: data.notes }),
      ...(data.flyerImageUrl !== undefined && { flyerImageUrl: data.flyerImageUrl }),
    },
  });

  if (data.maxTeamSize !== undefined) {
    await prisma.team.updateMany({
      where: { quizId },
      data: { maxTeamSize: data.maxTeamSize },
    });
  }

  domainEvents.emit({
    type: "quiz.details_updated",
    quizId,
    occurredAt: new Date(),
  });

  return quiz;
}

export async function cancelQuiz(quizId: string): Promise<Quiz> {
  const quiz = await prisma.quiz.update({
    where: { id: quizId },
    data: { status: "CANCELLED" },
  });

  domainEvents.emit({
    type: "quiz.cancelled",
    quizId,
    occurredAt: new Date(),
  });

  return quiz;
}
