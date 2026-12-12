import { normalizeRegistrationUrl } from "@/lib/registrationChannels";

export interface QuizValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

function isValidEmailAddress(email: string): boolean {
  if (email.length === 0 || /\s/.test(email)) {
    return false;
  }

  const atIndex = email.indexOf("@");
  if (atIndex <= 0 || email.indexOf("@", atIndex + 1) !== -1) {
    return false;
  }

  const domain = email.slice(atIndex + 1);
  const dotIndex = domain.indexOf(".");
  return domain.length > 2 && dotIndex > 0 && !domain.endsWith(".");
}

export function validateQuizFields(data: {
  title?: string;
  location?: string;
  organizerEmail?: string | null;
  registrationUrl?: string | null;
  registrationNote?: string | null;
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
    if (!isValidEmailAddress(data.organizerEmail.trim())) {
      errors.organizerEmail = "Ongeldig e-mailadres voor organisatie";
    }
  }

  const urlResult = normalizeRegistrationUrl(data.registrationUrl);
  if (urlResult.error) {
    errors.registrationUrl = urlResult.error;
  }

  if (data.registrationNote && data.registrationNote.trim().length > 300) {
    errors.registrationNote = "Inschrijfinstructies mogen maximaal 300 tekens bevatten";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}
