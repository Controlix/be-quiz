import { NextRequest, NextResponse } from "next/server";
import { saveUploadedFlyer, extractQuizDetailsFromImage } from "@/features/vision";
import { getCapabilities } from "@/features/capabilities/capabilities";
import { lookupAddressWithGemini } from "@/features/addressLookup/addressLookupService";
import { getSessionMember, isGuestRole, READ_ONLY_GUEST_ERROR } from "@/lib/auth";
import { parseAndValidateFlyerUpload } from "@/lib/flyerUploadRequest";
import type { VisionExtractionResult } from "@/services/visionService";

async function enrichExtractionLocation(
  extraction: VisionExtractionResult,
  addressLookupEnabled: boolean
): Promise<string | null> {
  if (!addressLookupEnabled) {
    return null;
  }
  if (!extraction.data.venueName && !extraction.data.address) {
    return null;
  }

  const lookupResult = await lookupAddressWithGemini({
    venueName: extraction.data.venueName,
    address: extraction.data.address,
  });

  if (!lookupResult.ok || !lookupResult.found) {
    return null;
  }

  if (lookupResult.venueName) {
    extraction.data.venueName = lookupResult.venueName;
  }
  if (lookupResult.address) {
    extraction.data.address = lookupResult.address;
  }
  if (extraction.data.venueName || extraction.data.address) {
    extraction.missingFields = extraction.missingFields.filter((f) => f !== "location");
    extraction.isValid = extraction.missingFields.length === 0;
  }

  return lookupResult.note ?? null;
}

export async function POST(req: NextRequest) {
  try {
    const sessionMember = await getSessionMember();
    if (!sessionMember) {
      return NextResponse.json({ error: "Niet aangemeld" }, { status: 401 });
    }
    if (isGuestRole(sessionMember.role)) {
      return NextResponse.json({ error: READ_ONLY_GUEST_ERROR }, { status: 403 });
    }

    const capabilities = getCapabilities();
    if (!capabilities.vision) {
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
    const addressLookupNote = await enrichExtractionLocation(
      extraction,
      capabilities.addressLookup
    );

    return NextResponse.json({
      flyerImageUrl,
      ...extraction,
      addressLookupNote,
    });
  } catch (err: unknown) {
    console.error("Flyer extraction error:", err);
    return NextResponse.json(
      { error: "Serverfout bij het verwerken van de afbeelding." },
      { status: 500 }
    );
  }
}
