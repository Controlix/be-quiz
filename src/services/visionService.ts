import { stripMarkdownJsonFence } from "@/lib/jsonExtract";

export interface VisionExtractionResult {
  isValid: boolean;
  missingFields: string[];
  data: {
    title?: string;
    date?: string;
    time?: string;
    venueName?: string;
    address?: string;
    maxTeamSize?: number;
    organizerEmail?: string;
    registrationUrl?: string;
    registrationNote?: string;
    entryFee?: string;
  };
  error?: string;
}

interface GeminiResponsePayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

interface OpenAiResponsePayload {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function parseOptionalTrimmedString(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

function asPositiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function resolveExtractedLocation(parsedRaw: Record<string, unknown>): {
  venueName?: string;
  address?: string;
} {
  const venueName = parseOptionalTrimmedString(parsedRaw.venueName);
  const address = parseOptionalTrimmedString(parsedRaw.address);
  if (venueName || address) {
    return { venueName, address };
  }

  const legacyLocation = parseOptionalTrimmedString(parsedRaw.location);
  if (!legacyLocation) {
    return {};
  }

  return /\d/.test(legacyLocation) ? { address: legacyLocation } : { venueName: legacyLocation };
}

export function parseVisionExtractionResponse(rawInput: string): VisionExtractionResult {
  if (rawInput === "TIMEOUT") {
    return {
      isValid: false,
      missingFields: ["title", "date", "time", "location", "maxTeamSize"],
      data: {},
      error: "De flyer scan heeft een time-out opgelopen. Voer de gegevens manueel in.",
    };
  }

  try {
    const cleanInput = stripMarkdownJsonFence(rawInput);
    const parsedRaw: unknown = JSON.parse(cleanInput);
    if (!isRecord(parsedRaw)) {
      throw new Error("Expected JSON object");
    }

    const title = asNonEmptyString(parsedRaw.title);
    const date = asNonEmptyString(parsedRaw.date);
    const time = asNonEmptyString(parsedRaw.time);
    const { venueName, address } = resolveExtractedLocation(parsedRaw);
    const maxTeamSize = asPositiveNumber(parsedRaw.maxTeamSize);

    const missing: string[] = [];
    if (!title) missing.push("title");
    if (!date) missing.push("date");
    if (!time) missing.push("time");
    if (!venueName && !address) missing.push("location");
    if (!maxTeamSize) missing.push("maxTeamSize");

    return {
      isValid: missing.length === 0,
      missingFields: missing,
      data: {
        title,
        date,
        time,
        venueName,
        address,
        maxTeamSize,
        organizerEmail: asNonEmptyString(parsedRaw.organizerEmail),
        registrationUrl: parseOptionalTrimmedString(parsedRaw.registrationUrl),
        registrationNote: parseOptionalTrimmedString(parsedRaw.registrationNote),
        entryFee: asNonEmptyString(parsedRaw.entryFee),
      },
    };
  } catch {
    // Malformed or non-JSON model output: return structured validation fallback
    return {
      isValid: false,
      missingFields: ["title", "date", "time", "location", "maxTeamSize"],
      data: {},
      error: "Kon de flyer tekst niet automatisch ontcijferen. Voer de velden manueel in.",
    };
  }
}

function detectImageMimeType(buffer: Buffer, fallback: string): string {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return fallback || "image/jpeg";
}

async function extractWithGemini(
  geminiKey: string,
  imageBuffer: Buffer,
  effectiveMimeType: string
): Promise<VisionExtractionResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const candidateModels = ["gemini-3.5-flash-lite", "gemini-2.5-flash"];
    let data: GeminiResponsePayload | null = null;

    for (const model of candidateModels) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: "Extract pub quiz details from this flyer poster. If the year is omitted or past, assume 2026. Output strict JSON with keys: title (string), date (YYYY-MM-DD), time (HH:mm), venueName (string or null — hall, room, school, café, or building name if printed on the flyer, e.g. 'Turnzaal' or 'De Wattenfabriek', otherwise null), address (string or null — clean street, house number, postal code, and city without room/hall prefixes, e.g. 'Opwijksestraat 22, 9280 Lebbeke', otherwise null), maxTeamSize (integer e.g. 4 or 5 or 6), organizerEmail (string or null), registrationUrl (website, Google Form, or Facebook signup link, or null), registrationNote (non-URL signup instructions such as phone, WhatsApp, Facebook DM, or in-person registration without duplicating email or URL, or null), entryFee (string e.g. '€20 / ploeg' or null).",
                  },
                  {
                    inline_data: {
                      mime_type: effectiveMimeType,
                      data: imageBuffer.toString("base64"),
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              response_mime_type: "application/json",
            },
          }),
        }
      );

      if (response.ok) {
        data = (await response.json()) as GeminiResponsePayload;
        break;
      }
      if (response.status !== 404) {
        return parseVisionExtractionResponse("TIMEOUT");
      }
    }

    if (!data) {
      return parseVisionExtractionResponse("TIMEOUT");
    }

    const content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return parseVisionExtractionResponse(content);
  } catch {
    // Request aborted or network failure: treat as vision timeout fallback
    return parseVisionExtractionResponse("TIMEOUT");
  } finally {
    clearTimeout(timeoutId);
  }
}

async function extractWithOpenAi(
  openAiKey: string,
  imageBuffer: Buffer,
  mimeType: string
): Promise<VisionExtractionResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content:
              "Extract pub quiz details from this flyer poster. Output strict JSON with keys: title (string), date (YYYY-MM-DD), time (HH:mm), venueName (string or null — hall, room, school, café, or building name if printed on the flyer, e.g. 'Turnzaal' or 'De Wattenfabriek', otherwise null), address (string or null — clean street, house number, postal code, and city without room/hall prefixes, e.g. 'Opwijksestraat 22, 9280 Lebbeke', otherwise null), maxTeamSize (integer), organizerEmail (string or null), registrationUrl (website, Google Form, or Facebook signup link, or null), registrationNote (non-URL signup instructions such as phone, WhatsApp, Facebook DM, or in-person registration without duplicating email or URL, or null), entryFee (string or null).",
          },
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: {
                  url: `data:${mimeType};base64,${imageBuffer.toString("base64")}`,
                },
              },
            ],
          },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (!response.ok) {
      return parseVisionExtractionResponse("TIMEOUT");
    }

    const data = (await response.json()) as OpenAiResponsePayload;
    const content = data.choices?.[0]?.message?.content || "";
    return parseVisionExtractionResponse(content);
  } catch {
    // Request aborted or network failure: treat as vision timeout fallback
    return parseVisionExtractionResponse("TIMEOUT");
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function extractQuizDetailsFromImage(
  imageBuffer: Buffer,
  mimeType: string
): Promise<VisionExtractionResult> {
  const effectiveMimeType = detectImageMimeType(imageBuffer, mimeType);
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const openAiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY;

  if (geminiKey) {
    return extractWithGemini(geminiKey, imageBuffer, effectiveMimeType);
  }

  if (openAiKey) {
    return extractWithOpenAi(openAiKey, imageBuffer, mimeType);
  }

  return {
    isValid: false,
    missingFields: ["title", "date", "time", "location", "maxTeamSize"],
    data: {},
    error: "Geen AI Vision API sleutel geconfigureerd in .env. Voer de gegevens manueel in.",
  };
}
