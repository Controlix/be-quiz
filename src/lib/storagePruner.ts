import type { Dirent } from "node:fs";
import fs from "fs/promises";
import path from "path";
import { prisma as defaultPrisma } from "@/lib/db";
import { getErrorCode } from "@/lib/errors";

export interface PruneSummary {
  examined: number;
  referenced: number;
  deleted: number;
  reclaimedBytes: number;
  durationMs: number;
  mode: "local";
}

export interface PrunePrismaClient {
  quiz: {
    findMany: (args: {
      where: { flyerImageUrl: { not: null } };
      select: { flyerImageUrl: true };
    }) => Promise<Array<{ flyerImageUrl: string | null }>>;
  };
}

export interface PruneOptions {
  dryRun?: boolean;
  force?: boolean;
  ttlMs?: number;
  prismaClient?: PrunePrismaClient;
  now?: number;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function extractStorageKey(urlOrPath: string): string | null {
  if (!urlOrPath || typeof urlOrPath !== "string") {
    return null;
  }

  if (urlOrPath.startsWith("/uploads/")) {
    return urlOrPath.slice(1);
  }
  if (urlOrPath.startsWith("uploads/")) {
    return urlOrPath;
  }

  if (urlOrPath.startsWith("http://") || urlOrPath.startsWith("https://")) {
    try {
      const parsed = new URL(urlOrPath);
      if (parsed.pathname.startsWith("/uploads/")) {
        return parsed.pathname.slice(1);
      }
      if (parsed.pathname.startsWith("uploads/")) {
        return parsed.pathname;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function getReferencedStorageKeys(
  prismaClient?: PrunePrismaClient
): Promise<Set<string>> {
  const db: PrunePrismaClient = prismaClient ?? defaultPrisma;

  const quizzes = await db.quiz.findMany({
    where: { flyerImageUrl: { not: null } },
    select: { flyerImageUrl: true },
  });

  const protectedKeys = new Set<string>();

  for (const q of quizzes) {
    if (q.flyerImageUrl) {
      const key = extractStorageKey(q.flyerImageUrl);
      if (key) {
        protectedKeys.add(key);
      }
    }
  }

  return protectedKeys;
}

interface PruneCounters {
  examined: number;
  referenced: number;
  deleted: number;
  reclaimedBytes: number;
}

interface PruneContext {
  protectedKeys: Set<string>;
  now: number;
  ttlMs: number;
  dryRun: boolean;
  counters: PruneCounters;
}

async function readDirEntriesSafe(currentDir: string): Promise<Dirent[] | null> {
  try {
    return await fs.readdir(currentDir, { withFileTypes: true });
  } catch (err: unknown) {
    if (getErrorCode(err) === "ENOENT") {
      return null;
    }
    throw err;
  }
}

async function handleLocalFile(
  fullPath: string,
  relativeKey: string,
  ctx: PruneContext
): Promise<void> {
  ctx.counters.examined++;

  if (ctx.protectedKeys.has(relativeKey)) {
    ctx.counters.referenced++;
    return;
  }

  const stat = await fs.stat(fullPath);
  if (ctx.now - stat.mtimeMs < ctx.ttlMs) {
    return;
  }

  ctx.counters.deleted++;
  ctx.counters.reclaimedBytes += stat.size;

  if (!ctx.dryRun) {
    await fs.unlink(fullPath);
  }
}

async function scanLocalDirectory(
  currentDir: string,
  relativePrefix: string,
  ctx: PruneContext
): Promise<void> {
  const entries = await readDirEntriesSafe(currentDir);
  if (!entries) return;

  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      continue;
    }

    const fullPath = path.join(currentDir, entry.name);
    const relativeKey = path.posix.join(relativePrefix, entry.name);

    if (entry.isDirectory()) {
      await scanLocalDirectory(fullPath, relativeKey, ctx);
    } else if (entry.isFile()) {
      await handleLocalFile(fullPath, relativeKey, ctx);
    }
  }
}

export async function pruneOrphanedUploads(options: PruneOptions = {}): Promise<PruneSummary> {
  const startTime = Date.now();
  const dryRun = Boolean(options.dryRun);
  const force = Boolean(options.force);
  const now = options.now ?? Date.now();
  const ttlMs = force ? 0 : (options.ttlMs ?? DEFAULT_TTL_MS);

  const protectedKeys = await getReferencedStorageKeys(options.prismaClient);
  const ctx: PruneContext = {
    protectedKeys,
    now,
    ttlMs,
    dryRun,
    counters: {
      examined: 0,
      referenced: 0,
      deleted: 0,
      reclaimedBytes: 0,
    },
  };

  const rootUploadsDir = path.join(process.cwd(), "public", "uploads");
  await scanLocalDirectory(rootUploadsDir, "uploads", ctx);

  return {
    ...ctx.counters,
    durationMs: Date.now() - startTime,
    mode: "local",
  };
}
