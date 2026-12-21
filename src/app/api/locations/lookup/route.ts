import { NextRequest, NextResponse } from "next/server";
import { getSessionMember, isGuestRole, READ_ONLY_GUEST_ERROR } from "@/lib/auth";
import { getCapabilities } from "@/features/capabilities/capabilities";
import { consumeRateLimit } from "@/lib/rateLimit";
import { lookupAddressWithGemini } from "@/features/addressLookup/addressLookupService";

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type ParsedLookupRequest =
  | { ok: true; venueName: string | null; address: string | null }
  | { ok: false; response: NextResponse };

async function parseLookupRequest(req: NextRequest): Promise<ParsedLookupRequest> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Ongeldige JSON-aanvraag." }, { status: 400 }),
    };
  }

  if (!isPlainRecord(rawBody)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Ongeldige JSON-aanvraag." }, { status: 400 }),
    };
  }

  const venueName = typeof rawBody.venueName === "string" ? rawBody.venueName.trim() : "";
  const address = typeof rawBody.address === "string" ? rawBody.address.trim() : "";
  const legacyQuery = typeof rawBody.query === "string" ? rawBody.query.trim() : "";

  if (venueName.length > 120) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Zaalnaam mag maximaal 120 tekens bevatten." },
        { status: 400 }
      ),
    };
  }

  if (address.length > 200 || legacyQuery.length > 200) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Adres mag maximaal 200 tekens bevatten." },
        { status: 400 }
      ),
    };
  }

  const effectiveVenueName = venueName || null;
  const effectiveAddress = address || (!venueName && legacyQuery ? legacyQuery : null);

  if (!effectiveVenueName && !effectiveAddress) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Vul minstens een zaalnaam of adres in." },
        { status: 400 }
      ),
    };
  }

  return { ok: true, venueName: effectiveVenueName, address: effectiveAddress };
}

export async function POST(req: NextRequest) {
  const sessionMember = await getSessionMember();
  if (!sessionMember) {
    return NextResponse.json({ error: "Niet ingelogd." }, { status: 401 });
  }

  if (isGuestRole(sessionMember.role)) {
    return NextResponse.json({ error: READ_ONLY_GUEST_ERROR }, { status: 403 });
  }

  if (!getCapabilities().addressLookup) {
    return NextResponse.json(
      { error: "Adresopzoeking via Google Zoeken is uitgeschakeld in deze omgeving." },
      { status: 501 }
    );
  }

  const parsed = await parseLookupRequest(req);
  if (!parsed.ok) {
    return parsed.response;
  }

  const rateLimit = await consumeRateLimit("address_lookup_member", sessionMember.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Te veel adresopzoekingen. Probeer het later opnieuw." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  const result = await lookupAddressWithGemini({
    venueName: parsed.venueName,
    address: parsed.address,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }

  return NextResponse.json({
    found: result.found,
    venueName: result.venueName,
    address: result.address,
    note: result.note,
  });
}
