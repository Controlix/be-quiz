import { NextRequest, NextResponse } from "next/server";
import { saveUploadedFlyer, extractQuizDetailsFromImage } from "@/features/vision";
import { getCapabilities } from "@/features/capabilities/capabilities";
import { getSessionMember } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rateLimit";
import { detectImageMimeType } from "@/lib/imageValidation";

function formatFlyerCooldownError(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = minutes === 1 ? "minuut" : "minuten";
  return `Te veel flyers geüpload. Probeer het over ${minutes} ${unit} opnieuw.`;
}

export async function POST(req: NextRequest) {
  try {
    const sessionMember = await getSessionMember();
    if (!sessionMember) {
      return NextResponse.json({ error: "Niet aangemeld" }, { status: 401 });
    }

    if (!getCapabilities().vision) {
      return NextResponse.json(
        { error: "AI vision extraction is disabled in this deployment." },
        { status: 501 }
      );
    }

    const limit = await consumeRateLimit("flyer_member", sessionMember.id);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: formatFlyerCooldownError(limit.retryAfterSeconds) },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const formData = await req.formData();
    const rawFile = formData.get("file");

    if (!rawFile || !(rawFile instanceof File)) {
      return NextResponse.json(
        { error: !rawFile ? "Geen bestand ontvangen" : "Ongeldig bestand ontvangen." },
        { status: 400 }
      );
    }

    const file = rawFile;

    if (file.size > 4 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Afbeelding is te groot (maximum 4MB toegestaan)." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = detectImageMimeType(buffer);
    if (!mimeType) {
      return NextResponse.json(
        { error: "Ongeldig bestandsformaat. Enkel JPG, PNG of WEBP toegestaan." },
        { status: 400 }
      );
    }

    const flyerImageUrl = await saveUploadedFlyer(buffer, mimeType);
    const extraction = await extractQuizDetailsFromImage(buffer, mimeType);

    return NextResponse.json({
      flyerImageUrl,
      ...extraction,
    });
  } catch (err: any) {
    console.error("Flyer extraction error:", err);
    return NextResponse.json(
      { error: "Serverfout bij het verwerken van de afbeelding." },
      { status: 500 }
    );
  }
}
