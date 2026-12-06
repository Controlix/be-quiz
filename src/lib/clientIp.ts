import { headers } from "next/headers";

export const UNIDENTIFIED_IP = "unidentified-ip";

function normalizeIp(raw: string): string {
  return raw.trim().replace(/^::ffff:/i, "");
}

function firstForwardedIp(headerValue: string | null): string | null {
  if (!headerValue) {
    return null;
  }

  for (const part of headerValue.split(",")) {
    const normalized = normalizeIp(part);
    if (normalized.length > 0) {
      return normalized;
    }
  }

  return null;
}

export async function getClientIp(reqHeaders?: Headers): Promise<string> {
  let resolvedHeaders = reqHeaders;
  if (!resolvedHeaders) {
    try {
      resolvedHeaders = await headers();
    } catch {
      return UNIDENTIFIED_IP;
    }
  }

  const forwarded = firstForwardedIp(resolvedHeaders.get("x-forwarded-for"));
  if (forwarded) {
    return forwarded;
  }

  const realIp = resolvedHeaders.get("x-real-ip");
  if (realIp) {
    const normalized = normalizeIp(realIp);
    if (normalized.length > 0) {
      return normalized;
    }
  }

  const cfConnectingIp = resolvedHeaders.get("cf-connecting-ip");
  if (cfConnectingIp) {
    const normalized = normalizeIp(cfConnectingIp);
    if (normalized.length > 0) {
      return normalized;
    }
  }

  return UNIDENTIFIED_IP;
}
