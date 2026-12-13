import { execFileSync } from "child_process";
import { existsSync } from "fs";
import { emitCliOutput, parseOutOption } from "./lib/cliOutput";

interface TagInfo {
  tag: string;
  date: string;
  subject: string;
}

interface CodeMetrics {
  prodLines: number;
  testLines: number;
  testFileCount: number;
}

interface ReleaseRow {
  tag: string;
  date: string;
  subject: string;
  prodLines: number;
  testLines: number;
  ratio: string;
  testFileCount: number;
  deltaProd: string;
  deltaTest: string;
}

const GIT_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: "/usr/local/bin:/usr/bin:/bin",
};

const GIT_BINARY =
  ["/usr/bin/git", "/usr/local/bin/git", "/bin/git"].find((candidate) => existsSync(candidate)) ??
  "/usr/bin/git";

function runGit(args: string[], maxBuffer?: number): string {
  return execFileSync(GIT_BINARY, args, {
    encoding: "utf-8",
    env: GIT_ENV,
    ...(maxBuffer !== undefined ? { maxBuffer } : {}),
  });
}

function getTags(): string[] {
  return runGit(["tag", "-l", "v*", "--sort=version:refname"])
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean);
}

function getTagInfo(tag: string): TagInfo {
  const date = runGit(["log", "-1", "--format=%as", tag]).trim();
  const rawSubject =
    runGit(["tag", "-l", "--format=%(contents:subject)", tag]).trim() ||
    runGit(["log", "-1", "--format=%s", tag]).trim();
  const subject = rawSubject.replace(/^Release [^:]+:\s*/i, "");
  return { tag, date, subject };
}

function countLinesInFiles(tag: string, targetFiles: string[]): number {
  let totalLines = 0;
  for (const f of targetFiles) {
    try {
      const content = runGit(["show", `${tag}:${f}`], 10 * 1024 * 1024);
      totalLines += content.split("\n").length;
    } catch {
      // Ignore removed / binary edge cases
    }
  }
  return totalLines;
}

function countLinesAtTag(tag: string): CodeMetrics {
  const files = runGit(["ls-tree", "-r", "--name-only", tag])
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean);

  const isProd = (f: string) =>
    (f.startsWith("src/") && (f.endsWith(".ts") || f.endsWith(".tsx") || f.endsWith(".css"))) ||
    f === "prisma/schema.prisma";

  const isTest = (f: string) => f.startsWith("tests/") && (f.endsWith(".ts") || f.endsWith(".tsx"));

  const prodFiles = files.filter(isProd);
  const testFiles = files.filter(isTest);

  const prodLines = countLinesInFiles(tag, prodFiles);
  const testLines = countLinesInFiles(tag, testFiles);

  return { prodLines, testLines, testFileCount: testFiles.length };
}

function formatDelta(current: number, previous: number): string {
  if (previous <= 0) return "-";
  const diff = current - previous;
  return diff >= 0 ? `+${diff}` : `${diff}`;
}

export function generateReleaseStats(): ReleaseRow[] {
  const tags = getTags();
  const rows: ReleaseRow[] = [];
  let prevProd = 0;
  let prevTest = 0;

  for (const tag of tags) {
    const { date, subject } = getTagInfo(tag);
    const { prodLines, testLines, testFileCount } = countLinesAtTag(tag);
    const ratio = prodLines > 0 ? `${((testLines / prodLines) * 100).toFixed(1)}%` : "0.0%";

    const deltaProd = formatDelta(prodLines, prevProd);
    const deltaTest = formatDelta(testLines, prevTest);

    prevProd = prodLines;
    prevTest = testLines;

    rows.push({
      tag,
      date,
      subject,
      prodLines,
      testLines,
      ratio,
      testFileCount,
      deltaProd,
      deltaTest,
    });
  }

  return rows;
}

export function renderAsciiBarChart(stats: ReleaseRow[]): string {
  if (stats.length === 0) return "";
  const maxVal = Math.max(...stats.map((s) => Math.max(s.prodLines, s.testLines)), 1000);
  const barWidth = 45;

  const lines: string[] = [];
  lines.push("\n### Lines of Code Growth Chart (Paired Bars)");
  lines.push("```text");
  lines.push("Version   Type  Lines of Code & Scale (1 char ≈ 200 LOC)           Count / Ratio");
  lines.push("─────────────────────────────────────────────────────────────────────────────────");

  for (let i = 0; i < stats.length; i++) {
    const s = stats[i];
    const pChars = Math.round((s.prodLines / maxVal) * barWidth);
    const tChars = Math.round((s.testLines / maxVal) * barWidth);
    const pBar = "█".repeat(pChars).padEnd(barWidth, " ");
    const tBar = "▒".repeat(tChars).padEnd(barWidth, " ");

    lines.push(`${s.tag.padEnd(9)} Prod  ${pBar} ${s.prodLines.toLocaleString().padStart(5)} LOC`);
    lines.push(
      `          Test  ${tBar} ${s.testLines.toLocaleString().padStart(5)} LOC (${s.ratio})`
    );
    if (i < stats.length - 1) {
      lines.push("          │");
    }
  }
  lines.push("```");

  return lines.join("\n");
}

function renderReleaseStatsMarkdown(stats: ReleaseRow[]): string {
  const lines: string[] = [
    "| Version | Date | Description | Prod LOC | Test LOC | Test / Prod | Suites | Net Delta (Prod/Test) |",
    "|:---|:---:|:---|:---:|:---:|:---:|:---:|:---:|",
  ];
  for (const r of stats) {
    lines.push(
      `| **${r.tag}** | ${r.date} | ${r.subject} | ${r.prodLines.toLocaleString()} | ${r.testLines.toLocaleString()} | **${r.ratio}** | ${r.testFileCount} | \`${r.deltaProd} / ${r.deltaTest}\` |`
    );
  }
  lines.push(renderAsciiBarChart(stats));
  return lines.join("\n");
}

function main() {
  const isJson = process.argv.includes("--json");
  const outArg = parseOutOption(process.argv.slice(2));
  const stats = generateReleaseStats();

  const output = isJson ? JSON.stringify(stats, null, 2) : renderReleaseStatsMarkdown(stats);
  emitCliOutput(output, outArg, `${stats.length} releases`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
