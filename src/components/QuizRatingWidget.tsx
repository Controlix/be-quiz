"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { QuizRatingSummary } from "@/lib/ratingRules";
import { getErrorMessage } from "@/lib/errors";
import { rateQuizAction } from "@/actions/ratingActions";

interface QuizRatingWidgetProps {
  quizId: string;
  summary: QuizRatingSummary;
  isConcluded: boolean;
  isEligible: boolean;
  isCancelled?: boolean;
  isReadOnly?: boolean;
  onRatingChange?: (newSummary: QuizRatingSummary) => void;
}

function getStarColorClass(isReadOnly: boolean, isFilled: boolean): string {
  if (isReadOnly) return "text-slate-500";
  if (isFilled) return "fill-amber-400 text-amber-400 hover:scale-110";
  return "text-slate-300 hover:scale-110";
}

function getFooterText(summary: QuizRatingSummary, isReadOnly: boolean): string {
  if (summary.count > 0 && summary.average !== null) {
    return `Teamscore: ★ ${summary.average.toFixed(1)} / 5 (${summary.count} van ${summary.totalEligible} spelers gestemd)`;
  }
  if (isReadOnly) {
    return "Nog geen beoordelingen";
  }
  return `Teamscore: Nog geen stemmen (${summary.totalEligible} spelers kunnen stemmen)`;
}

export function QuizRatingWidget({
  quizId,
  summary,
  isConcluded,
  isEligible,
  isCancelled = false,
  isReadOnly = false,
  onRatingChange,
}: Readonly<QuizRatingWidgetProps>) {
  const [optimisticScore, setOptimisticScore] = useState<number | null>(null);
  const [hoverScore, setHoverScore] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isConcluded || isCancelled) {
    return null;
  }

  const activeScore = optimisticScore ?? summary.userScore;

  const handleRate = async (score: number) => {
    if (isReadOnly || isSubmitting) return;

    setOptimisticScore(score);
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const result = await rateQuizAction(quizId, score);
      if (result?.success) {
        setOptimisticScore(null);
        onRatingChange?.(result.summary);
      } else {
        setOptimisticScore(null);
        setErrorMsg(result?.error || "Er is een fout opgetreden bij het beoordelen.");
      }
    } catch (err: unknown) {
      setOptimisticScore(null);
      setErrorMsg(getErrorMessage(err, "Er is een fout opgetreden bij het beoordelen."));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isEligible && !isReadOnly) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h4 className="text-sm font-bold text-slate-800">Teambeoordeling</h4>
        {summary.count > 0 && summary.average !== null ? (
          <div className="mt-2 flex items-center gap-2">
            <span className="flex items-center text-base font-extrabold text-amber-500">
              ★ {summary.average.toFixed(1)}
            </span>
            <span className="text-xs text-slate-600">
              ({summary.count} van {summary.totalEligible} spelers gestemd)
            </span>
          </div>
        ) : (
          <p className="mt-1 text-xs text-slate-600">Nog geen beoordelingen</p>
        )}
      </div>
    );
  }

  const activeDisplayScore = hoverScore ?? activeScore ?? 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-slate-900">Hoe was deze quiz?</h4>
        {!isReadOnly && activeScore !== null && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
            Jouw stem: {activeScore}/5
          </span>
        )}
      </div>

      <p className="mt-1 text-xs text-slate-600">
        {isReadOnly
          ? "Gastmodus — beoordelen is uitgeschakeld"
          : "Jouw stem is anoniem en privé voor je teamgenoten."}
      </p>

      {/* 5 Star Buttons */}
      <div className="mt-3 flex items-center gap-1.5" role="radiogroup" aria-label="Beoordeling">
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = !isReadOnly && star <= activeDisplayScore;
          const starColorClass = getStarColorClass(isReadOnly, isFilled);
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={isReadOnly ? false : activeScore === star}
              disabled={isReadOnly || isSubmitting}
              onClick={() => {
                if (isReadOnly) return;
                void handleRate(star);
              }}
              onMouseEnter={() => {
                if (!isReadOnly) setHoverScore(star);
              }}
              onMouseLeave={() => {
                if (!isReadOnly) setHoverScore(null);
              }}
              aria-label={`${star} sterren`}
              className={`rounded-lg p-1 transition-colors focus:ring-2 focus:ring-blue-500 focus:outline-none ${
                isReadOnly
                  ? "cursor-not-allowed text-slate-500"
                  : "text-slate-300 hover:text-amber-400"
              }`}
            >
              <Star className={`h-6 w-6 transition-transform ${starColorClass}`} />
            </button>
          );
        })}
      </div>

      {errorMsg && <p className="mt-2 text-xs font-medium text-red-600">{errorMsg}</p>}

      {/* Teamscore footer */}
      <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-600">
        <span>{getFooterText(summary, isReadOnly)}</span>
      </div>
    </div>
  );
}
