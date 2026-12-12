import { NextRequest, NextResponse } from "next/server";
import { consumeRateLimit } from "@/lib/rateLimit";
import { AllowedImageMimeType, detectImageMimeType } from "@/lib/imageValidation";

const MAX_FLYER_SIZE_BYTES = 4 * 1024 * 1024;

function formatFlyerCooldownError(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = minutes === 1 ? "minuut" : "minuten";
  return `Te veel flyers geüpload. Probeer het over ${minutes} ${unit} opnieuw.`;
}

export type FlyerUploadValidationResult =
  | { ok: true; buffer: Buffer; mimeType: AllowedImageMimeType }
  | { ok: false; response: NextResponse };

export async function parseAndValidateFlyerUpload(
  req: NextRequest,
  memberId: string
): Promise<FlyerUploadValidationResult> {
  const limit = await consumeRateLimit("flyer_member", memberId);
  if (!limit.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: formatFlyerCooldownError(limit.retryAfterSeconds) },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      ),
    };
  }

  const formData = await req.formData();
  const rawFile = formData.get("file");

  if (!rawFile || !(rawFile instanceof File)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: !rawFile ? "Geen bestand ontvangen" : "Ongeldig bestand ontvangen." },
        { status: 400 }
      ),
    };
  }

  if (rawFile.size > MAX_FLYER_SIZE_BYTES) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Afbeelding is te groot (maximum 4MB toegestaan)." },
        { status: 400 }
      ),
    };
  }

  const buffer = Buffer.from(await rawFile.arrayBuffer());
  const mimeType = detectImageMimeType(buffer);
  if (!mimeType) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Ongeldig bestandsformaat. Enkel JPG, PNG of WEBP toegestaan." },
        { status: 400 }
      ),
    };
  }

  return { ok: true, buffer, mimeType };
}
