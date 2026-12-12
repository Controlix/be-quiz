export interface NormalizeRegistrationUrlResult {
  url: string | null;
  error?: string;
}

const INVALID_URL_ERROR = "Ongeldige inschrijflink (gebruik een geldige URL zoals https://...)";
const UNSAFE_SCHEME_ERROR = "Inschrijflink moet beginnen met http:// of https://";
const CREDENTIALS_ERROR =
  "Ongeldige inschrijflink (gebruik geen gebruikersnaam of wachtwoord in de URL)";
const MAX_URL_LENGTH_ERROR = "Inschrijflink mag maximaal 500 tekens bevatten";

export function normalizeRegistrationUrl(raw?: string | null): NormalizeRegistrationUrlResult {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return { url: null };
  }

  if (/[\s\u0000-\u0008\u000e-\u001f\u007f]/.test(trimmed)) {
    return { url: null, error: INVALID_URL_ERROR };
  }

  let candidate: string;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    if (!/^https?:\/\//i.test(trimmed)) {
      return { url: null, error: UNSAFE_SCHEME_ERROR };
    }
    candidate = trimmed;
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)/.test(trimmed)) {
    return { url: null, error: UNSAFE_SCHEME_ERROR };
  } else {
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { url: null, error: UNSAFE_SCHEME_ERROR };
    }

    if (parsed.username || parsed.password) {
      return { url: null, error: CREDENTIALS_ERROR };
    }

    const labels = parsed.hostname.split(".");
    if (labels.length < 2 || labels.some((label) => label.length === 0)) {
      return { url: null, error: INVALID_URL_ERROR };
    }

    const normalized = parsed.toString();
    if (normalized.length > 500) {
      return { url: null, error: MAX_URL_LENGTH_ERROR };
    }

    return { url: normalized };
  } catch {
    return { url: null, error: INVALID_URL_ERROR };
  }
}

export function getSafeExternalUrl(raw?: string | null): string | null {
  return normalizeRegistrationUrl(raw).url;
}

export function getRegistrationChannelHint(url: string): string {
  try {
    const parsed = new URL(url);
    const cleanHost = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname.toLowerCase();

    if (
      cleanHost === "forms.gle" ||
      (cleanHost === "docs.google.com" && pathname.includes("/forms"))
    ) {
      return "Google Formulier";
    }

    if (
      cleanHost === "facebook.com" ||
      cleanHost.endsWith(".facebook.com") ||
      cleanHost === "fb.com" ||
      cleanHost === "fb.me"
    ) {
      return "Facebook";
    }

    return cleanHost || "Externe link";
  } catch {
    return "Externe link";
  }
}
