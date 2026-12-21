import { stripMarkdownJsonFence } from "@/lib/jsonExtract";

export type AddressLookupResult =
  | {
      ok: true;
      found: true;
      venueName: string | null;
      address: string | null;
      note: string | null;
    }
  | {
      ok: true;
      found: false;
      venueName: null;
      address: null;
      note: null;
    }
  | {
      ok: false;
      error: string;
    };

interface GeminiSearchPayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

const GEMINI_LOOKUP_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";
const LOOKUP_TIMEOUT_MS = 8000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedOrNull(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanBelgianAddress(value: string): string {
  return value.replace(/,\s*(Belgi[ëe]|Belgium)\s*$/i, "").trim();
}

function parseAddressLookupResponse(
  rawText: string,
  rawInput: { venueName?: string | null; address?: string | null }
): AddressLookupResult {
  try {
    const cleanText = stripMarkdownJsonFence(rawText);
    const parsed: unknown = JSON.parse(cleanText);
    if (!isRecord(parsed)) {
      return { ok: false, error: "Ongeldig antwoord van adresopzoeking." };
    }

    if (parsed.found !== true) {
      return {
        ok: true,
        found: false,
        venueName: null,
        address: null,
        note: null,
      };
    }

    const rawAddress = asTrimmedOrNull(parsed.address);
    const address = rawAddress ? cleanBelgianAddress(rawAddress) || null : null;
    let venueName = asTrimmedOrNull(parsed.venueName);
    const inputVenueName = asTrimmedOrNull(rawInput.venueName);
    if (!venueName && inputVenueName && address) {
      venueName = inputVenueName;
    }

    if (!venueName && !address) {
      return {
        ok: true,
        found: false,
        venueName: null,
        address: null,
        note: null,
      };
    }

    return {
      ok: true,
      found: true,
      venueName,
      address,
      note: asTrimmedOrNull(parsed.note),
    };
  } catch {
    return {
      ok: false,
      error: "Kon het antwoord van de adresopzoeking niet verwerken.",
    };
  }
}

function buildLookupPrompt(venueName: string | null, address: string | null): string {
  const inputLines: string[] = [];
  if (venueName) {
    inputLines.push(`Zaal / locatienaam: ${venueName}`);
  }
  if (address) {
    inputLines.push(`Adres / stad: ${address}`);
  }

  return [
    "Zoek via Google Zoeken het exacte Belgische/Vlaamse fysieke adres en de eventuele publieke zaal-, café-, school- of gebouwnaam voor deze kwislocatie.",
    ...inputLines,
    "",
    "Regels:",
    '- Antwoord uitsluitend met strikte JSON: {"found": boolean, "venueName": string | null, "address": string | null, "note": string | null}.',
    '- "found": true enkel als je een echt Belgisch/Vlaams adres of publieke locatie hebt geverifieerd via zoekresultaten; anders false.',
    '- "address": straat + huisnummer (indien van toepassing) + Belgische postcode + gemeente (bv. "Opwijksestraat 22, 9280 Lebbeke"), zonder ", België" en zonder zaalprefix.',
    "- Behoud een geldig secundair campus- of bijgebouwhuisnummer (zoals Opwijksestraat 22 bij GBS De Puzzel) als zoekresultaten bevestigen dat het bij de zaal hoort; vervang het niet door het hoofdsecretariaat.",
    '- "venueName": naam van de publieke zaal/school/café indien van toepassing (bv. "Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)", "De Sjalet va Lebbeek", "De Wattenfabriek"), of null als het enkel om een particulier woonadres gaat.',
    '- "note": korte optionele Nederlandse toelichting (max. 1 zin), of null.',
  ].join("\n");
}

export async function lookupAddressWithGemini(
  input: { venueName?: string | null; address?: string | null },
  geminiKey?: string
): Promise<AddressLookupResult> {
  const apiKey = (
    geminiKey ??
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ??
    ""
  ).trim();

  if (!apiKey) {
    return {
      ok: false,
      error: "Geen Gemini API-sleutel geconfigureerd voor adresopzoeking.",
    };
  }

  const venueName = asTrimmedOrNull(input.venueName);
  const address = asTrimmedOrNull(input.address);
  if (!venueName && !address) {
    return {
      ok: false,
      error: "Vul minstens een zaalnaam of adres in.",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  try {
    const response = await fetch(GEMINI_LOOKUP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: buildLookupPrompt(venueName, address) }],
          },
        ],
        tools: [{ google_search: {} }],
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Adresopzoeking mislukt (HTTP ${response.status}).`,
      };
    }

    const payload = (await response.json()) as GeminiSearchPayload;
    const rawText = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("");

    if (!rawText.trim()) {
      return {
        ok: false,
        error: "Leeg antwoord ontvangen bij adresopzoeking.",
      };
    }

    return parseAddressLookupResponse(rawText, { venueName, address });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        error: "De adresopzoeking heeft een time-out opgelopen.",
      };
    }
    return {
      ok: false,
      error: "Adresopzoeking kon geen verbinding maken met Google Zoeken.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
