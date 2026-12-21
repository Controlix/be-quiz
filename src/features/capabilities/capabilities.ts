import { AppCapabilities } from "./types";

export function getCapabilities(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env
): AppCapabilities {
  const hasGeminiKey = Boolean(
    env.GEMINI_API_KEY?.trim() || env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
  );

  const hasAiKey = Boolean(hasGeminiKey || env.OPENAI_API_KEY?.trim() || env.AI_API_KEY?.trim());

  const hasGoogleCalendarCreds = Boolean(
    env.GOOGLE_CALENDAR_ID &&
    env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
    env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
  );

  return {
    vision: env.ENABLE_AI_VISION === "true" && hasAiKey,
    icalExport: env.ENABLE_ICAL_EXPORT === "true",
    whatsappShare: env.ENABLE_WHATSAPP_SHARE === "true",
    emailRegistration: env.ENABLE_EMAIL_REGISTRATION === "true",
    sharedGoogleCalendar: env.ENABLE_SHARED_GOOGLE_CALENDAR === "true" && hasGoogleCalendarCreds,
    feedback:
      env.ENABLE_FEEDBACK === "true" &&
      Boolean(env.POCKETBASE_FEEDBACK_URL?.trim() && env.POCKETBASE_FEEDBACK_TOKEN?.trim()),
    addressLookup: env.ENABLE_ADDRESS_LOOKUP === "true" && hasGeminiKey,
  };
}
