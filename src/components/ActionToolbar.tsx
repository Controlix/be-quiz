"use client";

import { useState } from "react";
import { Mail, Share2, Calendar, Check, Copy, Lock, ExternalLink } from "lucide-react";
import {
  generateRegistrationMailto,
  getRegistrationEmailPlainText,
  generateWhatsAppShareUrl,
} from "@/features/sharing";
import { generateGoogleCalendarUrl } from "@/features/calendar";
import { useCapabilities } from "@/features/capabilities";
import { getSafeExternalUrl, getRegistrationChannelHint } from "@/lib/registrationChannels";
import { getErrorMessage } from "@/lib/errors";

interface ActionToolbarProps {
  quizId?: string;
  quizTitle: string;
  quizDate: Date;
  venueName?: string | null;
  address?: string | null;
  durationMinutes?: number;
  organizerEmail?: string;
  registrationUrl?: string;
  registrationNote?: string;
  isRegistered: boolean;
  isPaid: boolean;
  paidByName?: string;
  teamName: string;
  contactName?: string;
  isLocked?: boolean;
  isReadOnly?: boolean;
  onRegisterToggle: () => void;
  onPaymentToggle: () => void;
}

function getRegistrationSubtitle(params: {
  isReadOnly: boolean;
  isRegistered: boolean;
  isLocked: boolean;
  hasSafeUrl: boolean;
  showEmailAction: boolean;
  hasNote: boolean;
}): string {
  if (params.isReadOnly) return "Alleen-lezen gastmodus";
  if (params.isRegistered) return "Reeds officieel ingeschreven";
  if (params.isLocked) return "Inschrijving afgesloten";
  if (params.hasSafeUrl && params.showEmailAction) return "Kies een inschrijfmethode";
  if (params.hasSafeUrl) return "Schrijf in via externe link";
  if (params.showEmailAction) return "Stuur mail naar organisatie";
  if (params.hasNote) return "Volg inschrijfinstructies";
  return "Status bijhouden voor het team";
}

function getGridClass(auxCount: number): string {
  if (auxCount === 2) return "grid grid-cols-3 gap-2";
  if (auxCount === 1) return "grid grid-cols-2 gap-2";
  return "grid grid-cols-1 gap-2";
}

function getEmailLinkClass(isRegistered: boolean, hasSafeUrl: boolean): string {
  if (isRegistered) {
    return "border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200";
  }
  if (hasSafeUrl) {
    return "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100";
  }
  return "bg-emerald-700 text-white hover:bg-emerald-800";
}

function getPaymentStatusSubtext(isPaid: boolean, paidByName?: string): string {
  if (!isPaid) return "Niet betaald";
  return paidByName ? `Door ${paidByName}` : "Betaald";
}

function PaymentBadgeBody({
  isPaid,
  paidByName,
}: Readonly<{ isPaid: boolean; paidByName?: string }>) {
  return (
    <>
      <span
        className={`mb-1 text-sm leading-none font-bold ${isPaid ? "text-emerald-700" : "text-slate-600"}`}
      >
        €
      </span>
      <span className="text-[11px] leading-tight font-bold">
        {isPaid ? "Betaald ✓" : "Inschrijfgeld"}
      </span>
      <span className="mt-0.5 max-w-full truncate text-[9px] text-slate-600">
        {getPaymentStatusSubtext(isPaid, paidByName)}
      </span>
    </>
  );
}

function getPaymentTileStyle(isPaid: boolean, isReadOnly: boolean): string {
  let colorClass = "border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
  if (isPaid) {
    colorClass = "border-emerald-200 bg-emerald-50 text-emerald-900";
  } else if (isReadOnly) {
    colorClass = "border-slate-200 bg-slate-100 text-slate-700";
  }

  return isReadOnly ? `cursor-not-allowed ${colorClass}` : colorClass;
}

function RegistrationUrlAction({
  isReadOnly,
  isRegistered,
  safeRegistrationUrl,
}: Readonly<{
  isReadOnly: boolean;
  isRegistered: boolean;
  safeRegistrationUrl: string;
}>) {
  const label = isRegistered ? "Open Inschrijflink Opnieuw" : "Schrijf Ploeg In (Open Link)";
  const channelHint = getRegistrationChannelHint(safeRegistrationUrl);

  if (isReadOnly) {
    return (
      <button
        type="button"
        disabled
        className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700"
      >
        <ExternalLink className="h-4 w-4 shrink-0" />
        <span>{label}</span>
        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
          {channelHint}
        </span>
      </button>
    );
  }

  return (
    <a
      href={safeRegistrationUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition-all active:scale-[0.99] ${
        isRegistered
          ? "border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200"
          : "bg-emerald-700 text-white hover:bg-emerald-800"
      }`}
    >
      <ExternalLink className="h-4 w-4 shrink-0" />
      <span>{label}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          isRegistered ? "bg-slate-200 text-slate-700" : "bg-emerald-900/40 text-white"
        }`}
      >
        {channelHint}
      </span>
    </a>
  );
}

function EmailRegistrationAction({
  isReadOnly,
  isRegistered,
  emailLinkClass,
  mailtoUrl,
}: Readonly<{
  isReadOnly: boolean;
  isRegistered: boolean;
  emailLinkClass: string;
  mailtoUrl: string;
}>) {
  const label = isRegistered ? "Open Registratie Mail Opnieuw" : "Schrijf Ploeg In (Open Mail)";

  if (isReadOnly) {
    return (
      <button
        type="button"
        disabled
        className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700"
      >
        <Mail className="h-4 w-4" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <a
      href={mailtoUrl}
      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition-all active:scale-[0.99] ${emailLinkClass}`}
    >
      <Mail className="h-4 w-4" />
      <span>{label}</span>
    </a>
  );
}

function RegistrationToggleAction({
  isReadOnly,
  isRegistered,
  onRegisterToggle,
}: Readonly<{
  isReadOnly: boolean;
  isRegistered: boolean;
  onRegisterToggle: () => void;
}>) {
  if (!isRegistered) {
    return (
      <button
        type="button"
        disabled={isReadOnly}
        onClick={isReadOnly ? undefined : onRegisterToggle}
        className={
          isReadOnly
            ? "flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700"
            : "flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
        }
      >
        <Check
          className={isReadOnly ? "h-3.5 w-3.5 text-slate-600" : "h-3.5 w-3.5 text-emerald-600"}
        />
        <span>Ingeschreven? Bevestig registratie</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={isReadOnly}
      onClick={isReadOnly ? undefined : onRegisterToggle}
      className={
        isReadOnly
          ? "flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-700"
          : "flex w-full items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] text-slate-600 transition-colors hover:text-rose-600"
      }
    >
      <span>Inschrijving heropenen / annuleren</span>
    </button>
  );
}

function CopyEmailAction({
  isReadOnly,
  copied,
  copyError,
  onCopy,
}: Readonly<{
  isReadOnly: boolean;
  copied: boolean;
  copyError: string | null;
  onCopy: () => void;
}>) {
  return (
    <>
      <button
        type="button"
        disabled={isReadOnly}
        onClick={isReadOnly ? undefined : onCopy}
        className={
          isReadOnly
            ? "flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-700"
            : "flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 transition-colors hover:text-slate-900"
        }
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        <span>{copied ? "Gekopieerd!" : "Kopieer mailtekst"}</span>
      </button>
      {copyError && (
        <p role="alert" className="text-center text-[11px] text-red-600">
          {copyError}
        </p>
      )}
    </>
  );
}

function PaymentTile({
  isLocked,
  isReadOnly,
  isPaid,
  paidByName,
  onPaymentToggle,
}: Readonly<{
  isLocked: boolean;
  isReadOnly: boolean;
  isPaid: boolean;
  paidByName?: string;
  onPaymentToggle: () => void;
}>) {
  if (isLocked) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center ${
          isPaid
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-slate-200 bg-slate-50 text-slate-600"
        }`}
      >
        <PaymentBadgeBody isPaid={isPaid} paidByName={paidByName} />
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={isReadOnly}
      onClick={isReadOnly ? undefined : onPaymentToggle}
      className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-all ${getPaymentTileStyle(isPaid, isReadOnly)}`}
    >
      <PaymentBadgeBody isPaid={isPaid} paidByName={paidByName} />
    </button>
  );
}

function WhatsAppShareTile({
  isReadOnly,
  whatsappUrl,
}: Readonly<{
  isReadOnly: boolean;
  whatsappUrl: string;
}>) {
  if (isReadOnly) {
    return (
      <button
        type="button"
        disabled
        className="flex cursor-not-allowed flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-3 text-center text-slate-700"
      >
        <Share2 className="mb-1 h-4 w-4 text-slate-600" />
        <span className="text-[11px] leading-tight font-bold">WhatsApp</span>
        <span className="mt-0.5 text-[9px] text-slate-600">Deel in groep</span>
      </button>
    );
  }

  return (
    <a
      href={whatsappUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-3 text-center text-slate-700 transition-all hover:bg-slate-50"
    >
      <Share2 className="mb-1 h-4 w-4 text-[#25D366]" />
      <span className="text-[11px] leading-tight font-bold">WhatsApp</span>
      <span className="mt-0.5 text-[9px] text-slate-600">Deel in groep</span>
    </a>
  );
}

function RegistrationActionLinks({
  isReadOnly,
  isRegistered,
  safeRegistrationUrl,
  showEmailAction,
  emailLinkClass,
  mailtoUrl,
  trimmedNote,
  copied,
  copyError,
  onRegisterToggle,
  onCopy,
}: Readonly<{
  isReadOnly: boolean;
  isRegistered: boolean;
  safeRegistrationUrl: string | null;
  showEmailAction: boolean;
  emailLinkClass: string;
  mailtoUrl: string;
  trimmedNote: string;
  copied: boolean;
  copyError: string | null;
  onRegisterToggle: () => void;
  onCopy: () => void;
}>) {
  return (
    <div className="space-y-2">
      {safeRegistrationUrl && (
        <RegistrationUrlAction
          isReadOnly={isReadOnly}
          isRegistered={isRegistered}
          safeRegistrationUrl={safeRegistrationUrl}
        />
      )}

      {showEmailAction && (
        <EmailRegistrationAction
          isReadOnly={isReadOnly}
          isRegistered={isRegistered}
          emailLinkClass={emailLinkClass}
          mailtoUrl={mailtoUrl}
        />
      )}

      {trimmedNote && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <p className="mb-1 font-semibold text-slate-800">Inschrijfinstructies</p>
          <p className="whitespace-pre-line text-slate-600">{trimmedNote}</p>
        </div>
      )}

      <RegistrationToggleAction
        isReadOnly={isReadOnly}
        isRegistered={isRegistered}
        onRegisterToggle={onRegisterToggle}
      />

      {showEmailAction && (
        <CopyEmailAction
          isReadOnly={isReadOnly}
          copied={copied}
          copyError={copyError}
          onCopy={onCopy}
        />
      )}
    </div>
  );
}

function RegistrationActionsCard({
  isReadOnly,
  isRegistered,
  isLocked,
  registrationSubtitle,
  safeRegistrationUrl,
  showEmailAction,
  emailLinkClass,
  mailtoUrl,
  trimmedNote,
  copied,
  copyError,
  onRegisterToggle,
  onCopy,
}: Readonly<{
  isReadOnly: boolean;
  isRegistered: boolean;
  isLocked: boolean;
  registrationSubtitle: string;
  safeRegistrationUrl: string | null;
  showEmailAction: boolean;
  emailLinkClass: string;
  mailtoUrl: string;
  trimmedNote: string;
  copied: boolean;
  copyError: string | null;
  onRegisterToggle: () => void;
  onCopy: () => void;
}>) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Ploeg Inschrijving</h4>
          <p className="text-xs text-slate-600">{registrationSubtitle}</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            isRegistered ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
          }`}
        >
          {isRegistered ? "✓ Ingeschreven" : "Nog open"}
        </span>
      </div>

      {isLocked ? (
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>Status vergrendeld na starttijd</span>
        </div>
      ) : (
        <RegistrationActionLinks
          isReadOnly={isReadOnly}
          isRegistered={isRegistered}
          safeRegistrationUrl={safeRegistrationUrl}
          showEmailAction={showEmailAction}
          emailLinkClass={emailLinkClass}
          mailtoUrl={mailtoUrl}
          trimmedNote={trimmedNote}
          copied={copied}
          copyError={copyError}
          onRegisterToggle={onRegisterToggle}
          onCopy={onCopy}
        />
      )}
    </div>
  );
}

export function ActionToolbar({
  quizId,
  quizTitle,
  quizDate,
  venueName,
  address,
  durationMinutes = 180,
  organizerEmail,
  registrationUrl,
  registrationNote,
  isRegistered,
  isPaid,
  paidByName,
  teamName,
  contactName = "Marc",
  isLocked = false,
  isReadOnly = false,
  onRegisterToggle,
  onPaymentToggle,
}: Readonly<ActionToolbarProps>) {
  const { icalExport, whatsappShare, emailRegistration } = useCapabilities();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const safeRegistrationUrl = getSafeExternalUrl(registrationUrl);
  const trimmedNote = registrationNote?.trim() || "";
  const hasEmail = Boolean(organizerEmail?.trim());
  const showEmailAction = emailRegistration && (hasEmail || (!safeRegistrationUrl && !trimmedNote));
  const effectiveLocked = isLocked && !isReadOnly;

  const registrationSubtitle = getRegistrationSubtitle({
    isReadOnly,
    isRegistered,
    isLocked: effectiveLocked,
    hasSafeUrl: Boolean(safeRegistrationUrl),
    showEmailAction,
    hasNote: Boolean(trimmedNote),
  });

  const mailtoUrl = generateRegistrationMailto(
    { title: quizTitle, startsAt: quizDate, organizerEmail: organizerEmail || null },
    { name: teamName },
    contactName
  );

  const googleCalUrl = generateGoogleCalendarUrl(
    { title: quizTitle, startsAt: quizDate, durationMinutes, venueName, address },
    { name: teamName, paidAt: isPaid ? new Date() : null }
  );

  const appUrl = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const whatsappUrl = generateWhatsAppShareUrl(
    { id: quizId, title: quizTitle, startsAt: quizDate, venueName, address },
    { name: teamName },
    appUrl
  );

  const handleCopy = async () => {
    if (isReadOnly) return;
    const body = getRegistrationEmailPlainText(
      { title: quizTitle, startsAt: quizDate },
      { name: teamName },
      contactName
    );
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopied(false);
      setCopyError("Kopiëren wordt niet ondersteund in deze browser.");
      return;
    }

    try {
      setCopyError(null);
      await navigator.clipboard.writeText(body);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err: unknown) {
      setCopied(false);
      setCopyError(getErrorMessage(err, "Kon mailtekst niet kopiëren naar het klembord."));
    }
  };

  const auxCount = (whatsappShare ? 1 : 0) + (icalExport ? 1 : 0);
  const gridClass = getGridClass(auxCount);
  const emailLinkClass = getEmailLinkClass(isRegistered, Boolean(safeRegistrationUrl));

  return (
    <div className="space-y-3">
      <RegistrationActionsCard
        isReadOnly={isReadOnly}
        isRegistered={isRegistered}
        isLocked={effectiveLocked}
        registrationSubtitle={registrationSubtitle}
        safeRegistrationUrl={safeRegistrationUrl}
        showEmailAction={showEmailAction}
        emailLinkClass={emailLinkClass}
        mailtoUrl={mailtoUrl}
        trimmedNote={trimmedNote}
        copied={copied}
        copyError={copyError}
        onRegisterToggle={onRegisterToggle}
        onCopy={() => {
          void handleCopy();
        }}
      />

      {/* Grid: Payment, WhatsApp, and Calendar */}
      <div className={gridClass}>
        {/* Payment toggle (read-only div when locked for non-guests; disabled button for guests) */}
        <PaymentTile
          isLocked={effectiveLocked}
          isReadOnly={isReadOnly}
          isPaid={isPaid}
          paidByName={paidByName}
          onPaymentToggle={onPaymentToggle}
        />

        {/* WhatsApp Share */}
        {whatsappShare && <WhatsAppShareTile isReadOnly={isReadOnly} whatsappUrl={whatsappUrl} />}

        {/* Google Calendar */}
        {icalExport && (
          <a
            href={googleCalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-3 text-center text-slate-700 transition-all hover:bg-slate-50"
          >
            <Calendar className="mb-1 h-4 w-4 text-blue-600" />
            <span className="text-[11px] leading-tight font-bold">In Agenda</span>
            <span className="mt-0.5 text-[9px] text-slate-500">Google Agenda</span>
          </a>
        )}
      </div>

      {icalExport && quizId && (
        <div className="text-center">
          <a
            href={`/api/quizzes/${quizId}/calendar.ics`}
            className="text-[11px] text-blue-600 hover:underline"
          >
            Download .ics bestand (Apple / Outlook)
          </a>
        </div>
      )}
    </div>
  );
}
