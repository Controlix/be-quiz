import { getCalendarLocation, normalizeLocationParts } from "@/lib/quizLocation";

export interface GoogleCalendarEventPayload {
  summary: string;
  location: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  description: string;
}

function formatAttendeeDisplayName(attendee: {
  member?: { name: string } | null;
  guestName?: string | null;
  invitedBy?: { name: string } | null;
}): string {
  if (attendee.member?.name) {
    return attendee.member.name;
  }
  if (!attendee.guestName) {
    return "Gast";
  }
  return attendee.invitedBy
    ? `${attendee.guestName} (Gast van ${attendee.invitedBy.name})`
    : attendee.guestName;
}

export function formatLineupSummary(
  attendees: Array<{
    member?: { name: string } | null;
    guestName?: string | null;
    invitedBy?: { name: string } | null;
  }>
): string[] {
  return attendees.map(formatAttendeeDisplayName);
}

function formatPaymentStatusText(payment: {
  fee: string | null;
  isPaid: boolean;
  payerName?: string | null;
}): string {
  if (payment.isPaid) {
    const paidLabel = payment.payerName ? `Betaald door ${payment.payerName}` : "Betaald";
    return payment.fee ? `${payment.fee} (${paidLabel})` : paidLabel;
  }
  return payment.fee ? `${payment.fee} (Nog niet betaald)` : "Nog niet betaald";
}

export function formatGoogleCalendarPayload(params: {
  quiz: {
    id: string;
    title: string;
    startsAt: Date;
    durationMinutes: number;
    venueName?: string | null;
    address?: string | null;
    timeZone?: string;
  };
  lineup: string[];
  payment: {
    fee: string | null;
    isPaid: boolean;
    payerName?: string | null;
  };
  appUrl?: string;
}): GoogleCalendarEventPayload {
  const { quiz, lineup, payment, appUrl } = params;
  const timeZone = quiz.timeZone || "Europe/Brussels";
  const start = new Date(quiz.startsAt);
  const end = new Date(start.getTime() + quiz.durationMinutes * 60000);

  const lineupText = lineup.length > 0 ? lineup.join(", ") : "Geen spelers";
  const paymentText = formatPaymentStatusText(payment);
  const { venueName, address } = normalizeLocationParts(quiz);
  const calendarLocation = getCalendarLocation(quiz);

  const baseUrl = appUrl || process.env.APP_URL;
  const lines: string[] = [];
  if (venueName && address) {
    lines.push(`Zaal: ${venueName}`);
  }
  lines.push(`Ploeg: ${lineupText}`, `Inschrijvingsgeld: ${paymentText}`);

  if (baseUrl) {
    lines.push("");
    lines.push("Bekijk of wijzig je RSVP in de app:");
    lines.push(`${baseUrl.replace(/\/$/, "")}/quizzes/${quiz.id}`);
  }

  return {
    summary: quiz.title,
    location: calendarLocation,
    start: {
      dateTime: start.toISOString(),
      timeZone,
    },
    end: {
      dateTime: end.toISOString(),
      timeZone,
    },
    description: lines.join("\n"),
  };
}
