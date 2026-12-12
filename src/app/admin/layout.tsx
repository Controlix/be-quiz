import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/auth";
import { AdminUnauthorizedDialog } from "@/components/AdminUnauthorizedDialog";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const currentMember = await getSessionMember();
  if (currentMember && !currentMember.pinHash) {
    redirect("/auth/set-pin");
  }
  if (!currentMember || currentMember.role !== "ADMIN") {
    return <AdminUnauthorizedDialog />;
  }

  return <>{children}</>;
}
