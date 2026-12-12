import { NextRequest, NextResponse } from "next/server";
import { getSessionMember } from "@/lib/auth";
import { parseAndValidateFlyerUpload } from "@/lib/flyerUploadRequest";
import { saveUploadedFlyer } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const sessionMember = await getSessionMember();
    if (!sessionMember) {
      return NextResponse.json({ error: "Niet aangemeld" }, { status: 401 });
    }

    const parsed = await parseAndValidateFlyerUpload(req, sessionMember.id);
    if (!parsed.ok) {
      return parsed.response;
    }

    const flyerImageUrl = await saveUploadedFlyer(parsed.buffer, parsed.mimeType);

    return NextResponse.json({
      flyerImageUrl,
    });
  } catch (err: unknown) {
    console.error("Flyer upload error:", err);
    return NextResponse.json(
      { error: "Serverfout bij het opslaan van de afbeelding." },
      { status: 500 }
    );
  }
}
