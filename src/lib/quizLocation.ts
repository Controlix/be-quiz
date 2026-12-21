export interface QuizLocationParts {
  venueName?: string | null;
  address?: string | null;
}

export type DevicePlatform = "android" | "ios" | "desktop";

export interface NavigationTarget {
  href: string;
  target: "geo" | "google";
  opensNewTab: boolean;
}

function trimToNull(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeLocationParts(input: QuizLocationParts): {
  venueName: string | null;
  address: string | null;
} {
  return {
    venueName: trimToNull(input.venueName),
    address: trimToNull(input.address),
  };
}

export function hasValidQuizLocation(input: QuizLocationParts): boolean {
  const { venueName, address } = normalizeLocationParts(input);
  return venueName !== null || address !== null;
}

export function formatQuizLocationDisplay(input: QuizLocationParts): string {
  const { venueName, address } = normalizeLocationParts(input);
  if (venueName && address) {
    return `${venueName} · ${address}`;
  }
  return address ?? venueName ?? "";
}

export function getCalendarLocation(input: QuizLocationParts): string {
  const { venueName, address } = normalizeLocationParts(input);
  return address ?? venueName ?? "";
}

export function detectDevicePlatform(userAgent: string, maxTouchPoints = 0): DevicePlatform {
  if (/\bAndroid\b/i.test(userAgent)) {
    return "android";
  }
  if (
    /\b(iPhone|iPad|iPod)\b/i.test(userAgent) ||
    (/\bMacintosh\b/i.test(userAgent) && maxTouchPoints > 1)
  ) {
    return "ios";
  }
  return "desktop";
}

export function buildMapNavigationUrl(address: string, target: "geo" | "google"): string {
  const encoded = encodeURIComponent(address);
  return target === "geo"
    ? `geo:0,0?q=${encoded}`
    : `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

export function resolveNavigationTarget(params: {
  address?: string | null;
  platform: DevicePlatform;
}): NavigationTarget | null {
  const cleanAddress = trimToNull(params.address);
  if (!cleanAddress) {
    return null;
  }

  if (params.platform === "android") {
    return {
      href: buildMapNavigationUrl(cleanAddress, "geo"),
      target: "geo",
      opensNewTab: false,
    };
  }

  return {
    href: buildMapNavigationUrl(cleanAddress, "google"),
    target: "google",
    opensNewTab: true,
  };
}
