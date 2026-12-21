"use client";

import React from "react";
import { Loader2, Search } from "lucide-react";
import { useCapabilities } from "@/features/capabilities";
import { formatEuropeanDateString, formatEuropeanTimeString } from "@/lib/formatters";

export interface AddressLookupStatus {
  tone: "success" | "info" | "error";
  message: string;
}

export interface QuizMetadataFieldsProps {
  title: string;
  onTitleChange: (value: string) => void;
  date: string;
  onDateChange: (value: string) => void;
  time: string;
  onTimeChange: (value: string) => void;
  address: string;
  onAddressChange: (value: string) => void;
  venueName: string;
  onVenueNameChange: (value: string) => void;
  onLookupAddress?: () => void;
  isLookingUp?: boolean;
  lookupStatus?: AddressLookupStatus | null;
  organizerEmail: string;
  onOrganizerEmailChange: (value: string) => void;
  registrationUrl: string;
  onRegistrationUrlChange: (value: string) => void;
  registrationNote: string;
  onRegistrationNoteChange: (value: string) => void;
  entryFeeAmount: string;
  onEntryFeeAmountChange: (value: string) => void;
  entryFeeUnit: "TEAM" | "PERSON";
  onEntryFeeUnitChange: (unit: "TEAM" | "PERSON") => void;
  missingFields?: string[];
  disabled?: boolean;
  teamSizeControl?: React.ReactNode;
}

function getLookupStatusClass(tone: AddressLookupStatus["tone"]): string {
  switch (tone) {
    case "error":
      return "text-red-700";
    case "success":
      return "text-emerald-700";
    case "info":
      return "text-slate-600";
  }
}

export function QuizMetadataFields({
  title,
  onTitleChange,
  date,
  onDateChange,
  time,
  onTimeChange,
  address,
  onAddressChange,
  venueName,
  onVenueNameChange,
  onLookupAddress,
  isLookingUp = false,
  lookupStatus = null,
  organizerEmail,
  onOrganizerEmailChange,
  registrationUrl,
  onRegistrationUrlChange,
  registrationNote,
  onRegistrationNoteChange,
  entryFeeAmount,
  onEntryFeeAmountChange,
  entryFeeUnit,
  onEntryFeeUnitChange,
  missingFields = [],
  disabled = false,
  teamSizeControl,
}: Readonly<QuizMetadataFieldsProps>) {
  const { addressLookup } = useCapabilities();
  const isLocationMissing = missingFields.includes("location");
  const canLookup = Boolean(address.trim() || venueName.trim());

  return (
    <>
      {/* Title */}
      <div>
        <label htmlFor="quiz-title-input" className="mb-1 block text-xs font-bold text-slate-700">
          Kwis Titel *
        </label>
        <input
          id="quiz-title-input"
          type="text"
          maxLength={100}
          disabled={disabled}
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="bv. Grote Herfstquiz"
          className={`w-full rounded-xl border p-2.5 text-sm disabled:opacity-60 ${
            missingFields.includes("title") ? "border-red-500 bg-red-50/30" : "border-slate-200"
          }`}
        />
      </div>

      {/* Date & Time */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="quiz-date-input" className="mb-1 block text-xs font-bold text-slate-700">
            Datum (DD/MM/JJJJ) *
          </label>
          <input
            id="quiz-date-input"
            type="text"
            inputMode="numeric"
            maxLength={10}
            disabled={disabled}
            value={date}
            onChange={(e) => onDateChange(formatEuropeanDateString(e.target.value))}
            placeholder="DD/MM/JJJJ"
            className={`w-full rounded-xl border p-2 text-sm font-medium disabled:opacity-60 ${
              missingFields.includes("date") ? "border-red-500 bg-red-50/30" : "border-slate-200"
            }`}
          />
        </div>
        <div>
          <label htmlFor="quiz-time-input" className="mb-1 block text-xs font-bold text-slate-700">
            Aanvangsuur (24u) *
          </label>
          <input
            id="quiz-time-input"
            type="text"
            inputMode="numeric"
            maxLength={5}
            disabled={disabled}
            value={time}
            onChange={(e) => onTimeChange(formatEuropeanTimeString(e.target.value))}
            placeholder="20:00"
            className={`w-full rounded-xl border p-2 text-sm font-medium disabled:opacity-60 ${
              missingFields.includes("time") ? "border-red-500 bg-red-50/30" : "border-slate-200"
            }`}
          />
        </div>
      </div>

      {/* Address, Venue Name & Optional Team Size */}
      <div className="space-y-2">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <label
              htmlFor="quiz-address-input"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              Adres
            </label>
            <input
              id="quiz-address-input"
              type="text"
              maxLength={200}
              disabled={disabled}
              value={address}
              onChange={(e) => onAddressChange(e.target.value)}
              placeholder="bv. Opwijksestraat 22, 9280 Lebbeke"
              className={`w-full rounded-xl border p-2 text-sm disabled:opacity-60 ${
                isLocationMissing ? "border-red-500 bg-red-50/30" : "border-slate-200"
              }`}
            />
          </div>
          {teamSizeControl}
        </div>

        <div>
          <label
            htmlFor="quiz-venue-name-input"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Zaal / Locatienaam (optioneel)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="quiz-venue-name-input"
              type="text"
              maxLength={120}
              disabled={disabled}
              value={venueName}
              onChange={(e) => onVenueNameChange(e.target.value)}
              placeholder="bv. Turnzaal, Zaal De Kring, Bij Peter thuis"
              className={`w-full rounded-xl border p-2 text-sm disabled:opacity-60 ${
                isLocationMissing ? "border-red-500 bg-red-50/30" : "border-slate-200"
              }`}
            />
            {addressLookup && onLookupAddress && (
              <button
                type="button"
                onClick={onLookupAddress}
                disabled={disabled || isLookingUp || !canLookup}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLookingUp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                ) : (
                  <Search className="h-3.5 w-3.5 text-blue-600" />
                )}
                <span>{isLookingUp ? "Zoeken..." : "Zoek adres"}</span>
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-500">Vul minstens een adres of zaalnaam in.</p>

        {lookupStatus && (
          <p className={`text-xs font-medium ${getLookupStatusClass(lookupStatus.tone)}`}>
            {lookupStatus.message}
          </p>
        )}
      </div>

      {/* Contact Email & Fee */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="quiz-organizer-email-input"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Inschrijf Email
          </label>
          <input
            id="quiz-organizer-email-input"
            type="email"
            disabled={disabled}
            value={organizerEmail}
            onChange={(e) => onOrganizerEmailChange(e.target.value)}
            placeholder="organisatie@quiz.be"
            className="w-full rounded-xl border border-slate-200 p-2.5 text-xs disabled:opacity-60"
          />
        </div>
        <div>
          <label
            htmlFor="quiz-entry-fee-input"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Inschrijvingsgeld
          </label>
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold text-slate-400">
                €
              </span>
              <input
                id="quiz-entry-fee-input"
                type="text"
                inputMode="decimal"
                maxLength={10}
                disabled={disabled}
                value={entryFeeAmount}
                onChange={(e) => onEntryFeeAmountChange(e.target.value)}
                placeholder="20"
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-2.5 pl-6 text-xs font-medium disabled:opacity-60"
              />
            </div>
            <div className="flex shrink-0 rounded-xl bg-slate-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                disabled={disabled}
                aria-pressed={entryFeeUnit === "TEAM"}
                onClick={() => onEntryFeeUnitChange("TEAM")}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] transition-all disabled:opacity-60 ${
                  entryFeeUnit === "TEAM"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                / ploeg
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={entryFeeUnit === "PERSON"}
                onClick={() => onEntryFeeUnitChange("PERSON")}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] transition-all disabled:opacity-60 ${
                  entryFeeUnit === "PERSON"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                / persoon
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Registration Link & Other Registration Instructions */}
      <div>
        <label
          htmlFor="quiz-registration-url-input"
          className="mb-1 block text-xs font-medium text-slate-600"
        >
          Inschrijflink (Website / Form / Facebook)
        </label>
        <input
          id="quiz-registration-url-input"
          type="text"
          inputMode="url"
          maxLength={500}
          disabled={disabled}
          value={registrationUrl}
          onChange={(e) => onRegistrationUrlChange(e.target.value)}
          placeholder="https://forms.gle/... of facebook.com/..."
          className="w-full rounded-xl border border-slate-200 p-2.5 text-xs disabled:opacity-60"
        />
      </div>

      <div>
        <label
          htmlFor="quiz-registration-note-input"
          className="mb-1 block text-xs font-medium text-slate-600"
        >
          Andere inschrijfmanier / instructies
        </label>
        <input
          id="quiz-registration-note-input"
          type="text"
          maxLength={300}
          disabled={disabled}
          value={registrationNote}
          onChange={(e) => onRegistrationNoteChange(e.target.value)}
          placeholder="bv. WhatsApp 04xx..., Facebook DM, of aan de toog"
          className="w-full rounded-xl border border-slate-200 p-2.5 text-xs disabled:opacity-60"
        />
      </div>
    </>
  );
}
