import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { emitCliOutput, parseOutOption } from "./lib/cliOutput";

export interface ChangelogItem {
  category: string;
  text: string;
}

export interface ChangelogRelease {
  version: string;
  date: string;
  items: ChangelogItem[];
}

export interface OpenCodeSessionRecord {
  id: string;
  parentID?: string;
  title?: string;
  cost?: number;
  time: {
    created: number;
    updated: number;
  };
}

interface ReleaseWindow {
  version: string;
  date: string;
  startMs: number;
  endMs: number;
  items: ChangelogItem[];
}

interface AttributedRelease {
  version: string;
  date: string;
  cost: number;
  sessionHits: number;
  items: ChangelogItem[];
}

const FIXED_GIT_ENV = {
  ...process.env,
  PATH: "/usr/local/bin:/usr/bin:/bin",
};

function resolveExecutable(candidates: string[], name: string): string {
  const match = candidates.find((candidate) => fs.existsSync(candidate));
  if (!match) {
    throw new Error(`Unable to locate ${name} binary in expected paths`);
  }
  return match;
}

const GIT_BINARY = resolveExecutable(["/usr/bin/git", "/usr/local/bin/git", "/bin/git"], "git");
const OPENCODE_BINARY = resolveExecutable(
  [
    path.join(path.dirname(process.execPath), "opencode"),
    "/usr/local/bin/opencode",
    "/usr/bin/opencode",
  ],
  "opencode"
);

function runGit(args: string[]): string {
  return execFileSync(GIT_BINARY, args, {
    encoding: "utf-8",
    env: FIXED_GIT_ENV,
  });
}

interface PaginatedApiResponse {
  data?: unknown[];
  cursor?: {
    next?: string | null;
  };
}

function runOpenCodeApiPage(endpoint: string): PaginatedApiResponse {
  const raw = execFileSync(OPENCODE_BINARY, ["api", "get", endpoint], {
    encoding: "utf-8",
    maxBuffer: 50 * 1024 * 1024,
  });
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed === "object" && parsed !== null) {
    return parsed;
  }
  return {};
}

function fetchAllPages(baseEndpoint: string): unknown[] {
  const results: unknown[] = [];
  let cursor: string | null | undefined = undefined;
  const separator = baseEndpoint.includes("?") ? "&" : "?";

  do {
    const pageEndpoint = cursor
      ? `${baseEndpoint}${separator}limit=200&cursor=${encodeURIComponent(cursor)}`
      : `${baseEndpoint}${separator}limit=200`;
    const res = runOpenCodeApiPage(pageEndpoint);
    if (Array.isArray(res.data)) {
      for (const item of res.data) {
        results.push(item);
      }
    }
    cursor = res.cursor?.next ?? null;
  } while (cursor);

  return results;
}

export function parseChangelogReleases(markdown: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = [];
  let current: ChangelogRelease | null = null;
  let currentCategory = "Changes";

  for (const line of markdown.split("\n")) {
    const headerMatch = /^## \[(v[^\]]+)\] - (\d{4}-\d{2}-\d{2})/.exec(line);
    if (headerMatch) {
      if (current) releases.push(current);
      current = { version: headerMatch[1], date: headerMatch[2], items: [] };
      currentCategory = "Changes";
      continue;
    }
    if (!current) continue;

    const categoryMatch = /^### (.+)$/.exec(line.trim());
    if (categoryMatch) {
      currentCategory = categoryMatch[1].trim();
      continue;
    }

    if (line.startsWith("- ")) {
      current.items.push({ category: currentCategory, text: line.slice(2).trim() });
    }
  }
  if (current) releases.push(current);
  return releases;
}

function getTagTimestampsMs(): Map<string, number> {
  const output = runGit([
    "tag",
    "-l",
    "v*",
    "--format=%(refname:short)|%(*creatordate:unix)|%(creatordate:unix)",
  ]);
  const map = new Map<string, number>();

  for (const row of output.split("\n")) {
    const trimmed = row.trim();
    if (!trimmed) continue;
    const [tag, commitSecStr, tagSecStr] = trimmed.split("|");
    const commitSec = Number(commitSecStr);
    const tagSec = Number(tagSecStr);
    const isLiveTag =
      Number.isFinite(commitSec) &&
      commitSec > 0 &&
      Number.isFinite(tagSec) &&
      tagSec >= commitSec &&
      tagSec - commitSec <= 3600;
    let epochSec = commitSec;
    if (isLiveTag || !Number.isFinite(commitSec) || commitSec <= 0) {
      epochSec = tagSec;
    }
    if (tag && Number.isFinite(epochSec) && epochSec > 0) {
      map.set(tag, epochSec * 1000);
    }
  }
  return map;
}

function buildReleaseWindows(
  releasesDesc: ChangelogRelease[],
  tagMs: Map<string, number>
): ReleaseWindow[] {
  const asc = [...releasesDesc].reverse();
  const windows: ReleaseWindow[] = [];
  let prevEnd = 0;

  for (const rel of asc) {
    const rawEnd = tagMs.get(rel.version) ?? new Date(`${rel.date}T23:59:59Z`).getTime();
    const endMs = Math.max(prevEnd + 1, rawEnd);
    windows.push({
      version: rel.version,
      date: rel.date,
      startMs: prevEnd,
      endMs,
      items: rel.items,
    });
    prevEnd = endMs;
  }
  return windows;
}

function fetchSessions(cwd: string): OpenCodeSessionRecord[] {
  const dir = encodeURIComponent(cwd);
  const data = fetchAllPages(`/api/session?directory=${dir}`);
  return data.filter(
    (item): item is OpenCodeSessionRecord =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as OpenCodeSessionRecord).id === "string" &&
      typeof (item as OpenCodeSessionRecord).time?.created === "number"
  );
}

interface AssistantMessageCost {
  timestamp: number;
  cost: number;
}

function fetchAssistantMessages(sessionId: string): AssistantMessageCost[] {
  const data = fetchAllPages(`/api/session/${sessionId}/message`);
  const messages: AssistantMessageCost[] = [];
  for (const msg of data) {
    if (typeof msg !== "object" || msg === null) continue;
    const record = msg as { type?: unknown; cost?: unknown; time?: { created?: unknown } };
    if (record.type === "assistant" && typeof record.time?.created === "number") {
      messages.push({
        timestamp: record.time.created,
        cost: typeof record.cost === "number" && Number.isFinite(record.cost) ? record.cost : 0,
      });
    }
  }
  return messages;
}

function findWindowIndex(ts: number, windows: ReleaseWindow[]): number {
  for (let i = 0; i < windows.length; i++) {
    if (ts <= windows[i].endMs) return i;
  }
  return windows.length; // Post-latest-release bucket
}

function splitMultiWindowSession(
  session: OpenCodeSessionRecord,
  windows: ReleaseWindow[],
  totals: number[],
  hitSets: Array<Set<string>>
): void {
  const cost = session.cost ?? 0;
  const messages = fetchAssistantMessages(session.id);

  if (messages.length > 0) {
    const totalMsgCost = messages.reduce((sum, m) => sum + m.cost, 0);
    if (totalMsgCost > 0) {
      const costByWindow = new Map<number, number>();
      for (const msg of messages) {
        const idx = findWindowIndex(msg.timestamp, windows);
        costByWindow.set(idx, (costByWindow.get(idx) ?? 0) + msg.cost);
      }
      for (const [idx, msgCost] of costByWindow.entries()) {
        totals[idx] += cost * (msgCost / totalMsgCost);
        hitSets[idx].add(session.id);
      }
      return;
    }

    const counts = new Map<number, number>();
    for (const msg of messages) {
      const idx = findWindowIndex(msg.timestamp, windows);
      counts.set(idx, (counts.get(idx) ?? 0) + 1);
    }
    for (const [idx, count] of counts.entries()) {
      totals[idx] += cost * (count / messages.length);
      hitSets[idx].add(session.id);
    }
    return;
  }

  const fallbackIdx = findWindowIndex(session.time.updated, windows);
  totals[fallbackIdx] += cost;
  hitSets[fallbackIdx].add(session.id);
}

function attributeCosts(
  windows: ReleaseWindow[],
  sessions: OpenCodeSessionRecord[]
): { releases: AttributedRelease[]; postReleaseCost: number; postReleaseSessions: number } {
  const totals = new Array<number>(windows.length + 1).fill(0);
  const hitSets = Array.from({ length: windows.length + 1 }, () => new Set<string>());

  for (const session of sessions) {
    const cost = session.cost ?? 0;
    if (cost <= 0) continue;

    const startIdx = findWindowIndex(session.time.created, windows);
    const endIdx = findWindowIndex(session.time.updated, windows);

    if (startIdx === endIdx) {
      totals[endIdx] += cost;
      hitSets[endIdx].add(session.id);
    } else {
      splitMultiWindowSession(session, windows, totals, hitSets);
    }
  }

  const releases = windows
    .map((w, idx) => ({
      version: w.version,
      date: w.date,
      cost: totals[idx],
      sessionHits: hitSets[idx].size,
      items: w.items,
    }))
    .reverse();

  return {
    releases,
    postReleaseCost: totals[windows.length],
    postReleaseSessions: hitSets[windows.length].size,
  };
}

const USD_TO_EUR_RATE = 0.92421;
const USD_TO_EUR_FIXED_ON = "2026-12-13";
const USD_TO_EUR_ECB_DATE = "2026-12-11";

function toEur(usd: number): number {
  return usd * USD_TO_EUR_RATE;
}

function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function formatEur(amount: number): string {
  return `€${toEur(amount).toFixed(2)}`;
}

function formatCurrencyPair(usd: number): string {
  return `${formatUsd(usd)} (${formatEur(usd)})`;
}

function formatPerItemCost(totalUsd: number, itemCount: number): string {
  if (itemCount <= 0) {
    return "—";
  }
  const perItemUsd = totalUsd / itemCount;
  const prefix = itemCount > 1 ? "~" : "";
  return `${prefix}${formatUsd(perItemUsd)} / ${prefix}${formatEur(perItemUsd)}`;
}

function formatItemShareBadge(totalUsd: number, itemCount: number): string {
  const base = formatPerItemCost(totalUsd, itemCount);
  return itemCount > 1 ? `${base} share` : base;
}

function renderReport(
  releases: AttributedRelease[],
  postReleaseCost: number,
  postReleaseSessions: number,
  totalSessions: number
): string {
  const releasedCost = releases.reduce((sum, r) => sum + r.cost, 0);
  const releasedItems = releases.reduce((sum, r) => sum + r.items.length, 0);
  const totalCost = releasedCost + postReleaseCost;
  const avgReleasedPerItem = formatPerItemCost(releasedCost, releasedItems);

  const lines: string[] = [
    "# BE-Quiz Changelog Cost Breakdown (Local Snapshot)",
    "",
    `> Generated: ${new Date().toISOString()} · Total OpenCode API-equivalent cost across ${totalSessions} sessions/subagents: **${formatCurrencyPair(totalCost)}** · Released items: ${releasedItems} (avg **${avgReleasedPerItem}** per item)`,
    `> Fixed FX Rate: **1 USD = ${USD_TO_EUR_RATE} EUR** (fixed on ${USD_TO_EUR_FIXED_ON}; ECB reference rate ${USD_TO_EUR_ECB_DATE}).`,
    "> Methodology: Subagents and single-window sessions are attributed by `(prevTagTime, tagTime]`; multi-release parent sessions are split proportionally by assistant message timestamps. Item costs within multi-bullet releases show an equal proportional share (`~$X.XX / ~€Y.YY`).",
    "",
    "## Summary by Release",
    "",
    "| Release | Date | Cost (USD) | Cost (EUR) | Cost / Item | Sessions / Subagents | Items |",
    "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    `| Post-${releases[0]?.version ?? "latest"} (unreleased) | — | ${formatUsd(postReleaseCost)} | ${formatEur(postReleaseCost)} | — | ${postReleaseSessions} | — |`,
  ];

  for (const rel of releases) {
    const perItemCell = formatPerItemCost(rel.cost, rel.items.length);
    lines.push(
      `| ${rel.version} | ${rel.date} | **${formatUsd(rel.cost)}** | **${formatEur(rel.cost)}** | ${perItemCell} | ${rel.sessionHits} | ${rel.items.length} |`
    );
  }

  lines.push("", "---", "", "## Changelog Items with Attributed Cost", "");

  for (const rel of releases) {
    const itemLabel = rel.items.length === 1 ? "item" : "items";
    const perItemSummary =
      rel.items.length > 0 ? ` · ${formatPerItemCost(rel.cost, rel.items.length)} per item` : "";
    lines.push(
      `### [${rel.version}] - ${rel.date} — **${formatCurrencyPair(rel.cost)}**${perItemSummary} (${rel.sessionHits} sessions/subagents, ${rel.items.length} ${itemLabel})`
    );
    const shareLabel = formatItemShareBadge(rel.cost, rel.items.length);
    let lastCategory = "";

    for (const item of rel.items) {
      if (item.category !== lastCategory) {
        lines.push("", `#### ${item.category}`);
        lastCategory = item.category;
      }
      lines.push(`- **[${shareLabel}]** ${item.text}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

function main(): void {
  const cwd = process.cwd();
  const changelogPath = path.join(cwd, "CHANGELOG.md");
  const outArg = parseOutOption(process.argv.slice(2));

  const markdown = fs.readFileSync(changelogPath, "utf-8");
  const releasesDesc = parseChangelogReleases(markdown);
  const tagMs = getTagTimestampsMs();
  const windows = buildReleaseWindows(releasesDesc, tagMs);
  const sessions = fetchSessions(cwd);

  const { releases, postReleaseCost, postReleaseSessions } = attributeCosts(windows, sessions);
  const report = renderReport(releases, postReleaseCost, postReleaseSessions, sessions.length);

  emitCliOutput(report, outArg, `${releases.length} releases`);
}

if (import.meta.url === pathToFileURL(path.resolve(process.argv[1] || "")).href) {
  main();
}
