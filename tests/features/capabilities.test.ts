import { describe, it, expect } from "vitest";
import { getCapabilities } from "@/features/capabilities/capabilities";

describe("Capability Registry", () => {
  it("defaults all capabilities to false when no flags are set (pure Core-only default)", () => {
    const caps = getCapabilities({});
    expect(caps.vision).toBe(false);
    expect(caps.icalExport).toBe(false);
    expect(caps.whatsappShare).toBe(false);
    expect(caps.emailRegistration).toBe(false);
    expect(caps.sharedGoogleCalendar).toBe(false);
    expect(caps.feedback).toBe(false);
    expect(caps.addressLookup).toBe(false);
  });

  it("defaults sharedGoogleCalendar to false when env is unset", () => {
    const caps = getCapabilities({});
    expect(caps.sharedGoogleCalendar).toBe(false);
  });

  it("does NOT enable sharedGoogleCalendar if ENABLE_SHARED_GOOGLE_CALENDAR is 'true' but credentials are missing", () => {
    const caps = getCapabilities({ ENABLE_SHARED_GOOGLE_CALENDAR: "true" });
    expect(caps.sharedGoogleCalendar).toBe(false);
  });

  it("enables sharedGoogleCalendar when ENABLE_SHARED_GOOGLE_CALENDAR is true and credentials exist", () => {
    const caps = getCapabilities({
      ENABLE_SHARED_GOOGLE_CALENDAR: "true",
      GOOGLE_CALENDAR_ID: "cal-1",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "bot@test.iam.gserviceaccount.com",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "key",
    });
    expect(caps.sharedGoogleCalendar).toBe(true);
  });

  it("does NOT auto-detect vision from API keys alone", () => {
    const caps = getCapabilities({ GEMINI_API_KEY: "test-key" });
    expect(caps.vision).toBe(false);
  });

  it("does NOT enable vision if ENABLE_AI_VISION is 'true' but no AI keys are present", () => {
    const caps = getCapabilities({ ENABLE_AI_VISION: "true" });
    expect(caps.vision).toBe(false);
  });

  it("enables vision when ENABLE_AI_VISION is 'true' and GEMINI_API_KEY is set", () => {
    const caps = getCapabilities({
      ENABLE_AI_VISION: "true",
      GEMINI_API_KEY: "test-gemini-key",
    });
    expect(caps.vision).toBe(true);
  });

  it("enables vision when ENABLE_AI_VISION is 'true' and OPENAI_API_KEY is set", () => {
    const caps = getCapabilities({
      ENABLE_AI_VISION: "true",
      OPENAI_API_KEY: "test-openai-key",
    });
    expect(caps.vision).toBe(true);
  });

  it("enables icalExport only when ENABLE_ICAL_EXPORT is 'true'", () => {
    const caps = getCapabilities({ ENABLE_ICAL_EXPORT: "true" });
    expect(caps.icalExport).toBe(true);
  });

  it("enables whatsappShare only when ENABLE_WHATSAPP_SHARE is 'true'", () => {
    const caps = getCapabilities({ ENABLE_WHATSAPP_SHARE: "true" });
    expect(caps.whatsappShare).toBe(true);
  });

  it("enables emailRegistration only when ENABLE_EMAIL_REGISTRATION is 'true'", () => {
    const caps = getCapabilities({ ENABLE_EMAIL_REGISTRATION: "true" });
    expect(caps.emailRegistration).toBe(true);
  });

  it("does NOT enable feedback when ENABLE_FEEDBACK is 'true' without PocketBase URL and token", () => {
    expect(getCapabilities({ ENABLE_FEEDBACK: "true" }).feedback).toBe(false);
    expect(
      getCapabilities({
        ENABLE_FEEDBACK: "true",
        POCKETBASE_FEEDBACK_URL: "https://feedback.example.com",
      }).feedback
    ).toBe(false);
    expect(
      getCapabilities({
        ENABLE_FEEDBACK: "true",
        POCKETBASE_FEEDBACK_TOKEN: "pb-intake-token",
      }).feedback
    ).toBe(false);
  });

  it("does NOT enable feedback when PocketBase URL or token is whitespace-only", () => {
    expect(
      getCapabilities({
        ENABLE_FEEDBACK: "true",
        POCKETBASE_FEEDBACK_URL: "   ",
        POCKETBASE_FEEDBACK_TOKEN: "pb-intake-token",
      }).feedback
    ).toBe(false);

    expect(
      getCapabilities({
        ENABLE_FEEDBACK: "true",
        POCKETBASE_FEEDBACK_URL: "https://feedback.example.com",
        POCKETBASE_FEEDBACK_TOKEN: "   ",
      }).feedback
    ).toBe(false);
  });

  it("does NOT auto-detect feedback from PocketBase credentials without ENABLE_FEEDBACK='true'", () => {
    const caps = getCapabilities({
      POCKETBASE_FEEDBACK_URL: "https://feedback.example.com",
      POCKETBASE_FEEDBACK_TOKEN: "pb-intake-token",
    });
    expect(caps.feedback).toBe(false);
  });

  it("enables feedback when ENABLE_FEEDBACK is 'true' and PocketBase URL and token are non-empty", () => {
    const caps = getCapabilities({
      ENABLE_FEEDBACK: "true",
      POCKETBASE_FEEDBACK_URL: "https://feedback.example.com",
      POCKETBASE_FEEDBACK_TOKEN: "pb-intake-token",
    });
    expect(caps.feedback).toBe(true);
  });

  it("does NOT auto-enable addressLookup from GEMINI_API_KEY alone or with OPENAI_API_KEY only", () => {
    expect(getCapabilities({ GEMINI_API_KEY: "test-gemini-key" }).addressLookup).toBe(false);
    expect(
      getCapabilities({
        ENABLE_ADDRESS_LOOKUP: "true",
        OPENAI_API_KEY: "test-openai-key",
      }).addressLookup
    ).toBe(false);
    expect(
      getCapabilities({
        ENABLE_ADDRESS_LOOKUP: "true",
        GEMINI_API_KEY: "   ",
      }).addressLookup
    ).toBe(false);
  });

  it("enables addressLookup only when ENABLE_ADDRESS_LOOKUP is 'true' and a Gemini key is set", () => {
    expect(
      getCapabilities({
        ENABLE_ADDRESS_LOOKUP: "true",
        GEMINI_API_KEY: "test-gemini-key",
      }).addressLookup
    ).toBe(true);

    expect(
      getCapabilities({
        ENABLE_ADDRESS_LOOKUP: "true",
        GOOGLE_GENERATIVE_AI_API_KEY: "test-google-key",
      }).addressLookup
    ).toBe(true);
  });
});
