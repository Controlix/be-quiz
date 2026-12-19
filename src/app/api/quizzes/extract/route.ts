import { NextRequest, NextResponse } from "next/server";
import { saveUploadedFlyer, extractQuizDetailsFromImage } from "@/features/vision";
import { getCapabilities } from "@/features/capabilities/capabilities";
import { getSessionMember, isGuestRole, READ_ONLY_GUEST_ERROR } from "@/lib/auth";
import { parseAndValidateFlyerUpload } from "@/lib/flyerUploadRequest";

export async function POST(req: NextRequest) {
  try {
    const sessionMember = await getSessionMember();
    if (!sessionMember) {
      return NextResponse.json({ error: "Niet aangemeld" }, { status: 401 });
    }
    if (isGuestRole(sessionMember.role)) {
      return NextResponse.json({ error: READ_ONLY_GUEST_ERROR }, { status: 403 });
    }

    if (!getCapabilities().vision) {
      return NextResponse.json(
        { error: "AI vision extraction is disabled in this deployment." },
        { status: 501 }
      );
    }

    const parsed = await parseAndValidateFlyerUpload(req, sessionMember.id);
    if (!parsed.ok) {
      return parsed.response;
    }

    const flyerImageUrl = await saveUploadedFlyer(parsed.buffer, parsed.mimeType);
    const extraction = await extractQuizDetailsFromImage(parsed.buffer, parsed.mimeType);

    return NextResponse.json({
      flyerImageUrl,
      ...extraction,
    });
  } catch (err: unknown) {
    console.error("Flyer extraction error:", err);
    return NextResponse.json(
      { error: "Serverfout bij het verwerken van de afbeelding." },
      { status: 500 }
    );
  }
}
