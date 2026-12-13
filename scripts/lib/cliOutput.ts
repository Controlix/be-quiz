import fs from "node:fs";
import path from "node:path";

export function parseOutOption(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("Missing file path after --out");
      }
      return value;
    }
    if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length);
      if (!value) {
        throw new Error("Missing file path after --out=");
      }
      return value;
    }
  }
  return undefined;
}

export function emitCliOutput(content: string, outArg?: string, suffixNote?: string): void {
  const normalized = content.endsWith("\n") ? content : `${content}\n`;
  if (!outArg) {
    process.stdout.write(normalized);
    return;
  }

  const cwd = process.cwd();
  const outPath = path.resolve(cwd, outArg);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, normalized, "utf-8");
  const displayPath = path.relative(cwd, outPath) || outPath;
  console.log(suffixNote ? `Wrote ${displayPath} (${suffixNote}).` : `Wrote ${displayPath}.`);
}
