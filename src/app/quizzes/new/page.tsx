import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSessionMember, isGuestRole } from "@/lib/auth";
import { QuizEntryForm } from "@/components/QuizEntryForm";

export const dynamic = "force-dynamic";

export default async function NewQuizPage() {
  const currentMember = await getSessionMember();
  if (!currentMember) {
    redirect("/auth/login");
  }
  if (!currentMember.pinHash) {
    redirect("/auth/set-pin");
  }

  if (isGuestRole(currentMember.role)) {
    return (
      <div className="flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16">
        <div className="mb-4 flex items-center justify-between pt-1">
          <Link
            href="/quizzes"
            className="-ml-1 inline-flex items-center gap-1 rounded-lg p-1 text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Overzicht</span>
          </Link>
          <span className="text-xs font-medium text-slate-600">Nieuwe Quiz</span>
        </div>

        <div className="mx-auto my-8 w-full max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900 shadow-sm">
          <h1 className="text-base font-bold text-amber-900">Alleen-lezen gastmodus</h1>
          <p className="mt-2 text-sm text-amber-900">
            Gastaccounts kunnen alleen quizzen bekijken en geen nieuwe quizzen aanmaken.
          </p>
          <Link
            href="/quizzes"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Terug naar overzicht</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col p-4 pb-20 sm:px-6 landscape-short:pb-16">
      <div className="mb-4 flex items-center justify-between pt-1">
        <Link
          href="/quizzes"
          className="-ml-1 inline-flex items-center gap-1 rounded-lg p-1 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Overzicht</span>
        </Link>
        <span className="text-xs font-medium text-slate-500">Nieuwe Quiz</span>
      </div>

      <QuizEntryForm />
    </div>
  );
}
