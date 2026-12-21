"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FlyerUploader } from "@/components/FlyerUploader";
import { AddressLookupStatus, QuizMetadataFields } from "@/components/QuizMetadataFields";
import { Stepper } from "@/components/ui/Stepper";
import { createQuizAction } from "@/actions/quizActions";
import { requestAddressLookup } from "@/lib/addressLookupClient";
import { hasValidQuizLocation } from "@/lib/quizLocation";
import { validateQuizFields } from "@/lib/quizValidation";
import { normalizeRegistrationUrl } from "@/lib/registrationChannels";
import { formatStructuredEntryFee, parseStructuredEntryFee } from "@/services/quizService";
import { VisionExtractionResult } from "@/services/visionService";
import { useCapabilities } from "@/features/capabilities";
import {
  formatEuropeanDateString,
  formatEuropeanTimeString,
  parseEuropeanDateTime,
} from "@/lib/formatters";
import { AlertCircle } from "lucide-react";
import { getErrorMessage } from "@/lib/errors";

export function QuizEntryForm() {
  const router = useRouter();
  const { vision } = useCapabilities();
  const [tab, setTab] = useState<"SCAN" | "MANUAL">("SCAN");
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [address, setAddress] = useState("");
  const [venueName, setVenueName] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<AddressLookupStatus | null>(null);
  const [maxTeamSize, setMaxTeamSize] = useState("4");
  const [organizerEmail, setOrganizerEmail] = useState("");
  const [registrationUrl, setRegistrationUrl] = useState("");
  const [registrationNote, setRegistrationNote] = useState("");
  const [entryFeeAmount, setEntryFeeAmount] = useState("");
  const [entryFeeUnit, setEntryFeeUnit] = useState<"TEAM" | "PERSON">("TEAM");
  const [flyerImageUrl, setFlyerImageUrl] = useState<string | undefined>();
  const [missingFields, setMissingFields] = useState<string[]>([]);

  const handleExtraction = (
    result: VisionExtractionResult & { flyerImageUrl?: string; addressLookupNote?: string | null }
  ) => {
    if (result.flyerImageUrl) setFlyerImageUrl(result.flyerImageUrl);

    if (result.error) {
      setErrorBanner(result.error);
    } else {
      setErrorBanner(null);
    }

    if (result.data.title) setTitle(result.data.title);
    if (result.data.date) setDate(formatEuropeanDateString(result.data.date));
    if (result.data.time) setTime(formatEuropeanTimeString(result.data.time));
    if (result.data.venueName) setVenueName(result.data.venueName);
    if (result.data.address) setAddress(result.data.address);
    if (result.data.maxTeamSize) setMaxTeamSize(String(result.data.maxTeamSize));
    if (result.data.organizerEmail) setOrganizerEmail(result.data.organizerEmail);
    if (result.data.registrationUrl) setRegistrationUrl(result.data.registrationUrl);
    if (result.data.registrationNote) setRegistrationNote(result.data.registrationNote);
    if (result.data.entryFee) {
      const parsedFee = parseStructuredEntryFee(result.data.entryFee);
      setEntryFeeAmount(parsedFee.amount);
      setEntryFeeUnit(parsedFee.unit);
    }

    if (result.addressLookupNote) {
      setLookupStatus({ tone: "success", message: result.addressLookupNote });
    } else {
      setLookupStatus(null);
    }

    setMissingFields(result.missingFields || []);
  };

  const handleLookupAddress = async () => {
    if (loading || isLookingUp) return;
    if (!address.trim() && !venueName.trim()) return;

    setIsLookingUp(true);
    setLookupStatus(null);
    try {
      const outcome = await requestAddressLookup({ venueName, address });
      if (outcome.found) {
        if (outcome.address) setAddress(outcome.address);
        if (outcome.venueName) setVenueName(outcome.venueName);
        setMissingFields((prev) => prev.filter((f) => f !== "location"));
      }
      setLookupStatus(outcome.status);
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading || isLookingUp) return;
    setErrorBanner(null);

    const missing: string[] = [];
    if (!title.trim()) missing.push("title");
    if (!date.trim()) missing.push("date");
    if (!time.trim()) missing.push("time");
    if (!hasValidQuizLocation({ venueName, address })) missing.push("location");
    if (!maxTeamSize || Number(maxTeamSize) <= 0) missing.push("maxTeamSize");

    if (missing.length > 0) {
      setMissingFields(missing);
      setErrorBanner("Gelieve alle verplichte velden (in het rood) in te vullen.");
      return;
    }

    const formattedEntryFee = formatStructuredEntryFee(entryFeeAmount, entryFeeUnit);

    const validation = validateQuizFields({
      title,
      venueName,
      address,
      requireLocation: true,
      organizerEmail,
      registrationUrl,
      registrationNote,
      entryFee: formattedEntryFee,
    });
    if (!validation.isValid) {
      setErrorBanner(Object.values(validation.errors)[0]);
      return;
    }

    setLoading(true);
    try {
      const parsedDate = parseEuropeanDateTime(
        date.includes("/") ? date : formatEuropeanDateString(date),
        time.includes(":") ? time : formatEuropeanTimeString(time)
      );

      if (!parsedDate) {
        setErrorBanner(
          "Gelieve een geldige datum (DD/MM/JJJJ) en 24-uurs tijd (bv. 20:00) in te voeren."
        );
        return;
      }

      const startsAt = parsedDate;
      const normalizedRegistrationUrl = normalizeRegistrationUrl(registrationUrl).url ?? undefined;
      const trimmedRegistrationNote = registrationNote.trim() || undefined;

      const res = await createQuizAction({
        title,
        startsAt,
        venueName: venueName.trim() || undefined,
        address: address.trim() || undefined,
        maxTeamSize: Number(maxTeamSize),
        organizerEmail: organizerEmail || undefined,
        registrationUrl: normalizedRegistrationUrl,
        registrationNote: trimmedRegistrationNote,
        entryFee: formattedEntryFee,
        notes: undefined,
        flyerImageUrl,
      });

      if (res.success && res.quizId) {
        router.push(`/quizzes/${res.quizId}`);
      } else {
        setErrorBanner(res.error ?? "Fout bij opslaan van de quiz.");
      }
    } catch (err: unknown) {
      setErrorBanner(getErrorMessage(err, "Fout bij opslaan."));
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || isLookingUp;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start md:gap-6">
      <div className="space-y-4 md:col-span-5">
        {/* Tab selection (only if vision capability is enabled) */}
        {vision && (
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab("SCAN")}
              className={`flex-1 rounded-lg px-3 py-2 transition-all ${
                tab === "SCAN" ? "bg-white text-blue-600 shadow-sm" : "text-slate-600"
              }`}
            >
              📷 Flyer Scannen
            </button>
            <button
              type="button"
              onClick={() => setTab("MANUAL")}
              className={`flex-1 rounded-lg px-3 py-2 transition-all ${
                tab === "MANUAL" ? "bg-white text-blue-600 shadow-sm" : "text-slate-600"
              }`}
            >
              ✏️ Manueel Invoeren
            </button>
          </div>
        )}

        {vision && tab === "SCAN" && !flyerImageUrl && (
          <FlyerUploader onExtractionComplete={handleExtraction} />
        )}

        {!vision && !flyerImageUrl && <FlyerUploader onExtractionComplete={handleExtraction} />}

        {flyerImageUrl && (
          <div className="relative flex items-center justify-between overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
            <div className="flex items-center gap-3">
              <Image
                src={flyerImageUrl}
                alt="Flyer preview"
                width={48}
                height={48}
                unoptimized
                className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
              />
              <span className="text-xs font-semibold text-slate-700">Flyer toegevoegd</span>
            </div>
            <button
              type="button"
              onClick={() => setFlyerImageUrl(undefined)}
              className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:text-red-700"
            >
              Verwijderen
            </button>
          </div>
        )}
      </div>

      <div className="space-y-4 md:col-span-7">
        {errorBanner && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Review & Edit Form */}
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h3 className="mb-2 text-sm font-bold text-slate-900">Quiz Gegevens Controleren</h3>

          <QuizMetadataFields
            title={title}
            onTitleChange={(value) => {
              setTitle(value);
              setMissingFields((prev) => prev.filter((f) => f !== "title"));
            }}
            date={date}
            onDateChange={(value) => {
              setDate(value);
              setMissingFields((prev) => prev.filter((f) => f !== "date"));
            }}
            time={time}
            onTimeChange={(value) => {
              setTime(value);
              setMissingFields((prev) => prev.filter((f) => f !== "time"));
            }}
            address={address}
            onAddressChange={(value) => {
              setAddress(value);
              setLookupStatus(null);
              setMissingFields((prev) => prev.filter((f) => f !== "location"));
            }}
            venueName={venueName}
            onVenueNameChange={(value) => {
              setVenueName(value);
              setLookupStatus(null);
              setMissingFields((prev) => prev.filter((f) => f !== "location"));
            }}
            onLookupAddress={() => {
              void handleLookupAddress();
            }}
            isLookingUp={isLookingUp}
            lookupStatus={lookupStatus}
            organizerEmail={organizerEmail}
            onOrganizerEmailChange={setOrganizerEmail}
            registrationUrl={registrationUrl}
            onRegistrationUrlChange={setRegistrationUrl}
            registrationNote={registrationNote}
            onRegistrationNoteChange={setRegistrationNote}
            entryFeeAmount={entryFeeAmount}
            onEntryFeeAmountChange={setEntryFeeAmount}
            entryFeeUnit={entryFeeUnit}
            onEntryFeeUnitChange={setEntryFeeUnit}
            missingFields={missingFields}
            disabled={isBusy}
            teamSizeControl={
              <div>
                <p className="mb-1 block text-xs font-bold text-slate-700">Max Spelers *</p>
                <Stepper
                  value={Number(maxTeamSize) || 4}
                  min={1}
                  max={10}
                  onChange={(val) => {
                    setMaxTeamSize(String(val));
                    setMissingFields((prev) => prev.filter((f) => f !== "maxTeamSize"));
                  }}
                />
              </div>
            }
          />

          {/* Submit button */}
          <button
            type="submit"
            disabled={isBusy}
            className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50"
          >
            {loading ? "Opslaan..." : "Quiz Toevoegen & Delen"}
          </button>
        </form>
      </div>
    </div>
  );
}
