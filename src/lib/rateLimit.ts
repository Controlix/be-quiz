import { RateLimiterPrisma, RateLimiterRes } from "rate-limiter-flexible";
import { prisma } from "@/lib/db";

export type RateLimitPolicyName =
  | "pin_member"
  | "pin_ip"
  | "pin_ip_unidentified"
  | "feedback_ip"
  | "feedback_ip_unidentified"
  | "feedback_member"
  | "quiz_member"
  | "guest_member"
  | "flyer_member"
  | "address_lookup_member";

export type RateLimitResult =
  { allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number };

interface PolicyConfig {
  points: number;
  duration: number;
  blockDuration: number;
  inMemoryBlockOnConsumed: number;
  inMemoryBlockDuration: number;
}

const POLICIES: Record<RateLimitPolicyName, PolicyConfig> = {
  pin_member: {
    points: 4,
    duration: 900,
    blockDuration: 900,
    inMemoryBlockOnConsumed: 5,
    inMemoryBlockDuration: 900,
  },
  pin_ip: {
    points: 14,
    duration: 900,
    blockDuration: 900,
    inMemoryBlockOnConsumed: 15,
    inMemoryBlockDuration: 900,
  },
  pin_ip_unidentified: {
    points: 29,
    duration: 900,
    blockDuration: 900,
    inMemoryBlockOnConsumed: 30,
    inMemoryBlockDuration: 900,
  },
  feedback_ip: {
    points: 3,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 4,
    inMemoryBlockDuration: 3600,
  },
  feedback_ip_unidentified: {
    points: 10,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 11,
    inMemoryBlockDuration: 3600,
  },
  feedback_member: {
    points: 15,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 16,
    inMemoryBlockDuration: 3600,
  },
  quiz_member: {
    points: 10,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 11,
    inMemoryBlockDuration: 3600,
  },
  guest_member: {
    points: 15,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 16,
    inMemoryBlockDuration: 3600,
  },
  flyer_member: {
    points: 15,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 16,
    inMemoryBlockDuration: 3600,
  },
  address_lookup_member: {
    points: 30,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 31,
    inMemoryBlockDuration: 3600,
  },
};

const MAX_PIN_BLOCK_ENTRIES = 5000;
const PRUNE_INTERVAL_MS = 3600_000;

const globalForRateLimit = globalThis as unknown as {
  __beQuizRateLimiters__: Map<RateLimitPolicyName, RateLimiterPrisma> | undefined;
  __beQuizPinBlocks__: Map<string, number> | undefined;
  __beQuizRateLimitPrunedAt__: number | undefined;
};

let nextServerAfterPromise: Promise<((fn: () => unknown) => void) | null> | null = null;

function getNextServerAfter(): Promise<((fn: () => unknown) => void) | null> {
  if (typeof window !== "undefined") {
    return Promise.resolve(null);
  }
  if (!nextServerAfterPromise) {
    nextServerAfterPromise = import("next/server")
      .then((mod) => (typeof mod.after === "function" ? mod.after : null))
      .catch(() => null);
  }
  return nextServerAfterPromise;
}

function getLimiterRegistry(): Map<RateLimitPolicyName, RateLimiterPrisma> {
  if (!globalForRateLimit.__beQuizRateLimiters__) {
    globalForRateLimit.__beQuizRateLimiters__ = new Map();
  }
  return globalForRateLimit.__beQuizRateLimiters__;
}

function getPinBlocks(): Map<string, number> {
  if (!globalForRateLimit.__beQuizPinBlocks__) {
    globalForRateLimit.__beQuizPinBlocks__ = new Map();
  }
  return globalForRateLimit.__beQuizPinBlocks__;
}

function getLimiter(policy: RateLimitPolicyName): RateLimiterPrisma {
  const registry = getLimiterRegistry();
  const existing = registry.get(policy);
  if (existing) {
    return existing;
  }

  const config = POLICIES[policy];
  const limiter = new RateLimiterPrisma({
    storeClient: prisma,
    keyPrefix: policy,
    clearExpiredByTimeout: false,
    points: config.points,
    duration: config.duration,
    blockDuration: config.blockDuration,
    inMemoryBlockOnConsumed: config.inMemoryBlockOnConsumed,
    inMemoryBlockDuration: config.inMemoryBlockDuration,
  });

  registry.set(policy, limiter);
  return limiter;
}

function getCompositeKey(policy: RateLimitPolicyName, key: string): string {
  return `${policy}:${key}`;
}

function setPinBlock(compositeKey: string, blockedUntilMs: number): void {
  const blocks = getPinBlocks();
  if (blocks.has(compositeKey)) {
    blocks.delete(compositeKey);
  } else if (blocks.size >= MAX_PIN_BLOCK_ENTRIES) {
    const now = Date.now();
    for (const [entryKey, until] of blocks) {
      if (until <= now) {
        blocks.delete(entryKey);
      }
    }
    while (blocks.size >= MAX_PIN_BLOCK_ENTRIES) {
      const oldestKey = blocks.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      blocks.delete(oldestKey);
    }
  }
  blocks.set(compositeKey, blockedUntilMs);
}

function toRetryAfterSeconds(msBeforeNext: number): number {
  return Math.max(1, Math.ceil(msBeforeNext / 1000));
}

function isRateLimiterRes(error: unknown): error is RateLimiterRes {
  return (
    error instanceof RateLimiterRes ||
    (typeof error === "object" &&
      error !== null &&
      "msBeforeNext" in error &&
      "consumedPoints" in error &&
      typeof (error as { msBeforeNext: unknown }).msBeforeNext === "number")
  );
}

function scheduleOpportunisticPrune(): void {
  const now = Date.now();
  const lastPrunedAt = globalForRateLimit.__beQuizRateLimitPrunedAt__ ?? 0;
  if (now - lastPrunedAt < PRUNE_INTERVAL_MS) {
    return;
  }

  globalForRateLimit.__beQuizRateLimitPrunedAt__ = now;

  const prunePromise = prisma.rateLimiterFlexible
    .deleteMany({
      where: {
        expire: { lt: new Date(now - PRUNE_INTERVAL_MS) },
      },
    })
    .catch((err) => {
      console.error("[rateLimit] Failed to prune expired rate-limit records:", err);
    });

  if (typeof window === "undefined") {
    getNextServerAfter()
      .then((afterFn) => {
        if (afterFn) {
          try {
            afterFn(() => prunePromise);
          } catch {
            // Outside active Next.js request context (tests, CLI scripts, etc.)
          }
        }
      })
      .catch(() => {});
  }
}

async function consumePoint(policy: RateLimitPolicyName, key: string): Promise<RateLimitResult> {
  const limiter = getLimiter(policy);
  const compositeKey = getCompositeKey(policy, key);
  scheduleOpportunisticPrune();

  try {
    const res = await limiter.consume(key);
    if (res.consumedPoints > POLICIES[policy].points) {
      if (res.msBeforeNext > 0) {
        setPinBlock(compositeKey, Date.now() + res.msBeforeNext);
      }
      return {
        allowed: false,
        retryAfterSeconds: toRetryAfterSeconds(res.msBeforeNext),
      };
    }

    return {
      allowed: true,
      remaining: res.remainingPoints,
    };
  } catch (err) {
    if (isRateLimiterRes(err)) {
      if (err.msBeforeNext > 0) {
        setPinBlock(compositeKey, Date.now() + err.msBeforeNext);
      }
      return {
        allowed: false,
        retryAfterSeconds: toRetryAfterSeconds(err.msBeforeNext),
      };
    }
    throw err;
  }
}

export async function consumeRateLimit(
  policy: RateLimitPolicyName,
  key: string
): Promise<RateLimitResult> {
  return consumePoint(policy, key);
}

export async function recordFailure(
  policy: RateLimitPolicyName,
  key: string
): Promise<RateLimitResult> {
  return consumePoint(policy, key);
}

export async function checkLockout(
  policy: RateLimitPolicyName,
  key: string
): Promise<RateLimitResult> {
  const compositeKey = getCompositeKey(policy, key);
  const blocks = getPinBlocks();
  const blockedUntil = blocks.get(compositeKey);

  if (blockedUntil !== undefined) {
    const remainingMs = blockedUntil - Date.now();
    if (remainingMs > 0) {
      return {
        allowed: false,
        retryAfterSeconds: toRetryAfterSeconds(remainingMs),
      };
    }
    blocks.delete(compositeKey);
  }

  const limiter = getLimiter(policy);
  const res = await limiter.get(key);
  const maxPoints = POLICIES[policy].points;

  if (res !== null && res.consumedPoints > maxPoints && res.msBeforeNext > 0) {
    setPinBlock(compositeKey, Date.now() + res.msBeforeNext);
    return {
      allowed: false,
      retryAfterSeconds: toRetryAfterSeconds(res.msBeforeNext),
    };
  }

  return {
    allowed: true,
    remaining: res ? Math.max(0, maxPoints - res.consumedPoints) : maxPoints,
  };
}

export async function resetRateLimit(policy: RateLimitPolicyName, key: string): Promise<void> {
  getPinBlocks().delete(getCompositeKey(policy, key));
  await getLimiter(policy).delete(key);
}
