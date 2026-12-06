import type { RateLimiterPrisma } from "rate-limiter-flexible";
import type { RateLimitPolicyName } from "@/lib/rateLimit";
import { prisma } from "@/lib/db";

const globalForRateLimit = globalThis as unknown as {
  __beQuizRateLimiters__: Map<RateLimitPolicyName, RateLimiterPrisma> | undefined;
  __beQuizPinBlocks__: Map<string, number> | undefined;
  __beQuizRateLimitPrunedAt__: number | undefined;
};

export async function resetRateLimitersForTest(): Promise<void> {
  await prisma.rateLimiterFlexible.deleteMany({});

  if (globalForRateLimit.__beQuizRateLimiters__) {
    for (const limiter of globalForRateLimit.__beQuizRateLimiters__.values()) {
      limiter.deleteInMemoryBlockedAll();
    }
    globalForRateLimit.__beQuizRateLimiters__.clear();
  }

  if (globalForRateLimit.__beQuizPinBlocks__) {
    globalForRateLimit.__beQuizPinBlocks__.clear();
  }

  globalForRateLimit.__beQuizRateLimitPrunedAt__ = undefined;
}

export function getRateLimiterRegistryForTest(): Map<RateLimitPolicyName, RateLimiterPrisma> {
  if (!globalForRateLimit.__beQuizRateLimiters__) {
    globalForRateLimit.__beQuizRateLimiters__ = new Map();
  }
  return globalForRateLimit.__beQuizRateLimiters__;
}
