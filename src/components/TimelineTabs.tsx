export type TabCategory = "IN_BERAAD" | "GEPLAND" | "ARCHIEF";

export function categorizeQuizForTabs(quiz: {
  startsAt: Date | string;
  status: "OPEN" | "CANCELLED" | "ARCHIVED";
  team: { registeredAt: Date | string | null } | null;
}): TabCategory {
  const isPast = new Date(quiz.startsAt).getTime() < Date.now();
  if (isPast || quiz.status === "ARCHIVED" || quiz.status === "CANCELLED") {
    return "ARCHIEF";
  }
  if (quiz.team?.registeredAt !== null && quiz.team?.registeredAt !== undefined) {
    return "GEPLAND";
  }
  return "IN_BERAAD";
}

interface TimelineTabsProps {
  activeTab: TabCategory;
  onTabChange: (tab: TabCategory) => void;
  counts: Record<TabCategory, number>;
}

export function TimelineTabs({ activeTab, onTabChange, counts }: Readonly<TimelineTabsProps>) {
  const tabs: Array<{ id: TabCategory; label: string }> = [
    { id: "IN_BERAAD", label: "In Beraad" },
    { id: "GEPLAND", label: "Gepland" },
    { id: "ARCHIEF", label: "Archief" },
  ];

  return (
    <div className="mb-4 flex w-full rounded-xl bg-slate-100 p-1 text-sm font-medium landscape-short:mb-3">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`flex-1 rounded-lg px-3 py-2 text-center transition-all ${
              isActive
                ? "bg-white font-semibold text-blue-600 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.label} ({counts[tab.id] || 0})
          </button>
        );
      })}
    </div>
  );
}
