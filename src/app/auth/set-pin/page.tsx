import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { getSessionMember } from "@/lib/auth";
import { SetPinClient } from "@/components/SetPinClient";

export const dynamic = "force-dynamic";

export default async function SetPinPage() {
  const currentMember = await getSessionMember();
  if (!currentMember) {
    redirect("/auth/login");
  }
  if (currentMember.pinHash !== null) {
    redirect("/quizzes");
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-6 landscape-short:py-3">
      <div className="mb-6 text-center landscape-short:mb-3">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-200 landscape-short:mb-3 landscape-short:h-12 landscape-short:w-12">
          <Lock className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900">Stel je PIN in</h1>
        <p className="mt-1 text-sm text-slate-500">
          Kies een persoonlijke 4-cijferige pincode om voortaan aan te melden
        </p>
      </div>

      <SetPinClient memberName={currentMember.name} />
    </div>
  );
}
