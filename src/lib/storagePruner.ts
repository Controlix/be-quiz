import type { Dirent } from "node:fs";
import fs from "fs/promises";
import path from "path";
import { prisma as defaultPrisma } from "@/lib/db";
import { getErrorCode } from "@/lib/errors";
import { list, del } from "@vercel/blob";

export interface PruneSummary {
  examined: number;
  referenced: number;
  deleted: number;
  reclaimedBytes: number;
  durationMs: number;
  mode: "local" | "blob";
}

export interface PrunePrismaClient {
  quiz: {
    findMany: (args: {
      where: { flyerImageUrl: { not: null } };
      select: { flyerImageUrl: true };
    }) => Promise<Array<{ flyerImageUrl: string | null }>>;
  };
  feedback: {
    findMany: (args: {
      where: { screenshot: { not: null } };
      select: { screenshot: true };
    }) => Promise<Array<{ screenshot: string | null }>>;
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

  const [quizzes, feedback] = await Promise.all([
    db.quiz.findMany({
      where: { flyerImageUrl: { not: null } },
      select: { flyerImageUrl: true },
    }),
    db.feedback.findMany({
      where: { screenshot: { not: null } },
      select: { screenshot: true },
    }),
  ]);

  const protectedKeys = new Set<string>();

  for (const q of quizzes) {
    if (q.flyerImageUrl) {
      const key = extractStorageKey(q.flyerImageUrl);
      if (key) {
        protectedKeys.add(key);
      }
    }
  }

  for (const f of feedback) {
    if (f.screenshot) {
      const key = extractStorageKey(f.screenshot);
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

async function pruneBlobUploads(ctx: PruneContext): Promise<void> {
  let cursor: string | undefined;
  let hasMore = true;

  while (hasMore) {
    const response: Awaited<ReturnType<typeof list>> = await list({
      prefix: "uploads/",
      cursor,
    });

    for (const blob of response.blobs) {
      ctx.counters.examined++;
      const key = extractStorageKey(blob.url) ?? blob.pathname;

      if (ctx.protectedKeys.has(key)) {
        ctx.counters.referenced++;
        continue;
      }

      const ageMs = ctx.now - new Date(blob.uploadedAt).getTime();
      if (ageMs < ctx.ttlMs) {
        continue;
      }

      ctx.counters.deleted++;
      ctx.counters.reclaimedBytes += blob.size;

      if (!ctx.dryRun) {
        await del(blob.url);
      }
    }

    hasMore = Boolean(response.hasMore);
    cursor = response.hasMore ? response.cursor : undefined;
  }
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

  const isBlobMode = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const mode: "local" | "blob" = isBlobMode ? "blob" : "local";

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

  if (isBlobMode) {
    await pruneBlobUploads(ctx);
  } else {
    const rootUploadsDir = path.join(process.cwd(), "public", "uploads");
    await scanLocalDirectory(rootUploadsDir, "uploads", ctx);
  }

  return {
    ...ctx.counters,
    durationMs: Date.now() - startTime,
    mode,
  };
}
