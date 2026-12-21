import { domainEvents, DomainEvent } from "@/lib/events";
import { prisma } from "@/lib/db";
import { mappingRepository } from "./mappingRepository";
import { GoogleCalendarClient, getGoogleCalendarClient } from "./googleCalendarClient";
import {
  formatGoogleCalendarPayload,
  formatLineupSummary,
  GoogleCalendarEventPayload,
} from "./formatter";

export interface SharedCalendarSubscriberOptions {
  client?: GoogleCalendarClient | null;
  calendarId?: string;
  appUrl?: string;
}

const globalForCalendar = globalThis as unknown as {
  __calendarSubscriberRegistered__?: boolean;
};

async function loadQuizWithTeam(quizId: string) {
  return prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      team: {
        include: {
          rsvps: {
            include: { member: true, invitedBy: true },
            orderBy: { queuedSince: "asc" },
          },
          paidBy: true,
        },
      },
    },
  });
}

type LoadedQuizWithTeam = NonNullable<Awaited<ReturnType<typeof loadQuizWithTeam>>>;

function buildCalendarPayload(
  quiz: LoadedQuizWithTeam,
  appUrlOverride?: string
): GoogleCalendarEventPayload | null {
  if (!quiz.team?.registeredAt) {
    return null;
  }

  const attendingRsvps = quiz.team.rsvps.filter((r) => r.status === "ATTENDING");
  const lineup = formatLineupSummary(attendingRsvps.slice(0, quiz.team.maxTeamSize));
  const payment = {
    fee: quiz.entryFee,
    isPaid: Boolean(quiz.team.paidAt),
    payerName: quiz.team.paidBy?.name || null,
  };

  return formatGoogleCalendarPayload({
    quiz: {
      id: quiz.id,
      title: quiz.title,
      startsAt: quiz.startsAt,
      durationMinutes: quiz.durationMinutes,
      venueName: quiz.venueName,
      address: quiz.address,
      timeZone: quiz.timeZone,
    },
    lineup,
    payment,
    appUrl: appUrlOverride || process.env.APP_URL,
  });
}

async function handleTeamRegistered(
  quizId: string,
  activeClient: GoogleCalendarClient,
  activeCalendarId: string,
  appUrlOverride?: string
): Promise<void> {
  const quiz = await loadQuizWithTeam(quizId);
  if (!quiz) return;
  const payload = buildCalendarPayload(quiz, appUrlOverride);
  if (!payload) return;

  const existingMapping = await mappingRepository.findByQuizId(quiz.id);
  if (!existingMapping) {
    const created = await activeClient.insertEvent(activeCalendarId, payload);
    await mappingRepository.upsertMapping(quiz.id, created.id, activeCalendarId);
    return;
  }

  const updateResult = await activeClient.updateEvent(
    existingMapping.calendarId,
    existingMapping.externalEventId,
    payload
  );
  if (updateResult.notFound) {
    // External event was deleted in Google Calendar: recreate and update mapping
    const created = await activeClient.insertEvent(activeCalendarId, payload);
    await mappingRepository.upsertMapping(quiz.id, created.id, activeCalendarId);
  } else {
    await mappingRepository.upsertMapping(
      quiz.id,
      existingMapping.externalEventId,
      existingMapping.calendarId
    );
  }
}

async function handleRegistrationOrQuizCancelled(
  quizId: string,
  activeClient: GoogleCalendarClient
): Promise<void> {
  const existingMapping = await mappingRepository.findByQuizId(quizId);
  if (!existingMapping) return;

  await activeClient.deleteEvent(existingMapping.calendarId, existingMapping.externalEventId);
  await mappingRepository.deleteByQuizId(quizId);
}

async function handleQuizOrTeamChanged(
  quizId: string,
  activeClient: GoogleCalendarClient,
  appUrlOverride?: string
): Promise<void> {
  const existingMapping = await mappingRepository.findByQuizId(quizId);
  if (!existingMapping) return;

  const quiz = await loadQuizWithTeam(quizId);
  const payload =
    quiz && quiz.status !== "CANCELLED" ? buildCalendarPayload(quiz, appUrlOverride) : null;

  if (!payload) {
    await activeClient.deleteEvent(existingMapping.calendarId, existingMapping.externalEventId);
    await mappingRepository.deleteByQuizId(quizId);
    return;
  }

  const updateResult = await activeClient.updateEvent(
    existingMapping.calendarId,
    existingMapping.externalEventId,
    payload
  );
  if (updateResult.notFound) {
    // Event was deleted in Google Calendar: clean up stale mapping
    await mappingRepository.deleteByQuizId(quizId);
  } else {
    await mappingRepository.upsertMapping(
      quizId,
      existingMapping.externalEventId,
      existingMapping.calendarId
    );
  }
}

export function registerSharedCalendarSubscriber(
  options?: SharedCalendarSubscriberOptions
): () => void {
  if (globalForCalendar.__calendarSubscriberRegistered__) {
    return () => {};
  }

  const client = options?.client ?? getGoogleCalendarClient();
  const calendarId = options?.calendarId ?? process.env.GOOGLE_CALENDAR_ID;

  if (!client || !calendarId) {
    return () => {};
  }

  globalForCalendar.__calendarSubscriberRegistered__ = true;

  const activeClient: GoogleCalendarClient = client;
  const activeCalendarId: string = calendarId;

  async function handleEvent(event: DomainEvent): Promise<void> {
    try {
      if (event.type === "team.registered") {
        await handleTeamRegistered(event.quizId, activeClient, activeCalendarId, options?.appUrl);
      } else if (event.type === "team.registration_cancelled" || event.type === "quiz.cancelled") {
        await handleRegistrationOrQuizCancelled(event.quizId, activeClient);
      } else if (
        event.type === "quiz.details_updated" ||
        event.type === "team.roster_changed" ||
        event.type === "team.payment_changed"
      ) {
        await handleQuizOrTeamChanged(event.quizId, activeClient, options?.appUrl);
      }
    } catch (error) {
      console.error("[GoogleCalendarSync] Error syncing quiz:", {
        quizId: "quizId" in event ? event.quizId : undefined,
        eventType: event.type,
        error,
      });
    }
  }

  const unsubs: Array<() => void> = [
    domainEvents.subscribe("team.registered", handleEvent),
    domainEvents.subscribe("team.registration_cancelled", handleEvent),
    domainEvents.subscribe("quiz.cancelled", handleEvent),
    domainEvents.subscribe("quiz.details_updated", handleEvent),
    domainEvents.subscribe("team.roster_changed", handleEvent),
    domainEvents.subscribe("team.payment_changed", handleEvent),
  ];

  return () => {
    globalForCalendar.__calendarSubscriberRegistered__ = false;
    for (const unsub of unsubs) {
      unsub();
    }
  };
}
