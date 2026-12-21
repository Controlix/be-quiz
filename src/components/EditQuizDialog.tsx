"use client";

import { useState } from "react";
import { AlertCircle, Pencil, X } from "lucide-react";
import { AddressLookupStatus, QuizMetadataFields } from "@/components/QuizMetadataFields";
import { requestAddressLookup } from "@/lib/addressLookupClient";
import { hasValidQuizLocation } from "@/lib/quizLocation";
import { validateQuizFields } from "@/lib/quizValidation";
import { normalizeRegistrationUrl } from "@/lib/registrationChannels";
import { formatStructuredEntryFee, parseStructuredEntryFee } from "@/services/quizService";
import { formatEuropeanDate, formatEuropeanTime, parseEuropeanDateTime } from "@/lib/formatters";
import { getErrorMessage } from "@/lib/errors";
import type { UpdateQuizMetadataInput } from "@/actions/quizActions";

export interface EditableQuizMetadata {
  title: string;
  startsAt: Date | string;
  venueName: string | null;
  address: string | null;
  organizerEmail: string | null;
  registrationUrl?: string | null;
  registrationNote?: string | null;
  entryFee: string | null;
}

export interface EditQuizDialogProps {
  isOpen: boolean;
  quiz: EditableQuizMetadata;
  onClose: () => void;
  onSave: (payload: UpdateQuizMetadataInput) => Promise<void>;
}

export function EditQuizDialog(props: Readonly<EditQuizDialogProps>) {
  if (!props.isOpen) return null;
  return <EditQuizDialogContent {...props} />;
}

function EditQuizDialogContent({ quiz, onClose, onSave }: Readonly<EditQuizDialogProps>) {
  const initialFee = parseStructuredEntryFee(quiz.entryFee);

  const [title, setTitle] = useState(quiz.title);
  const [date, setDate] = useState(formatEuropeanDate(quiz.startsAt));
  const [time, setTime] = useState(formatEuropeanTime(quiz.startsAt));
  const [address, setAddress] = useState(quiz.address ?? "");
  const [venueName, setVenueName] = useState(quiz.venueName ?? "");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<AddressLookupStatus | null>(null);
  const [organizerEmail, setOrganizerEmail] = useState(quiz.organizerEmail ?? "");
  const [registrationUrl, setRegistrationUrl] = useState(quiz.registrationUrl ?? "");
  const [registrationNote, setRegistrationNote] = useState(quiz.registrationNote ?? "");
  const [entryFeeAmount, setEntryFeeAmount] = useState(initialFee.amount);
  const [entryFeeUnit, setEntryFeeUnit] = useState<"TEAM" | "PERSON">(initialFee.unit);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isBusy = isSubmitting || isLookingUp;

  const handleClose = () => {
    if (isBusy) return;
    setLookupStatus(null);
    setErrorBanner(null);
    onClose();
  };

  const handleLookupAddress = async () => {
    if (isBusy) return;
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
    if (isBusy) return;
    setErrorBanner(null);

    const missing: string[] = [];
    if (!title.trim()) missing.push("title");
    if (!date.trim()) missing.push("date");
    if (!time.trim()) missing.push("time");
    if (!hasValidQuizLocation({ venueName, address })) missing.push("location");

    if (missing.length > 0) {
      setMissingFields(missing);
      setErrorBanner("Gelieve alle verplichte velden (in het rood) in te vullen.");
      return;
    }

    const formattedFee = formatStructuredEntryFee(entryFeeAmount, entryFeeUnit) ?? null;

    const validation = validateQuizFields({
      title,
      venueName,
      address,
      requireLocation: true,
      organizerEmail,
      registrationUrl,
      registrationNote,
      entryFee: formattedFee,
    });
    if (!validation.isValid) {
      setErrorBanner(Object.values(validation.errors)[0]);
      return;
    }

    const parsedDate = parseEuropeanDateTime(date, time);
    if (!parsedDate) {
      setErrorBanner(
        "Gelieve een geldige datum (DD/MM/JJJJ) en 24-uurs tijd (bv. 20:00) in te voeren."
      );
      return;
    }

    const normalizedEmail = organizerEmail.trim() || null;
    const normalizedRegistrationUrl = normalizeRegistrationUrl(registrationUrl).url;
    const normalizedRegistrationNote = registrationNote.trim() || null;

    setIsSubmitting(true);
    try {
      await onSave({
        title: title.trim(),
        startsAt: parsedDate,
        venueName: venueName.trim() || null,
        address: address.trim() || null,
        organizerEmail: normalizedEmail,
        registrationUrl: normalizedRegistrationUrl,
        registrationNote: normalizedRegistrationNote,
        entryFee: formattedFee,
      });
      setLookupStatus(null);
      onClose();
    } catch (err: unknown) {
      setErrorBanner(getErrorMessage(err, "Fout bij opslaan van quizgegevens."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl transition-all">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              <Pencil className="h-4 w-4" />
            </div>
            <h3 className="font-bold text-slate-900">Quizgegevens bewerken</h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            aria-label="Sluiten"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-3"
        >
          {errorBanner && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{errorBanner}</span>
            </div>
          )}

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
          />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isBusy}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Annuleren
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              {isSubmitting ? "Opslaan..." : "Opslaan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
