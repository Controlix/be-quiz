"use client";

import { useEffect, useState, useReducer } from "react";
import Image from "next/image";
import Link from "next/link";
import { TeamLineup } from "@/components/TeamLineup";
import { RsvpControl } from "@/components/RsvpControl";
import { ActionToolbar } from "@/components/ActionToolbar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AlertDialog } from "@/components/AlertDialog";
import { AddGuestDialog } from "@/components/AddGuestDialog";
import { EnrollMemberDialog } from "@/components/EnrollMemberDialog";
import { EditQuizDialog } from "@/components/EditQuizDialog";
import { joinQuizRsvpAction, declineQuizRsvpAction } from "@/actions/rsvpActions";
import { adminOverrideDeclineAction, adminOverrideAttendAction } from "@/actions/adminActions";
import { adminReorderRsvpAction } from "@/actions/reorderActions";
import { setRegisteredAction, toggleFeePaidAction } from "@/actions/registrationActions";
import { addGuestAction, removeGuestAction } from "@/actions/guestActions";
import { updateQuizDetailsAction, UpdateQuizMetadataInput } from "@/actions/quizActions";
import { formatEuropeanDateTime } from "@/lib/formatters";
import { getErrorMessage } from "@/lib/errors";
import {
  rsvpReducer,
  deriveCurrentUserStatus,
  deriveLineupRosters,
  deriveUnrespondedMembers,
  ClientRsvp,
} from "@/lib/rsvpReducer";
import { isQuizConcluded, QuizRatingSummary } from "@/lib/ratingRules";
import { isPersonalRsvpLocked, isQuizLockedForUser } from "@/lib/quizLock";
import { DevicePlatform, detectDevicePlatform, resolveNavigationTarget } from "@/lib/quizLocation";
import { QuizRatingWidget } from "@/components/QuizRatingWidget";
import { FlyerLightbox } from "@/components/FlyerLightbox";
import {
  ArrowLeft,
  MapPin,
  Navigation,
  Calendar,
  Coins,
  Settings,
  UserPlus,
  Pencil,
  Maximize2,
} from "lucide-react";

export type NullableQuizDate = Date | string | null;

export interface QuizDetailRsvpInput {
  id?: string;
  memberId?: string | null;
  guestName?: string | null;
  invitedById?: string | null;
  invitedBy?: { name: string } | null;
  member?: { id?: string; name: string } | null;
  status: string;
  queuedSince?: NullableQuizDate;
  createdAt?: NullableQuizDate;
}

export interface QuizDetailTeamInput {
  id: string;
  name?: string | null;
  maxTeamSize: number;
  registeredAt: Date | string | null;
  paidAt: Date | string | null;
  paidBy?: { name: string } | null;
  rsvps?: QuizDetailRsvpInput[];
}

export interface QuizDetailQuizInput {
  id: string;
  title: string;
  startsAt: Date | string;
  durationMinutes?: number;
  venueName?: string | null;
  address?: string | null;
  organizerEmail?: string | null;
  registrationUrl?: string | null;
  registrationNote?: string | null;
  entryFee?: string | null;
  flyerImageUrl?: string | null;
  status?: string;
  team: QuizDetailTeamInput | null;
}

interface QuizDetailClientProps {
  quiz: QuizDetailQuizInput;
  currentMemberId: string;
  currentMemberName?: string;
  isAdmin?: boolean;
  isReadOnly?: boolean;
  initialRatingSummary?: QuizRatingSummary;
  allMembers?: Array<{ id: string; name: string }>;
}

function normalizeQuizStatus(status?: string): "OPEN" | "CANCELLED" | "ARCHIVED" {
  if (status === "CANCELLED" || status === "ARCHIVED") {
    return status;
  }
  return "OPEN";
}

function resolveQueuedDate(
  queuedSince?: NullableQuizDate,
  createdAt?: NullableQuizDate
): Date | null {
  if (queuedSince) return new Date(queuedSince);
  if (createdAt) return new Date(createdAt);
  return null;
}

function mapInitialRsvps(team: QuizDetailTeamInput | null): ClientRsvp[] {
  return (team?.rsvps || []).map((r, index) => ({
    id: r.id ?? r.memberId ?? `rsvp-${index}`,
    memberId: r.memberId ?? null,
    guestName: r.guestName ?? null,
    invitedById: r.invitedById ?? null,
    invitedByName: r.invitedBy?.name ?? null,
    isGuest: Boolean(r.guestName || r.invitedById),
    name: r.member?.name || r.guestName || "Lid",
    status: r.status === "DECLINED" ? "DECLINED" : "ATTENDING",
    queuedSince: resolveQueuedDate(r.queuedSince, r.createdAt),
  }));
}

export function QuizDetailClient({
  quiz,
  currentMemberId,
  currentMemberName = "Lid",
  isAdmin = false,
  isReadOnly = false,
  initialRatingSummary,
  allMembers = [],
}: Readonly<QuizDetailClientProps>) {
  const effectiveAdmin = isAdmin && !isReadOnly;
  const team = quiz.team;
  const initialRsvps = mapInitialRsvps(team);

  const [rsvps, dispatchRsvp] = useReducer(rsvpReducer, initialRsvps);

  const currentUserRsvp = deriveCurrentUserStatus(rsvps, currentMemberId);
  const { attendees, declined: declinedMembers } = deriveLineupRosters(rsvps, currentMemberId);
  const enrollableMembers = deriveUnrespondedMembers(allMembers, rsvps, currentMemberId);

  const [quizDetails, setQuizDetails] = useState({
    id: quiz.id,
    title: quiz.title,
    startsAt: quiz.startsAt,
    venueName: quiz.venueName ?? null,
    address: quiz.address ?? null,
    organizerEmail: quiz.organizerEmail ?? null,
    registrationUrl: quiz.registrationUrl ?? null,
    registrationNote: quiz.registrationNote ?? null,
    entryFee: quiz.entryFee ?? null,
    flyerImageUrl: quiz.flyerImageUrl ?? null,
    status: normalizeQuizStatus(quiz.status),
    durationMinutes: quiz.durationMinutes ?? 180,
  });
  const [platform, setPlatform] = useState<DevicePlatform>("desktop");

  useEffect(() => {
    setPlatform(detectDevicePlatform(navigator.userAgent, navigator.maxTouchPoints));
  }, []);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isFlyerOpen, setIsFlyerOpen] = useState(false);

  const [isRegistered, setIsRegistered] = useState(team?.registeredAt !== null);
  const [isPaid, setIsPaid] = useState(team?.paidAt !== null);
  const [selectedMemberToDecline, setSelectedMemberToDecline] = useState<string | null>(null);
  const [ratingSummary, setRatingSummary] = useState<QuizRatingSummary | undefined>(
    initialRatingSummary
  );
  const [isAddGuestOpen, setIsAddGuestOpen] = useState(false);
  const [isAddingGuest, setIsAddingGuest] = useState(false);
  const [isEnrollMemberOpen, setIsEnrollMemberOpen] = useState(false);
  const [isEnrollingMember, setIsEnrollingMember] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSaveQuizDetails = async (payload: UpdateQuizMetadataInput) => {
    if (isReadOnly) return;
    const res = await updateQuizDetailsAction(quizDetails.id, payload);
    if (!res.success) {
      throw new Error(res.error);
    }
    setQuizDetails((prev) => ({
      ...prev,
      ...res.quiz,
    }));
  };

  const handleRsvpChange = async (status: "ATTENDING" | "DECLINED") => {
    if (isReadOnly || !team) return;
    try {
      const res =
        status === "ATTENDING"
          ? await joinQuizRsvpAction(team.id, currentMemberId, quiz.id)
          : await declineQuizRsvpAction(team.id, currentMemberId, quiz.id);

      if (!res.success) {
        setErrorMessage(res.error || "Fout bij bijwerken van deelname");
        return;
      }

      dispatchRsvp({
        type: "USER_RSVP",
        memberId: currentMemberId,
        name: currentMemberName,
        status,
      });

      if (res.ratingSummary) {
        setRatingSummary(res.ratingSummary);
      }
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij bijwerken van deelname"));
    }
  };

  const handleAddGuest = async (guestName: string) => {
    if (isReadOnly || !team) return;
    setIsAddingGuest(true);
    try {
      const res = await addGuestAction(team.id, guestName);
      if (!res.success) {
        throw new Error(res.error);
      }
      dispatchRsvp({
        type: "ADD_GUEST",
        id: res.rsvp.id,
        guestName: res.rsvp.guestName,
        invitedById: res.rsvp.invitedById,
        invitedByName: res.rsvp.invitedByName,
      });
    } finally {
      setIsAddingGuest(false);
    }
  };

  const handleRemoveGuest = async (rsvpId: string) => {
    if (isReadOnly || !team) return;
    try {
      const res = await removeGuestAction(rsvpId, team.id);
      if (!res.success) {
        setErrorMessage(res.error);
        return;
      }
      dispatchRsvp({ type: "REMOVE_GUEST", id: rsvpId });
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij verwijderen van gast"));
    }
  };

  const handleAdminOverrideDecline = (memberId: string) => {
    if (isReadOnly) return;
    setSelectedMemberToDecline(memberId);
  };

  const confirmAdminOverrideDecline = async () => {
    if (isReadOnly || !selectedMemberToDecline || !team) return;
    const memberId = selectedMemberToDecline;
    setSelectedMemberToDecline(null);

    try {
      const res = await adminOverrideDeclineAction(team.id, memberId, currentMemberId);
      if (!res.success) {
        setErrorMessage(res.error || "Fout bij afzeggen van speler");
        return;
      }
      dispatchRsvp({ type: "ADMIN_OVERRIDE_DECLINE", memberId });
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij afzeggen van speler"));
    }
  };

  const handleAdminOverrideAttend = async (memberId: string) => {
    if (isReadOnly || !team) return;
    try {
      const res = await adminOverrideAttendAction(team.id, memberId, currentMemberId);
      if (!res.success) {
        setErrorMessage(res.error || "Fout bij aanmelden van speler");
        return;
      }
      dispatchRsvp({ type: "ADMIN_OVERRIDE_ATTEND", memberId });
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij aanmelden van speler"));
    }
  };

  const handleEnrollMember = async (memberId: string, memberName: string) => {
    if (isReadOnly || !team) return;
    setIsEnrollingMember(true);
    try {
      const res = await adminOverrideAttendAction(team.id, memberId, currentMemberId);
      if (!res.success) {
        throw new Error(res.error || "Fout bij aanmelden van teamlid");
      }
      dispatchRsvp({ type: "ADMIN_OVERRIDE_ATTEND", memberId, name: memberName });
    } finally {
      setIsEnrollingMember(false);
    }
  };

  const handleReorder = async (sourceIndex: number, destinationIndex: number) => {
    if (isReadOnly || !team) return;
    try {
      const res = await adminReorderRsvpAction(team.id, sourceIndex, destinationIndex);
      if (!res.success) {
        setErrorMessage(res.error || "Fout bij herordenen van opstelling");
        return;
      }
      dispatchRsvp({ type: "ADMIN_REORDER", sourceIndex, destinationIndex });
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij herordenen van opstelling"));
    }
  };

  const handleRegisterToggle = async () => {
    if (isReadOnly || !team) return;
    try {
      const res = await setRegisteredAction(team.id, currentMemberId);
      if (!res.success) {
        setErrorMessage(res.error || "Fout bij bijwerken van inschrijving");
        return;
      }
      setIsRegistered((prev) => !prev);
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij bijwerken van inschrijving"));
    }
  };

  const handlePaymentToggle = async () => {
    if (isReadOnly || !team) return;
    try {
      const res = await toggleFeePaidAction(team.id, currentMemberId);
      if (!res.success) {
        setErrorMessage(res.error || "Fout bij bijwerken van betaalstatus");
        return;
      }
      setIsPaid(typeof res.isPaid === "boolean" ? res.isPaid : !isPaid);
    } catch (err: unknown) {
      setErrorMessage(getErrorMessage(err, "Fout bij bijwerken van betaalstatus"));
    }
  };

  const maxTeamSize = team?.maxTeamSize || 4;
  const currentUserIndex = attendees.findIndex((a) => a.memberId === currentMemberId);
  const isReserve = currentUserIndex >= maxTeamSize;
  const reservePosition = isReserve ? currentUserIndex - maxTeamSize + 1 : null;
  const isEligible = currentUserIndex !== -1 && !isReserve;
  const isConcluded = isQuizConcluded(new Date(quizDetails.startsAt), quizDetails.durationMinutes);
  const isCancelled = quizDetails.status === "CANCELLED";
  const isPersonalLocked = isPersonalRsvpLocked(quizDetails);
  const isLockedForUser = isQuizLockedForUser(quizDetails, effectiveAdmin ? "ADMIN" : "USER");

  const dateStr = formatEuropeanDateTime(quizDetails.startsAt);
  const navTarget = resolveNavigationTarget({
    address: quizDetails.address,
    platform,
  });

  return (
    <div className="flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16">
      {/* Top Navigation */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 pt-1 landscape-short:mb-2">
        <Link
          href="/quizzes"
          className="-ml-1 inline-flex items-center gap-1 rounded-lg p-1 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Overzicht</span>
        </Link>
        <div className="flex items-center gap-2">
          {!isLockedForUser && (
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                if (!isReadOnly) setIsEditDialogOpen(true);
              }}
              className={
                isReadOnly
                  ? "inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700"
                  : "inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 hover:text-slate-900"
              }
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Bewerken</span>
            </button>
          )}
          {effectiveAdmin && (
            <Link
              href={`/quizzes/${quizDetails.id}/edit`}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          )}
          <span className="text-xs font-medium text-slate-500">Quiz Details</span>
        </div>
      </div>

      {isReadOnly && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
        >
          Gastmodus (alleen-lezen) — je kunt alle quizgegevens bekijken, maar geen wijzigingen
          aanbrengen.
        </div>
      )}

      <div className="flex flex-col gap-4 md:grid md:grid-cols-12 md:items-start md:gap-6">
        {/* Left Column on Desktop/Tablet (contents on mobile to preserve exact portrait order) */}
        <div className="contents md:col-span-6 md:block md:space-y-4 lg:col-span-7">
          {/* Flyer Banner / Poster */}
          {quizDetails.flyerImageUrl ? (
            <div className="relative order-1 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm md:order-none">
              <button
                type="button"
                onClick={() => setIsFlyerOpen(true)}
                aria-label="Bekijk volledige flyer"
                className="group relative block w-full cursor-pointer text-left focus:ring-2 focus:ring-blue-500 focus:outline-none focus:ring-inset"
              >
                <Image
                  src={quizDetails.flyerImageUrl}
                  alt={`Flyer voor ${quizDetails.title}`}
                  width={800}
                  height={400}
                  unoptimized
                  className="max-h-64 w-full object-cover object-top landscape-short:max-h-36"
                />
                <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition-colors group-hover:bg-slate-900/90">
                  <Maximize2 className="h-3 w-3" />
                  <span>Bekijk volledige flyer</span>
                </span>
              </button>
              <div className="pointer-events-none absolute right-0 bottom-0 left-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 text-white">
                <h2 className="text-base font-bold drop-shadow-sm">{quizDetails.title}</h2>
                <span className="mt-0.5 inline-block rounded-full bg-white/20 px-2 py-0.5 text-[11px] backdrop-blur-xs">
                  {team?.name || "De Quizvrienden"}
                </span>
              </div>
            </div>
          ) : (
            <div className="relative order-1 flex h-32 w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 p-4 text-white shadow-sm md:order-none landscape-short:h-24">
              <span className="mb-1 text-3xl">🏆</span>
              <h2 className="text-center text-lg font-bold drop-shadow-sm">{quizDetails.title}</h2>
              <span className="mt-1 rounded-full bg-white/20 px-2.5 py-0.5 text-xs backdrop-blur-xs">
                {team?.name || "De Quizvrienden"}
              </span>
            </div>
          )}

          {/* Meta Details Card */}
          <div className="order-2 space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm md:order-none">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 shrink-0 text-blue-600" />
              <span suppressHydrationWarning className="font-medium">
                {dateStr}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <div className="flex min-w-0 flex-col">
                  {quizDetails.venueName && (
                    <span className="font-medium break-words text-slate-900">
                      {quizDetails.venueName}
                    </span>
                  )}
                  {quizDetails.address && (
                    <span className="min-w-0 break-words">{quizDetails.address}</span>
                  )}
                </div>
              </div>
              {navTarget && (
                <a
                  href={navTarget.href}
                  target={navTarget.opensNewTab ? "_blank" : undefined}
                  rel={navTarget.opensNewTab ? "noopener noreferrer" : undefined}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Route</span>
                </a>
              )}
            </div>
            {quizDetails.entryFee && (
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Inschrijvingsgeld: {quizDetails.entryFee}</span>
              </div>
            )}
          </div>

          {/* Quiz Rating Widget (Concluded Quizzes) */}
          {ratingSummary && isConcluded && !isCancelled && (
            <div className="order-3 md:order-none">
              <QuizRatingWidget
                quizId={quizDetails.id}
                summary={ratingSummary}
                isConcluded={isConcluded}
                isEligible={isEligible}
                isCancelled={isCancelled}
                isReadOnly={isReadOnly}
                onRatingChange={setRatingSummary}
              />
            </div>
          )}

          {/* Actions (Registration channels, Payment, WhatsApp) */}
          <div className="order-7 md:order-none">
            <ActionToolbar
              quizId={quizDetails.id}
              quizTitle={quizDetails.title}
              quizDate={new Date(quizDetails.startsAt)}
              venueName={quizDetails.venueName}
              address={quizDetails.address}
              durationMinutes={quizDetails.durationMinutes}
              organizerEmail={quizDetails.organizerEmail || undefined}
              registrationUrl={quizDetails.registrationUrl || undefined}
              registrationNote={quizDetails.registrationNote || undefined}
              isRegistered={isRegistered}
              isPaid={isPaid}
              paidByName={team?.paidBy?.name}
              teamName={team?.name || "De Quizvrienden"}
              contactName={currentMemberName}
              isLocked={isLockedForUser}
              isReadOnly={isReadOnly}
              onRegisterToggle={() => {
                void handleRegisterToggle();
              }}
              onPaymentToggle={() => {
                void handlePaymentToggle();
              }}
            />
          </div>
        </div>

        {/* Right Column on Desktop/Tablet (contents on mobile to preserve exact portrait order) */}
        <div className="contents md:col-span-6 md:block md:space-y-4 lg:col-span-5">
          {/* Interactive RSVP Control */}
          <div className="order-4 md:order-none">
            <RsvpControl
              currentStatus={currentUserRsvp}
              onRsvpChange={(status) => {
                void handleRsvpChange(status);
              }}
              reservePosition={reservePosition}
              isLocked={isPersonalLocked}
              isAdmin={effectiveAdmin}
              isReadOnly={isReadOnly}
            />
          </div>

          {/* Guest & Admin Member Addition */}
          {!isLockedForUser && (
            <div className="order-5 flex flex-wrap items-center gap-2 md:order-none">
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => {
                  if (!isReadOnly) setIsAddGuestOpen(true);
                }}
                className={
                  isReadOnly
                    ? "inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
                    : "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900"
                }
              >
                <UserPlus
                  className={
                    isReadOnly ? "h-3.5 w-3.5 text-slate-600" : "h-3.5 w-3.5 text-blue-600"
                  }
                />
                <span>+ Gast toevoegen</span>
              </button>
              {effectiveAdmin && (
                <button
                  type="button"
                  onClick={() => setIsEnrollMemberOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900"
                >
                  <UserPlus className="h-3.5 w-3.5 text-blue-600" />
                  <span>+ Teamlid toevoegen</span>
                </button>
              )}
            </div>
          )}

          {/* Lineup & Reserve List */}
          <div className="order-6 md:order-none">
            <TeamLineup
              attendees={attendees}
              declinedMembers={declinedMembers}
              maxTeamSize={maxTeamSize}
              isAdmin={effectiveAdmin}
              isLocked={isLockedForUser || isReadOnly}
              currentMemberId={currentMemberId}
              onAdminOverrideDecline={handleAdminOverrideDecline}
              onAdminOverrideAttend={(memberId) => {
                void handleAdminOverrideAttend(memberId);
              }}
              onRemoveGuest={(rsvpId) => {
                void handleRemoveGuest(rsvpId);
              }}
              onReorder={handleReorder}
            />
          </div>
        </div>
      </div>

      {quizDetails.flyerImageUrl && (
        <FlyerLightbox
          isOpen={isFlyerOpen}
          imageUrl={quizDetails.flyerImageUrl}
          title={quizDetails.title}
          onClose={() => setIsFlyerOpen(false)}
        />
      )}

      <EditQuizDialog
        isOpen={isEditDialogOpen}
        quiz={quizDetails}
        onClose={() => setIsEditDialogOpen(false)}
        onSave={handleSaveQuizDetails}
      />

      <ConfirmDialog
        isOpen={selectedMemberToDecline !== null}
        title="Speler Afzeggen?"
        message="Ben je zeker dat je deze speler namens hen wilt afzeggen?"
        confirmLabel="Ja, Afzeggen"
        isDestructive={true}
        onConfirm={() => {
          void confirmAdminOverrideDecline();
        }}
        onCancel={() => setSelectedMemberToDecline(null)}
      />

      <AddGuestDialog
        isOpen={isAddGuestOpen}
        onClose={() => setIsAddGuestOpen(false)}
        onAddGuest={handleAddGuest}
        isSubmitting={isAddingGuest}
      />

      <EnrollMemberDialog
        isOpen={isEnrollMemberOpen}
        onClose={() => setIsEnrollMemberOpen(false)}
        availableMembers={enrollableMembers}
        onEnroll={handleEnrollMember}
        isSubmitting={isEnrollingMember}
      />

      <AlertDialog
        isOpen={errorMessage !== null}
        title="Fout"
        message={errorMessage || ""}
        variant="error"
        actionLabel="Sluiten"
        onClose={() => setErrorMessage(null)}
      />
    </div>
  );
}
