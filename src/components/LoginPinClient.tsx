"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { loginWithPinAction } from "@/actions/authActions";
import { User, Lock, AlertCircle, ArrowRight, Link2 } from "lucide-react";

interface LoginMember {
  id: string;
  name: string;
  hasPin: boolean;
}

interface LoginPinClientProps {
  members: LoginMember[];
  initialSelectedMemberId?: string;
}

export function LoginPinClient({
  members,
  initialSelectedMemberId = "",
}: Readonly<LoginPinClientProps>) {
  const router = useRouter();
  const memberSelectLabelId = useId();
  const pinInputId = useId();
  const [selectedMemberId, setSelectedMemberId] = useState<string>(initialSelectedMemberId);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showInviteOption, setShowInviteOption] = useState(false);
  const [inviteToken, setInviteToken] = useState("");

  const selectedMember = members.find((m) => m.id === selectedMemberId);

  const handleLogin = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedMember || !selectedMember.hasPin) return;
    setError(null);

    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setError("PIN moet exact 4 cijfers bevatten.");
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithPinAction(selectedMember.id, pin);
      if (res.success) {
        router.push("/quizzes");
        router.refresh();
      } else {
        setError(res.error || "Ongeldige PIN.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleInviteSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = inviteToken.trim();
    if (!trimmed) return;
    let token = trimmed;
    if (trimmed.includes("token=")) {
      try {
        const url = new URL(trimmed);
        token = url.searchParams.get("token") || trimmed;
      } catch {
        const match = /token=([^&]+)/.exec(trimmed);
        if (match) token = match[1];
      }
    }
    router.push(`/auth/join?token=${encodeURIComponent(token)}`);
  };

  const renderMainStep = () => {
    if (!selectedMember) {
      return (
        <div className="space-y-4">
          <div>
            <p
              id={memberSelectLabelId}
              className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700"
            >
              <User className="h-4 w-4 text-blue-600" />
              <span>Wie ben jij?</span>
            </p>
            <p className="mb-3 text-xs text-slate-500">
              Kies jouw naam om aan te melden met je persoonlijke 4-cijferige pincode.
            </p>
            <div
              role="group"
              aria-labelledby={memberSelectLabelId}
              className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1"
            >
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedMemberId(m.id);
                    setPin("");
                    setError(null);
                  }}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-left transition-all hover:border-blue-500 hover:bg-blue-50/50 active:scale-[0.99]"
                >
                  <span className="text-sm font-semibold text-slate-900">{m.name}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 uppercase">
                    {m.hasPin ? "PIN ingesteld" : "Wacht op uitnodigingslink"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (!selectedMember.hasPin) {
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs text-slate-500">Aanmelden als:</p>
              <h3 className="text-base font-bold text-slate-900">{selectedMember.name}</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedMemberId("");
                setPin("");
                setError(null);
              }}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Wijzig
            </button>
          </div>

          <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
            <p className="font-bold">Uitnodigings- of reset-link vereist</p>
            <p>
              Je hebt nog geen actieve PIN. Open de persoonlijke uitnodigingslink of PIN reset-link
              die een beheerder je heeft gestuurd, of plak de link hieronder.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowInviteOption(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-black active:scale-[0.99]"
          >
            <Link2 className="h-4 w-4" />
            <span>Plak uitnodigingslink of code</span>
          </button>
        </div>
      );
    }

    return (
      <form
        onSubmit={(e) => {
          void handleLogin(e);
        }}
        className="space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <p className="text-xs text-slate-500">Aanmelden als:</p>
            <h3 className="text-base font-bold text-slate-900">{selectedMember.name}</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedMemberId("");
              setPin("");
              setError(null);
            }}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Wijzig
          </button>
        </div>

        <div>
          <label
            htmlFor={pinInputId}
            className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700"
          >
            <Lock className="h-3.5 w-3.5 text-blue-600" />
            <span>Voer je 4-cijferige PIN in</span>
          </label>
          <input
            id={pinInputId}
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            placeholder="••••"
            className="w-full rounded-xl border border-slate-200 p-3 text-center font-mono text-2xl tracking-[0.5em] focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-hidden"
          />
        </div>

        <button
          type="submit"
          disabled={loading || pin.length !== 4}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-black active:scale-[0.99] disabled:opacity-50"
        >
          <span>{loading ? "Bezig..." : "Aanmelden"}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    );
  };

  return (
    <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {renderMainStep()}

      {/* Alternative: Invite Code */}
      <div className="border-t border-slate-100 pt-2">
        <button
          type="button"
          onClick={() => setShowInviteOption((prev) => !prev)}
          className="w-full py-1 text-center text-[11px] font-medium text-slate-500 hover:text-slate-800"
        >
          {showInviteOption
            ? "Sluit uitnodigingscode optie"
            : "Aanmelden met uitnodigingslink of code"}
        </button>

        {showInviteOption && (
          <form onSubmit={handleInviteSubmit} className="mt-2 space-y-2">
            <input
              type="text"
              value={inviteToken}
              onChange={(e) => setInviteToken(e.target.value)}
              placeholder="Plak hier je invite link of token..."
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
            >
              Ga naar invite
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
