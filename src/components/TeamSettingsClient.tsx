"use client";

import { useState } from "react";
import { Settings, Check, AlertCircle } from "lucide-react";
import { adminUpdateDefaultTeamNameAction } from "@/actions/adminActions";
import { getErrorMessage } from "@/lib/errors";

interface TeamSettingsClientProps {
  defaultTeamName: string;
}

function getSaveButtonText(saved: boolean, isSaving: boolean): string {
  if (saved) return "Opgeslagen!";
  if (isSaving) return "Opslaan...";
  return "Opslaan";
}

export function TeamSettingsClient({
  defaultTeamName: initialName,
}: Readonly<TeamSettingsClientProps>) {
  const [teamName, setTeamName] = useState(initialName);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!teamName.trim() || isSaving) return;

    setIsSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await adminUpdateDefaultTeamNameAction(teamName.trim());
      if (res.success) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      } else {
        setSaved(false);
        setError(res.error || "Kon standaard ploegnaam niet opslaan.");
      }
    } catch (err: unknown) {
      setSaved(false);
      setError(getErrorMessage(err, "Kon standaard ploegnaam niet opslaan."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
        <Settings className="h-4 w-4 text-blue-600" />
        <span>Standaard Ploegnaam</span>
      </h3>

      <p className="text-xs text-slate-500">
        Deze naam wordt automatisch gebruikt bij het aanmaken van nieuwe quizzen en in de
        inschrijvingsmail naar organisatoren.
      </p>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          void handleSave(e);
        }}
        className="space-y-3"
      >
        <input
          type="text"
          value={teamName}
          onChange={(e) => {
            setTeamName(e.target.value);
            if (error) setError(null);
          }}
          placeholder="bv. De Quizvrienden"
          disabled={isSaving}
          className="w-full rounded-xl border border-slate-200 p-2.5 text-sm disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={isSaving || !teamName.trim()}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-50"
        >
          {saved ? <Check className="h-4 w-4" /> : null}
          <span>{getSaveButtonText(saved, isSaving)}</span>
        </button>
      </form>
    </div>
  );
}
