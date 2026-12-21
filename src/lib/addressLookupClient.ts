import type { AddressLookupStatus } from "@/components/QuizMetadataFields";
import { getErrorMessage } from "@/lib/errors";

interface LookupApiResponse {
  found?: boolean;
  venueName?: string | null;
  address?: string | null;
  note?: string | null;
  error?: string;
}

export type ClientAddressLookupOutcome =
  | {
      found: true;
      venueName: string | null;
      address: string | null;
      status: AddressLookupStatus;
    }
  | {
      found: false;
      status: AddressLookupStatus;
    };

export async function requestAddressLookup(input: {
  venueName: string;
  address: string;
}): Promise<ClientAddressLookupOutcome> {
  const trimmedVenueName = input.venueName.trim();
  const trimmedAddress = input.address.trim();

  try {
    const response = await fetch("/api/locations/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        venueName: trimmedVenueName || null,
        address: trimmedAddress || null,
      }),
    });

    let payload: LookupApiResponse = {};
    try {
      payload = (await response.json()) as LookupApiResponse;
    } catch {
      payload = {};
    }

    if (!response.ok) {
      return {
        found: false,
        status: {
          tone: "error",
          message: payload.error || "Adresopzoeking mislukt.",
        },
      };
    }

    if (payload.found) {
      return {
        found: true,
        venueName: payload.venueName ?? null,
        address: payload.address ?? null,
        status: {
          tone: "success",
          message: payload.note || "Adres aangevuld via Google Zoeken",
        },
      };
    }

    return {
      found: false,
      status: {
        tone: "info",
        message: "Geen overeenkomst gevonden — vul handmatig aan",
      },
    };
  } catch (err: unknown) {
    return {
      found: false,
      status: {
        tone: "error",
        message: getErrorMessage(err, "Kon geen verbinding maken voor adresopzoeking."),
      },
    };
  }
}
