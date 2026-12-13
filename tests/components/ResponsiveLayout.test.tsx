import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout from "@/app/layout";
import { QuizzesDashboard, DashboardQuizItem } from "@/components/QuizzesDashboard";
import { QuizCard } from "@/components/QuizCard";
import { QuizDetailClient } from "@/components/QuizDetailClient";
import { RsvpControl } from "@/components/RsvpControl";
import { TeamLineup } from "@/components/TeamLineup";
import { QuizRatingWidget } from "@/components/QuizRatingWidget";
import { CapabilitiesProvider } from "@/features/capabilities";
import { QuizEntryForm } from "@/components/QuizEntryForm";
import { EditQuizClient } from "@/components/EditQuizClient";
import { MemberRosterClient } from "@/components/MemberRosterClient";
import { AdminFeedbackClient } from "@/components/AdminFeedbackClient";
import AdminHomePage from "@/app/admin/page";
import AdminSettingsPage from "@/app/admin/settings/page";
import LoginPage from "@/app/auth/login/page";
import SetPinPage from "@/app/auth/set-pin/page";
import { getSessionMember } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
  getSessionMember: vi.fn().mockResolvedValue(null),
  requireAdminSession: vi.fn().mockResolvedValue({ id: "admin-1", name: "Marc", role: "ADMIN" }),
}));

vi.mock("@/services/quizService", () => ({
  getConfiguredTeamName: vi.fn().mockResolvedValue("Onze Quizploeg"),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    feedback: { count: vi.fn().mockResolvedValue(2) },
    member: { count: vi.fn().mockResolvedValue(6) },
    teamSetting: { findUnique: vi.fn().mockResolvedValue({ defaultTeamName: "Onze Quizploeg" }) },
  },
}));

vi.mock("@/services/memberService", () => ({
  getLoginMembers: vi.fn().mockResolvedValue([{ id: "m1", name: "Marc", hasPin: true }]),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/quizzes",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}));

vi.mock("@/features/capabilities", async () => {
  const actual =
    await vi.importActual<typeof import("@/features/capabilities")>("@/features/capabilities");
  return {
    ...actual,
    getCapabilities: vi.fn(() => ({
      vision: true,
      icalExport: true,
      whatsappShare: true,
      emailRegistration: true,
      sharedGoogleCalendar: false,
    })),
  };
});

function makeDashboardQuiz(id: string, title: string, startsAt: string): DashboardQuizItem {
  return {
    id,
    title,
    startsAt,
    location: "Zaal Centrum, Gent met een hele lange locatietekst",
    status: "OPEN",
    team: {
      name: "Onze Quizploeg",
      maxTeamSize: 4,
      registeredAt: null,
      paidAt: null,
      rsvps: [],
    },
  };
}

describe("ResponsiveLayout — RootShell & Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("RootLayout expands main shell progressively without locking to max-w-md", async () => {
    const element = await RootLayout({ children: <div>Page Body</div> });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("sm:max-w-2xl");
    expect(html).toContain("md:max-w-4xl");
    expect(html).toContain("lg:max-w-6xl");
    expect(html).not.toMatch(/<main[^>]*max-w-md/);
  });

  it("QuizzesDashboard renders full-width TimelineTabs above a 1->2->3 column Z-order grid", () => {
    const quizzes = [
      makeDashboardQuiz("q1", "Quiz Eerst", "2027-01-10T19:00:00.000Z"),
      makeDashboardQuiz("q2", "Quiz Tweede", "2027-02-10T19:00:00.000Z"),
      makeDashboardQuiz("q3", "Quiz Derde", "2027-03-10T19:00:00.000Z"),
    ];

    const html = renderToStaticMarkup(
      <QuizzesDashboard initialQuizzes={quizzes} teamName="Super Lange Quizploegnaam" isAdmin />
    );

    expect(html).toContain("In Beraad");
    expect(html).toContain("Gepland");
    expect(html).toContain("Archief");
    expect(html).toContain("w-full");
    expect(html).not.toContain("sm:max-w-md");
    expect(html).toContain("grid-cols-1");
    expect(html).toContain("sm:grid-cols-2");
    expect(html).toContain("lg:grid-cols-3");
    expect(html).toContain("truncate");
    expect(html.indexOf("Quiz Eerst")).toBeLessThan(html.indexOf("Quiz Tweede"));
    expect(html.indexOf("Quiz Tweede")).toBeLessThan(html.indexOf("Quiz Derde"));

    const emptyHtml = renderToStaticMarkup(<QuizzesDashboard initialQuizzes={[]} />);
    expect(emptyHtml).not.toContain("sm:grid-cols-2");
  });

  it("QuizCard stretches to equal row height without bottom margin mb-3", () => {
    const html = renderToStaticMarkup(
      <QuizCard
        quiz={{
          id: "q1",
          title: "Test Quiz",
          startsAt: new Date("2027-01-10T19:00:00.000Z"),
          location: "Gent",
          status: "OPEN",
          team: {
            name: "Ploeg",
            maxTeamSize: 4,
            registeredAt: null,
            paidAt: null,
            rsvps: [],
          },
        }}
      />
    );

    expect(html).toContain("h-full");
    expect(html).toContain("min-w-0");
    expect(html).toContain("flex-col");
    expect(html).toContain("flex-wrap");
    expect(html).toContain("justify-between");
    expect(html).not.toContain("mb-3 rounded-2xl");
  });
});

describe("ResponsiveLayout — QuizDetailClient Split-View & Child Margins", () => {
  it("RsvpControl, TeamLineup, and QuizRatingWidget omit standalone root mb-4", () => {
    const rsvpHtml = renderToStaticMarkup(
      <RsvpControl currentStatus="ATTENDING" onRsvpChange={() => {}} />
    );
    const lineupHtml = renderToStaticMarkup(<TeamLineup attendees={[]} maxTeamSize={4} />);
    const ratingHtml = renderToStaticMarkup(
      <QuizRatingWidget
        quizId="q1"
        summary={{ average: 4.5, count: 2, userScore: 5, totalEligible: 4 }}
        isConcluded={true}
        isEligible={true}
      />
    );

    expect(rsvpHtml).not.toMatch(/^<div[^>]*\bmb-4\b/);
    expect(lineupHtml).not.toMatch(/^<div[^>]*\bmb-4\b/);
    expect(ratingHtml).not.toMatch(/^<div[^>]*\bmb-4\b/);
  });

  it("QuizDetailClient renders md:grid-cols-12 split columns with contents md:block and mobile order-1..7", () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider
        capabilities={{
          vision: false,
          icalExport: true,
          whatsappShare: true,
          emailRegistration: true,
          sharedGoogleCalendar: false,
        }}
      >
        <QuizDetailClient
          quiz={{
            id: "q1",
            title: "Herfstquiz",
            startsAt: "2025-01-10T19:00:00.000Z",
            durationMinutes: 180,
            location: "Gent",
            flyerImageUrl: "/uploads/flyer.jpg",
            entryFee: "€20 / ploeg",
            team: {
              id: "t1",
              name: "Onze Quizploeg",
              maxTeamSize: 4,
              registeredAt: null,
              paidAt: null,
              rsvps: [],
            },
          }}
          currentMemberId="m1"
          currentMemberName="Marc"
          isAdmin={true}
          initialRatingSummary={{ average: 4, count: 1, userScore: null, totalEligible: 4 }}
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain("md:grid-cols-12");
    expect(html).toContain("contents");
    expect(html).toContain("md:block");
    expect(html).toContain("md:col-span-6");
    expect(html).toContain("lg:col-span-7");
    expect(html).toContain("lg:col-span-5");
    expect(html).toContain("landscape-short:max-h-36");
    for (const cls of [
      "order-1",
      "order-2",
      "order-3",
      "order-4",
      "order-5",
      "order-6",
      "order-7",
      "md:order-none",
    ]) {
      expect(html).toContain(cls);
    }
  });
});

describe("ResponsiveLayout — Forms, Admin & Auth", () => {
  it("QuizEntryForm renders 2-col split and EditQuizClient caps width at max-w-2xl", () => {
    const entryHtml = renderToStaticMarkup(
      <CapabilitiesProvider
        capabilities={{
          vision: true,
          icalExport: false,
          whatsappShare: false,
          emailRegistration: false,
          sharedGoogleCalendar: false,
        }}
      >
        <QuizEntryForm />
      </CapabilitiesProvider>
    );
    expect(entryHtml).toContain("md:grid-cols-12");
    expect(entryHtml).toContain("md:col-span-5");
    expect(entryHtml).toContain("md:col-span-7");

    const editHtml = renderToStaticMarkup(
      <EditQuizClient quizId="q1" teamId="t1" currentCapacity={4} />
    );
    expect(editHtml).toContain("max-w-2xl");
  });

  it("AdminHomePage, MemberRosterClient, AdminFeedbackClient, AdminSettingsPage, and LoginPage render responsive layouts", async () => {
    const adminHtml = renderToStaticMarkup(await AdminHomePage());
    expect(adminHtml).toContain("md:grid-cols-2");
    expect(adminHtml).toContain("lg:grid-cols-3");
    expect(adminHtml).toContain("h-full");

    const membersHtml = renderToStaticMarkup(
      <MemberRosterClient
        initialMembers={[
          { id: "m1", name: "Marc", role: "ADMIN" },
          { id: "m3", name: "Pieter", role: "ADMIN" },
          { id: "m2", name: "Sarah", role: "USER" },
        ]}
        currentMemberId="m1"
      />
    );
    expect(membersHtml).toContain("md:grid-cols-12");
    expect(membersHtml).toContain("md:col-span-5");
    expect(membersHtml).toContain("md:col-span-7");
    expect(membersHtml).toContain("min-w-0");
    expect(membersHtml).toContain("Naar Leden");
    expect(membersHtml).toContain("text-red-700");
    expect(membersHtml).not.toContain("text-red-600");

    const feedbackHtml = renderToStaticMarkup(
      <AdminFeedbackClient
        initialFeedbacks={[
          {
            id: "f1",
            category: "BUG",
            message: "Knop springt over",
            pageUrl: "/quizzes",
            isResolved: false,
            createdAt: "2026-12-10T12:00:00.000Z",
            member: { id: "m1", name: "Marc" },
          },
        ]}
      />
    );
    expect(feedbackHtml).toContain("w-full");
    expect(feedbackHtml).not.toContain("sm:max-w-lg");
    expect(feedbackHtml).toContain("md:grid-cols-2");
    expect(feedbackHtml).toContain("h-full");

    const emptyFeedbackHtml = renderToStaticMarkup(<AdminFeedbackClient initialFeedbacks={[]} />);
    expect(emptyFeedbackHtml).not.toContain("md:grid-cols-2");

    const settingsHtml = renderToStaticMarkup(await AdminSettingsPage());
    expect(settingsHtml).toContain("max-w-xl");

    const loginHtml = renderToStaticMarkup(await LoginPage());
    expect(loginHtml).toContain("landscape-short:py-3");

    vi.mocked(getSessionMember).mockResolvedValueOnce({
      id: "m2",
      name: "Sarah",
      role: "USER",
      pinHash: null,
    } as never);
    const setPinHtml = renderToStaticMarkup(await SetPinPage());
    expect(setPinHtml).toContain("landscape-short:py-3");
  });
});
