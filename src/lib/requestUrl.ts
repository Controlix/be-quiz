import { headers } from "next/headers";
import type { NextRequest } from "next/server";

const PLAIN_SCHEME = "http";
const DEFAULT_LOCAL_APP_URL = `${PLAIN_SCHEME}://localhost:3000`;

function extractHostname(host: string): string {
  const trimmed = host.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const endBracket = trimmed.indexOf("]");
    return endBracket === -1 ? trimmed : trimmed.slice(0, endBracket + 1);
  }
  const colonIndex = trimmed.indexOf(":");
  return colonIndex === -1 ? trimmed : trimmed.slice(0, colonIndex);
}

function isLoopbackHost(host: string): boolean {
  const hostname = extractHostname(host);
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function resolveFallbackProtocol(host: string, requestProtocol?: string): string {
  if (requestProtocol?.replace(/:$/, "") === "https") {
    return "https";
  }
  if (isLoopbackHost(host) || process.env.APP_URL?.startsWith(`${PLAIN_SCHEME}://`)) {
    return PLAIN_SCHEME;
  }
  return process.env.NODE_ENV === "production" ? "https" : PLAIN_SCHEME;
}

export async function getAppOriginFromHeaders(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") || resolveFallbackProtocol(host);
      return `${proto}://${host}`;
    }
  } catch {}
  return process.env.APP_URL || DEFAULT_LOCAL_APP_URL;
}

export function getRequestOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const proto =
      req.headers.get("x-forwarded-proto") || resolveFallbackProtocol(host, req.nextUrl?.protocol);
    return `${proto}://${host}`;
  }
  return req.nextUrl?.origin || process.env.APP_URL || DEFAULT_LOCAL_APP_URL;
}
