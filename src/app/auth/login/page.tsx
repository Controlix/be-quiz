import { getLoginMembers } from "@/services/memberService";
import { LoginPinClient } from "@/components/LoginPinClient";
import { Trophy } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const loginMembers = await getLoginMembers();

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-6 landscape-short:py-3">
      <div className="mb-6 text-center landscape-short:mb-3">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-200 landscape-short:mb-3 landscape-short:h-12 landscape-short:w-12">
          <Trophy className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900">KwisVrienden</h1>
        <p className="mt-1 text-sm text-slate-500">Exclusief voor onze vriendengroep</p>
      </div>

      <LoginPinClient members={loginMembers} />
    </div>
  );
}
