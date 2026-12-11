import type { Metadata, Viewport } from "next";
import "./globals.css";
import { FeedbackWidget } from "@/components/FeedbackWidget";
import { AppFooter } from "@/components/AppFooter";
import { getCapabilities, CapabilitiesProvider } from "@/features/capabilities";
import { getSessionMember } from "@/lib/auth";
import { getConfiguredTeamName } from "@/services/quizService";

export async function generateMetadata(): Promise<Metadata> {
  let teamName: string | null = null;
  try {
    teamName = await getConfiguredTeamName();
  } catch {
    // Allow static prerender (/_not-found) during Docker builds without a live DB
    teamName = null;
  }
  const title = teamName ? `Be-Quiz - ${teamName}` : "Be-Quiz";

  return {
    title,
    description: "Quiz coördinatie app voor vrienden",
    manifest: "/manifest.json",
    icons: {
      icon: "/icon-192.png",
      apple: "/icon-192.png",
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title,
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const capabilities = getCapabilities();
  let sessionMember = null;
  try {
    sessionMember = await getSessionMember();
  } catch {
    // Allow static prerender (/_not-found) during DB-free builds
  }

  return (
    <html lang="nl">
      <body className="flex min-h-screen flex-col items-center bg-slate-50 text-slate-900 antialiased">
        <main className="relative flex min-h-screen w-full max-w-md flex-col border-x border-slate-200 bg-white shadow-sm">
          <CapabilitiesProvider capabilities={capabilities}>
            {children}
            <AppFooter />
            <FeedbackWidget currentMemberName={sessionMember?.name} />
          </CapabilitiesProvider>
        </main>
      </body>
    </html>
  );
}
