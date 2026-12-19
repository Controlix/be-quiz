"use client";

import { useState } from "react";
import {
  UserPlus,
  Copy,
  Check,
  Users,
  Shield,
  ArrowDown,
  ArrowUp,
  Eye,
  Trash2,
} from "lucide-react";
import {
  adminAddMemberAction,
  adminDeleteGuestAction,
  adminResetMemberPinAction,
  adminUpdateMemberRoleAction,
} from "@/actions/adminActions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AlertDialog } from "@/components/AlertDialog";
import { getErrorMessage } from "@/lib/errors";

export interface RosterMember {
  id: string;
  name: string;
  role: string;
  pinHash?: string | null;
}

interface AlertState {
  isOpen: boolean;
  title: string;
  message: string;
  actionLabel?: string;
  variant?: "error" | "warning" | "info" | "success";
  onAction?: () => void;
}

interface RoleChangeState {
  member: RosterMember;
  targetRole: "USER" | "ADMIN";
}

function getAddMemberButtonLabel(loading: boolean, newRole: "USER" | "GUEST"): string {
  if (loading) return "Toevoegen...";
  if (newRole === "GUEST") return "Gast Toevoegen & Link Maken";
  return "Vriend Toevoegen & Link Maken";
}

function getRoleChangeDialogConfig(
  selectedRoleChange: RoleChangeState | null,
  isSubmittingRole: boolean
) {
  const memberName = selectedRoleChange?.member.name ?? "";
  const isAdminPromotion = selectedRoleChange?.targetRole === "ADMIN";
  const isGuestPromotion =
    selectedRoleChange?.member.role === "GUEST" && selectedRoleChange.targetRole === "USER";
  const isAdminDemotion =
    selectedRoleChange?.member.role === "ADMIN" && selectedRoleChange.targetRole === "USER";

  let title = `${memberName} degraderen naar Lid?`;
  let message = `${memberName} verliest beheerderstoegang en wordt een gewone speler.`;
  let defaultConfirmLabel = "Ja, Maak Lid";

  if (isAdminPromotion) {
    title = `${memberName} promoveren naar Beheerder?`;
    message = `${memberName} krijgt volledige rechten om quizzen toe te voegen, details te bewerken, teaminschrijvingen te wijzigen en vrienden te beheren.`;
    defaultConfirmLabel = "Ja, Maak Beheerder";
  } else if (isGuestPromotion) {
    title = `${memberName} promoveren naar Teamlid?`;
    message = `${memberName} krijgt volledige teamlidrechten om deel te nemen aan quizzen, RSVPs in te dienen, gasten toe te voegen en quizzen te beoordelen.`;
    defaultConfirmLabel = "Ja, Maak Teamlid";
  }

  return {
    title,
    message,
    confirmLabel: isSubmittingRole ? "Bezig..." : defaultConfirmLabel,
    isDestructive: isAdminDemotion,
  };
}

interface MemberRosterClientProps {
  initialMembers: RosterMember[];
  currentMemberId?: string;
  initialPinResetMember?: { id: string; name: string } | null;
  initialResetUrl?: string | null;
  initialSelectedRoleChange?: RoleChangeState | null;
  initialGuestToDelete?: { id: string; name: string } | null;
  initialIsDeletingGuest?: boolean;
}

export function MemberRosterClient({
  initialMembers,
  currentMemberId,
  initialPinResetMember = null,
  initialResetUrl = null,
  initialSelectedRoleChange = null,
  initialGuestToDelete = null,
  initialIsDeletingGuest = false,
}: Readonly<MemberRosterClientProps>) {
  const [members, setMembers] = useState<RosterMember[]>(initialMembers);
  const [name, setName] = useState("");
  const [newRole, setNewRole] = useState<"USER" | "GUEST">("USER");
  const [loading, setLoading] = useState(false);
  const [newInviteUrl, setNewInviteUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"invite" | "reset" | null>(null);

  const [selectedRoleChange, setSelectedRoleChange] = useState<RoleChangeState | null>(
    initialSelectedRoleChange
  );
  const [isSubmittingRole, setIsSubmittingRole] = useState(false);
  const [guestToDelete, setGuestToDelete] = useState<{ id: string; name: string } | null>(
    initialGuestToDelete
  );
  const [isDeletingGuest, setIsDeletingGuest] = useState(initialIsDeletingGuest);
  const [pinResetMember, setPinResetMember] = useState<{ id: string; name: string } | null>(
    initialPinResetMember
  );
  const [isResettingPin, setIsResettingPin] = useState(false);
  const [resetUrl, setResetUrl] = useState<string | null>(initialResetUrl);
  const [resetMemberName, setResetMemberName] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<AlertState | null>(null);

  // Pure state derivations (Invariant 6)
  const admins = members.filter((m) => m.role === "ADMIN");
  const regularMembers = members.filter((m) => m.role === "USER");
  const guests = members.filter((m) => m.role === "GUEST");

  const showUnauthorizedAlert = (isSelfReset: boolean) => {
    setAlertState({
      isOpen: true,
      title: "Toegang Gewijzigd",
      message: isSelfReset
        ? "Je sessie is beëindigd of je PIN is gereset. Meld je opnieuw aan."
        : "Je beheerdersrechten zijn gewijzigd of ingetrokken door een andere beheerder. Je kunt deze actie niet meer uitvoeren.",
      actionLabel: isSelfReset ? "Opnieuw Aanmelden" : "Naar Quizzen",
      variant: "warning",
      onAction: () => {
        window.location.href = isSelfReset ? "/auth/login" : "/quizzes";
      },
    });
  };

  const handleAddMember = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    try {
      const res = await adminAddMemberAction(trimmed, newRole);
      const { inviteUrl, memberId } = res;
      if (res.success && inviteUrl && memberId) {
        const addedRole = res.role ?? newRole;
        setNewInviteUrl(inviteUrl);
        setMembers((prev) => [...prev, { id: memberId, name: trimmed, role: addedRole }]);
        setName("");
        setNewRole("USER");
      } else if (!res.success) {
        if (res.error === "Niet geautoriseerd.") {
          showUnauthorizedAlert(false);
        } else {
          setAlertState({
            isOpen: true,
            title: "Actie Mislukt",
            message: res.error || "Kon vriend niet toevoegen.",
            variant: "error",
          });
        }
      }
    } catch (err: unknown) {
      setAlertState({
        isOpen: true,
        title: "Actie Mislukt",
        message: getErrorMessage(err, "Kon vriend niet toevoegen."),
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async (text: string, key: "invite" | "reset") => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopiedKey(null);
      setAlertState({
        isOpen: true,
        title: "Kopiëren Mislukt",
        message:
          "Je browser ondersteunt automatisch kopiëren niet. Kopieer de link handmatig uit het tekstvak.",
        variant: "warning",
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch (err: unknown) {
      setCopiedKey(null);
      setAlertState({
        isOpen: true,
        title: "Kopiëren Mislukt",
        message: getErrorMessage(
          err,
          "Kon de link niet kopiëren naar het klembord. Kopieer de link handmatig."
        ),
        variant: "error",
      });
    }
  };

  const handleConfirmResetPin = async () => {
    if (!pinResetMember || isResettingPin) return;
    const { id: memberId, name: memberName } = pinResetMember;
    setIsResettingPin(true);

    try {
      const res = await adminResetMemberPinAction(memberId);
      setPinResetMember(null);

      if (!res.success) {
        if (res.error === "Niet geautoriseerd.") {
          showUnauthorizedAlert(memberId === currentMemberId);
        } else {
          setAlertState({
            isOpen: true,
            title: "Actie Mislukt",
            message: res.error || "Kon PIN niet resetten.",
            variant: "error",
          });
        }
        return;
      }

      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, pinHash: null } : m)));
      if (memberId === currentMemberId) {
        window.location.href = "/auth/login";
        return;
      }
      if (res.resetUrl) {
        setResetUrl(res.resetUrl);
        setResetMemberName(memberName);
      }
    } catch (err: unknown) {
      setPinResetMember(null);
      setAlertState({
        isOpen: true,
        title: "Actie Mislukt",
        message: getErrorMessage(err, "Kon PIN niet resetten."),
        variant: "error",
      });
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!selectedRoleChange || isSubmittingRole) return;

    setIsSubmittingRole(true);
    const { member, targetRole } = selectedRoleChange;
    try {
      const res = await adminUpdateMemberRoleAction(member.id, targetRole);
      if (res.success) {
        setMembers((prev) =>
          prev.map((m) => (m.id === member.id ? { ...m, role: targetRole } : m))
        );
        setSelectedRoleChange(null);
      } else if (res.error === "Niet geautoriseerd.") {
        setSelectedRoleChange(null);
        showUnauthorizedAlert(false);
      } else {
        setSelectedRoleChange(null);
        setAlertState({
          isOpen: true,
          title: "Actie Mislukt",
          message: res.error || "Kon rol niet wijzigen.",
          variant: "error",
        });
      }
    } catch (err: unknown) {
      setSelectedRoleChange(null);
      setAlertState({
        isOpen: true,
        title: "Actie Mislukt",
        message: getErrorMessage(err, "Kon rol niet wijzigen."),
        variant: "error",
      });
    } finally {
      setIsSubmittingRole(false);
    }
  };

  const handleConfirmDeleteGuest = async () => {
    if (!guestToDelete || isDeletingGuest) return;
    const target = guestToDelete;
    setIsDeletingGuest(true);

    try {
      const res = await adminDeleteGuestAction(target.id);
      setGuestToDelete(null);

      if (!res.success) {
        if (res.error === "Niet geautoriseerd.") {
          showUnauthorizedAlert(false);
        } else {
          setAlertState({
            isOpen: true,
            title: "Actie Mislukt",
            message: res.error || "Kon gastaccount niet verwijderen.",
            variant: "error",
          });
        }
        return;
      }

      setMembers((prev) => prev.filter((m) => m.id !== target.id));
    } catch (err: unknown) {
      setGuestToDelete(null);
      setAlertState({
        isOpen: true,
        title: "Actie Mislukt",
        message: getErrorMessage(err, "Kon gastaccount niet verwijderen."),
        variant: "error",
      });
    } finally {
      setIsDeletingGuest(false);
    }
  };

  const roleChangeDialog = getRoleChangeDialogConfig(selectedRoleChange, isSubmittingRole);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start md:gap-6">
        <div className="space-y-4 md:col-span-5">
          {/* Add member card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <UserPlus className="h-4 w-4 text-blue-600" />
              <span>Nieuwe Vriend Toevoegen</span>
            </h3>

            <form
              onSubmit={(e) => {
                void handleAddMember(e);
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Voornaam (bv. Laura)"
                className="w-full rounded-xl border border-slate-200 p-2.5 text-sm"
              />

              <div
                className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1"
                role="group"
                aria-label="Rol bij aanmaken"
              >
                <button
                  type="button"
                  onClick={() => setNewRole("USER")}
                  aria-pressed={newRole === "USER"}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    newRole === "USER"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Teamlid
                </button>
                <button
                  type="button"
                  onClick={() => setNewRole("GUEST")}
                  aria-pressed={newRole === "GUEST"}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    newRole === "GUEST"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Gast (alleen-lezen)
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || !name.trim()}
                className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-50"
              >
                {getAddMemberButtonLabel(loading, newRole)}
              </button>
            </form>

            {newInviteUrl && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="mb-1 text-xs font-semibold text-emerald-800">
                  Uitnodigingslink gegenereerd:
                </p>
                <div className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-white p-1.5 text-xs">
                  <span className="flex-1 truncate text-slate-600">{newInviteUrl}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyToClipboard(newInviteUrl, "invite");
                    }}
                    aria-label="Kopieer uitnodigingslink"
                    className="rounded p-1 text-emerald-700 hover:bg-emerald-50"
                  >
                    {copiedKey === "invite" ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {resetUrl && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
              <p className="mb-1 text-xs font-semibold text-emerald-800">
                {resetMemberName
                  ? `Persoonlijke PIN reset-link voor ${resetMemberName}:`
                  : "Persoonlijke PIN reset-link gegenereerd:"}
              </p>
              <div className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-white p-1.5 text-xs">
                <span className="flex-1 truncate text-slate-600">{resetUrl}</span>
                <button
                  type="button"
                  onClick={() => {
                    void copyToClipboard(resetUrl, "reset");
                  }}
                  aria-label="Kopieer reset-link"
                  className="rounded p-1 text-emerald-700 hover:bg-emerald-50"
                >
                  {copiedKey === "reset" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4 md:col-span-7">
          {/* Section 1: Beheerders */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Shield className="h-4 w-4 text-blue-600" />
                <span>Beheerders ({admins.length})</span>
              </h3>
              <span className="text-[11px] text-slate-500">
                Volledig beheer van quizzen & vrienden
              </span>
            </div>

            <ul className="divide-y divide-slate-100">
              {admins.map((m) => {
                const isSelf = m.id === currentMemberId;
                return (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-slate-800">{m.name}</span>
                      {isSelf && (
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                          JIJ
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isSelf ? (
                        <span className="text-[10px] text-slate-500 italic">
                          Geen zelf-degradatie
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedRoleChange({ member: m, targetRole: "USER" })}
                          disabled={isSubmittingRole}
                          className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100 hover:text-red-700 disabled:opacity-50"
                        >
                          <ArrowDown className="h-3 w-3" />
                          <span>Naar Leden</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setPinResetMember({ id: m.id, name: m.name })}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 transition-colors hover:bg-amber-100 hover:text-amber-800"
                      >
                        Reset PIN
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Section 2: Leden */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-blue-600" />
                <span>Leden ({regularMembers.length})</span>
              </h3>
              <span className="text-[11px] text-slate-500">Quiz teamgenoten</span>
            </div>

            <ul className="divide-y divide-slate-100">
              {regularMembers.length === 0 ? (
                <li className="py-2.5 text-xs text-slate-500 italic">
                  Geen gewone leden aanwezig.
                </li>
              ) : (
                regularMembers.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <span className="min-w-0 truncate font-medium text-slate-800">{m.name}</span>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedRoleChange({ member: m, targetRole: "ADMIN" })}
                        disabled={isSubmittingRole}
                        className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-600 transition-colors hover:bg-blue-100 hover:text-blue-700 disabled:opacity-50"
                      >
                        <ArrowUp className="h-3 w-3" />
                        <span>Maak Beheerder</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPinResetMember({ id: m.id, name: m.name })}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 transition-colors hover:bg-amber-100 hover:text-amber-800"
                      >
                        Reset PIN
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
          {/* Section 3: Gasten */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Eye className="h-4 w-4 text-slate-600" />
                <span>Gasten ({guests.length})</span>
              </h3>
              <span className="text-[11px] text-slate-500">Alleen-lezen toegang</span>
            </div>

            <ul className="divide-y divide-slate-100">
              {guests.length === 0 ? (
                <li className="py-2.5 text-xs text-slate-500 italic">
                  Geen gastaccounts aanwezig.
                </li>
              ) : (
                guests.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <span className="min-w-0 truncate font-medium text-slate-800">{m.name}</span>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedRoleChange({ member: m, targetRole: "USER" })}
                        disabled={isSubmittingRole || isDeletingGuest}
                        className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50"
                      >
                        <ArrowUp className="h-3 w-3" />
                        <span>Maak Lid</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPinResetMember({ id: m.id, name: m.name })}
                        disabled={isDeletingGuest}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 transition-colors hover:bg-amber-100 hover:text-amber-800 disabled:opacity-50"
                      >
                        Reset PIN
                      </button>

                      <button
                        type="button"
                        onClick={() => setGuestToDelete({ id: m.id, name: m.name })}
                        disabled={isDeletingGuest}
                        className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Verwijderen</span>
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* Role Change Confirmation Dialog */}
      <ConfirmDialog
        isOpen={selectedRoleChange !== null}
        title={roleChangeDialog.title}
        message={roleChangeDialog.message}
        confirmLabel={roleChangeDialog.confirmLabel}
        isDestructive={roleChangeDialog.isDestructive}
        disabled={isSubmittingRole}
        onConfirm={() => {
          void handleConfirmRoleChange();
        }}
        onCancel={() => {
          if (!isSubmittingRole) {
            setSelectedRoleChange(null);
          }
        }}
      />

      {/* Guest Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={guestToDelete !== null}
        title="Gastaccount Verwijderen?"
        message={`Weet je zeker dat je gastaccount ${guestToDelete?.name} definitief wilt verwijderen? Alle actieve sessies en de uitnodigingslink worden verwijderd.`}
        confirmLabel={isDeletingGuest ? "Verwijderen..." : "Ja, Verwijderen"}
        cancelLabel="Annuleren"
        isDestructive={true}
        disabled={isDeletingGuest}
        onConfirm={() => {
          void handleConfirmDeleteGuest();
        }}
        onCancel={() => {
          if (!isDeletingGuest) {
            setGuestToDelete(null);
          }
        }}
      />

      {/* PIN Reset Confirmation Dialog */}
      <ConfirmDialog
        isOpen={pinResetMember !== null}
        title={`PIN van ${pinResetMember?.name} Resetten?`}
        message={`Weet je zeker dat je de PIN van ${pinResetMember?.name} wilt resetten? Alle actieve sessies worden beëindigd en er wordt een persoonlijke reset-link gegenereerd.`}
        confirmLabel={isResettingPin ? "Bezig..." : "Ja, Reset PIN"}
        cancelLabel="Annuleren"
        disabled={isResettingPin}
        onConfirm={() => {
          void handleConfirmResetPin();
        }}
        onCancel={() => {
          if (!isResettingPin) {
            setPinResetMember(null);
          }
        }}
      />

      {/* Alert / Warning / Error Dialog */}
      <AlertDialog
        isOpen={alertState?.isOpen ?? false}
        title={alertState?.title ?? ""}
        message={alertState?.message ?? ""}
        actionLabel={alertState?.actionLabel}
        variant={alertState?.variant}
        onClose={() => {
          if (alertState?.onAction) {
            alertState.onAction();
          } else {
            setAlertState(null);
          }
        }}
      />
    </>
  );
}
