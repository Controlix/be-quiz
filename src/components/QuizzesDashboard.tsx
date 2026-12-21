"use client";

import { useState } from "react";
import Link from "next/link";
import { TimelineTabs, TabCategory, categorizeQuizForTabs } from "@/components/TimelineTabs";
import { QuizCard } from "@/components/QuizCard";
import { Plus, Trophy, LogOut, Shield } from "lucide-react";

export interface DashboardQuizItem {
  id: string;
  title: string;
  startsAt: Date | string;
  venueName?: string | null;
  address?: string | null;
  entryFee?: string | null;
  status: "OPEN" | "CANCELLED" | "ARCHIVED";
  team: {
    name?: string | null;
    maxTeamSize: number;
    registeredAt: Date | string | null;
    paidAt?: Date | string | null;
    paidBy?: { name: string } | null;
    rsvps: Array<{
      id?: string;
      member?: { name: string } | null;
      guestName?: string | null;
      status: string;
    }>;
  } | null;
}

interface QuizzesDashboardProps {
  initialQuizzes: DashboardQuizItem[];
  isAdmin?: boolean;
  isReadOnly?: boolean;
  teamName?: string;
  ratingsMap?: Record<string, { average: number; count: number }>;
  initialTab?: TabCategory;
}

function DashboardQuizList({
  initialQuizzes,
  filteredQuizzes,
  ratingsMap,
  isReadOnly = false,
}: Readonly<{
  initialQuizzes: DashboardQuizItem[];
  filteredQuizzes: DashboardQuizItem[];
  ratingsMap?: Record<string, { average: number; count: number }>;
  isReadOnly?: boolean;
}>) {
  if (initialQuizzes.length === 0) {
    return (
      <div className="mx-auto my-4 max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white px-4 py-16 text-center shadow-xs">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-blue-600">
          🏆
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900">Nog geen quizzen gepland</h3>
          <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">
            Nog geen quizzen gepland. Tik op &apos;+ Nieuwe Quiz&apos; om de eerste quiz toe te
            voegen!
          </p>
        </div>
        {isReadOnly ? (
          <button
            type="button"
            disabled
            className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700"
          >
            <Plus className="h-4 w-4" />
            <span>Eerste Quiz Toevoegen</span>
          </button>
        ) : (
          <Link
            href="/quizzes/new"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:bg-blue-700 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span>Eerste Quiz Toevoegen</span>
          </Link>
        )}
      </div>
    );
  }

  if (filteredQuizzes.length === 0) {
    return (
      <div className="px-4 py-12 text-center text-slate-500">
        <p className="text-sm">Geen quizzen gevonden in deze categorie.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {filteredQuizzes.map((quiz) => (
        <QuizCard
          key={quiz.id}
          rating={ratingsMap?.[quiz.id]}
          quiz={{
            id: quiz.id,
            title: quiz.title,
            startsAt: new Date(quiz.startsAt),
            venueName: quiz.venueName ?? null,
            address: quiz.address ?? null,
            entryFee: quiz.entryFee || undefined,
            status: quiz.status,
            team: {
              name: quiz.team?.name || "Ben in Black",
              maxTeamSize: quiz.team?.maxTeamSize || 4,
              registeredAt: quiz.team?.registeredAt ? new Date(quiz.team.registeredAt) : null,
              paidAt: quiz.team?.paidAt ? new Date(quiz.team.paidAt) : null,
              paidByName: quiz.team?.paidBy?.name,
              rsvps: (quiz.team?.rsvps || []).map((r, index) => ({
                id: r.id ?? `rsvp-${index}`,
                memberName: r.member?.name || r.guestName || "Gast",
                status: r.status === "DECLINED" ? "DECLINED" : "ATTENDING",
              })),
            },
          }}
        />
      ))}
    </div>
  );
}

export function QuizzesDashboard({
  initialQuizzes,
  isAdmin = false,
  isReadOnly = false,
  teamName,
  ratingsMap,
  initialTab = "IN_BERAAD",
}: Readonly<QuizzesDashboardProps>) {
  const [activeTab, setActiveTab] = useState<TabCategory>(initialTab);
  const resolvedTeamName = teamName?.trim() ? teamName.trim() : "KwisVrienden";

  const counts: Record<TabCategory, number> = {
    IN_BERAAD: initialQuizzes.filter((q) => categorizeQuizForTabs(q) === "IN_BERAAD").length,
    GEPLAND: initialQuizzes.filter((q) => categorizeQuizForTabs(q) === "GEPLAND").length,
    ARCHIEF: initialQuizzes.filter((q) => categorizeQuizForTabs(q) === "ARCHIEF").length,
  };

  const tabQuizzes = initialQuizzes.filter((q) => categorizeQuizForTabs(q) === activeTab);
  const filteredQuizzes = [...tabQuizzes].sort((a, b) => {
    const timeA = new Date(a.startsAt).getTime();
    const timeB = new Date(b.startsAt).getTime();
    return activeTab === "ARCHIEF" ? timeB - timeA : timeA - timeB;
  });

  return (
    <div className="flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 pt-2 landscape-short:mb-2 landscape-short:pt-0">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Trophy className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg leading-none font-bold text-slate-900">
              {resolvedTeamName}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">Jullie kwisagenda</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isAdmin && !isReadOnly && (
            <Link
              href="/admin"
              title="Admin Beheer"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200"
            >
              <Shield className="h-3.5 w-3.5 text-blue-600" />
              <span>Beheer</span>
            </Link>
          )}

          {isReadOnly ? (
            <button
              type="button"
              disabled
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nieuwe Quiz</span>
            </button>
          ) : (
            <Link
              href="/quizzes/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-blue-700 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nieuwe Quiz</span>
            </Link>
          )}

          <a
            href="/auth/logout"
            title="Afmelden"
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <LogOut className="h-4 w-4" />
          </a>
        </div>
      </div>

      {isReadOnly && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
        >
          Gastmodus (alleen-lezen) — je bekijkt de kwisagenda zonder wijzigingsrechten.
        </div>
      )}

      {/* Tabs */}
      <TimelineTabs activeTab={activeTab} onTabChange={setActiveTab} counts={counts} />

      {/* List */}
      <div className="flex-1">
        <DashboardQuizList
          initialQuizzes={initialQuizzes}
          filteredQuizzes={filteredQuizzes}
          ratingsMap={ratingsMap}
          isReadOnly={isReadOnly}
        />
      </div>
    </div>
  );
}
