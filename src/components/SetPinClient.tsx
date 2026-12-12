"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Lock } from "lucide-react";
import { setupInitialPinAction } from "@/actions/authActions";

interface SetPinClientProps {
  memberName?: string;
}

export function SetPinClient({ memberName }: Readonly<SetPinClientProps>) {
  const router = useRouter();
  const pinId = useId();
  const confirmPinId = useId();
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setError("PIN moet exact 4 cijfers bevatten.");
      return;
    }

    if (pin !== confirmPin) {
      setError("De pincodes komen niet overeen.");
      return;
    }

    setLoading(true);
    try {
      const res = await setupInitialPinAction(pin);
      if (res.success) {
        router.push("/quizzes");
        router.refresh();
      } else {
        setError(res.error || "Kon PIN niet instellen.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      {memberName && (
        <div className="border-b border-slate-100 pb-3">
          <p className="text-xs text-slate-500">Aangemeld als:</p>
          <h2 className="text-base font-bold text-slate-900">{memberName}</h2>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="space-y-4"
      >
        <div>
          <label
            htmlFor={pinId}
            className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700"
          >
            <Lock className="h-3.5 w-3.5 text-blue-600" />
            <span>Kies een 4-cijferige PIN</span>
          </label>
          <input
            id={pinId}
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

        <div>
          <label htmlFor={confirmPinId} className="mb-1 block text-xs font-bold text-slate-700">
            Bevestig je 4-cijferige PIN
          </label>
          <input
            id={confirmPinId}
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
            placeholder="••••"
            className="w-full rounded-xl border border-slate-200 p-3 text-center font-mono text-2xl tracking-[0.5em] focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-hidden"
          />
        </div>

        <button
          type="submit"
          disabled={loading || pin.length !== 4 || confirmPin.length !== 4}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-black active:scale-[0.99] disabled:opacity-50"
        >
          <span>{loading ? "Bezig..." : "PIN Instellen"}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
