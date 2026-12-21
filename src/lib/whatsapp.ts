import { formatEuropeanDateTime } from "@/lib/formatters";
import { formatQuizLocationDisplay } from "@/lib/quizLocation";

export function generateWhatsAppShareUrl(
  quiz: {
    id?: string;
    title: string;
    startsAt: Date;
    venueName?: string | null;
    address?: string | null;
  },
  team: { name: string },
  appUrl: string
): string {
  const dateTimeStr = formatEuropeanDateTime(quiz.startsAt);
  const quizUrl = quiz.id ? `${appUrl}/quizzes/${quiz.id}` : `${appUrl}/quizzes`;
  const locationText = formatQuizLocationDisplay(quiz);
  const locationSuffix = locationText ? ` te ${locationText}` : "";

  const message = `🏆 Kwis: *${quiz.title}* op *${dateTimeStr}*${locationSuffix}!\nPloeg: ${team.name}\nBekijk & stem af via: ${quizUrl}`;

  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
