import { notFound, redirect } from "next/navigation";
import { getQuizById } from "@/services/quizService";
import { getSessionMember, isGuestRole } from "@/lib/auth";
import { getQuizRatingSummary } from "@/services/ratingService";
import { getAllMembers } from "@/services/memberService";
import { QuizDetailClient } from "@/components/QuizDetailClient";

export const dynamic = "force-dynamic";

interface QuizPageProps {
  params: Promise<{ id: string }>;
}

export default async function QuizDetailPage({ params }: Readonly<QuizPageProps>) {
  const { id } = await params;
  const quiz = await getQuizById(id);

  if (!quiz) {
    notFound();
  }

  const currentMember = await getSessionMember();
  if (!currentMember) {
    redirect("/auth/login");
  }
  if (!currentMember.pinHash) {
    redirect("/auth/set-pin");
  }

  const ratingSummary = await getQuizRatingSummary(quiz.id, currentMember.id);
  const allMembers = currentMember.role === "ADMIN" ? await getAllMembers() : [];

  return (
    <QuizDetailClient
      quiz={quiz}
      currentMemberId={currentMember.id}
      currentMemberName={currentMember.name}
      isAdmin={currentMember.role === "ADMIN"}
      isReadOnly={isGuestRole(currentMember.role)}
      initialRatingSummary={ratingSummary}
      allMembers={allMembers}
    />
  );
}
