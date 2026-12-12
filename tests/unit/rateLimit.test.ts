import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { consumeRateLimit, checkLockout, recordFailure, resetRateLimit } from "@/lib/rateLimit";
import {
  resetRateLimitersForTest,
  getRateLimiterRegistryForTest,
} from "../helpers/rateLimitTestHelpers";
import { prisma } from "@/lib/db";

describe("rateLimit (RateLimiterPrisma + globalThis)", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shares the globalThis limiter registry and short-circuits in RAM once blocked", async () => {
    const key = `fb-user-${Date.now()}`;
    for (let i = 0; i < 3; i++) {
      expect((await consumeRateLimit("feedback_ip", key)).allowed).toBe(true);
    }
    expect(getRateLimiterRegistryForTest().size).toBeGreaterThan(0);

    // 4th call triggers DB + inMemoryBlockOnConsumed; 5th call rejects in RAM without querying Postgres
    expect((await consumeRateLimit("feedback_ip", key)).allowed).toBe(false);
    const findUniqueSpy = vi.spyOn(prisma.rateLimiterFlexible, "findUnique");
    const findFirstSpy = vi.spyOn(prisma.rateLimiterFlexible, "findFirst");
    const upsertSpy = vi.spyOn(prisma.rateLimiterFlexible, "upsert");
    const ramBlocked = await consumeRateLimit("feedback_ip", key);
    expect(ramBlocked.allowed).toBe(false);
    expect(findUniqueSpy).not.toHaveBeenCalled();
    expect(findFirstSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it("allows 4 PIN failures, triggers 15m DB+RAM cooldown on 5th failure, short-circuits checkLockout in RAM, and resets on valid login", async () => {
    const memberKey = `pin-m-${Date.now()}`;
    expect((await checkLockout("pin_member", memberKey)).allowed).toBe(true);

    for (let i = 0; i < 4; i++) {
      expect((await recordFailure("pin_member", memberKey)).allowed).toBe(true);
      expect((await checkLockout("pin_member", memberKey)).allowed).toBe(true);
    }

    // 5th failure triggers 900s cooldown in DB + globalThis hot-block map
    const fifth = await recordFailure("pin_member", memberKey);
    expect(fifth.allowed).toBe(false);
    if (!fifth.allowed) {
      expect(fifth.retryAfterSeconds).toBeGreaterThanOrEqual(890);
    }

    const findUniqueSpy = vi.spyOn(prisma.rateLimiterFlexible, "findUnique");
    const findFirstSpy = vi.spyOn(prisma.rateLimiterFlexible, "findFirst");
    const lockout = await checkLockout("pin_member", memberKey);
    expect(lockout.allowed).toBe(false);
    expect(findUniqueSpy).not.toHaveBeenCalled();
    expect(findFirstSpy).not.toHaveBeenCalled();

    await resetRateLimit("pin_member", memberKey);
    expect((await checkLockout("pin_member", memberKey)).allowed).toBe(true);
  });

  it("recovers persisted lockouts from PostgreSQL on cold RAM cache and warms globalThis hot-block cache", async () => {
    const memberKey = `cold-pin-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: {
        key: `pin_member:${memberKey}`,
        points: 5,
        expire: new Date(Date.now() + 900_000),
      },
    });

    const firstCheck = await checkLockout("pin_member", memberKey);
    expect(firstCheck.allowed).toBe(false);
    if (!firstCheck.allowed) {
      expect(firstCheck.retryAfterSeconds).toBeGreaterThanOrEqual(890);
    }

    // Second check must hit RAM without querying DB
    const findFirstSpy = vi.spyOn(prisma.rateLimiterFlexible, "findFirst");
    const secondCheck = await checkLockout("pin_member", memberKey);
    expect(secondCheck.allowed).toBe(false);
    expect(findFirstSpy).not.toHaveBeenCalled();
  });

  it("caps the globalThis hot-block map at 5,000 entries by evicting expired then oldest entries", async () => {
    const blocks = new Map<string, number>();
    const now = Date.now();
    blocks.set("pin_member:expired-entry", now - 1000);
    blocks.set("pin_member:oldest-live", now + 600_000);
    for (let i = 0; i < 4998; i++) {
      blocks.set(`pin_member:filler-${i}`, now + 600_000);
    }
    expect(blocks.size).toBe(5000);

    (globalThis as unknown as { __beQuizPinBlocks__: Map<string, number> }).__beQuizPinBlocks__ =
      blocks;

    const triggerKey = `overflow-${now}`;
    await prisma.rateLimiterFlexible.create({
      data: {
        key: `pin_member:${triggerKey}`,
        points: 5,
        expire: new Date(now + 900_000),
      },
    });

    const res = await checkLockout("pin_member", triggerKey);
    expect(res.allowed).toBe(false);
    expect(blocks.size).toBe(5000);
    expect(blocks.has("pin_member:expired-entry")).toBe(false);
    expect(blocks.has(`pin_member:${triggerKey}`)).toBe(true);

    // Adding one more live entry when no expired entries remain evicts the oldest live entry
    const triggerKey2 = `overflow-2-${now}`;
    await prisma.rateLimiterFlexible.create({
      data: {
        key: `pin_member:${triggerKey2}`,
        points: 5,
        expire: new Date(now + 900_000),
      },
    });
    await checkLockout("pin_member", triggerKey2);
    expect(blocks.size).toBe(5000);
    expect(blocks.has("pin_member:oldest-live")).toBe(false);
    expect(blocks.has(`pin_member:${triggerKey2}`)).toBe(true);
  });

  it("rolls over expired windows", async () => {
    const key = `rollover-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: { key: `feedback_ip:${key}`, points: 3, expire: new Date(Date.now() - 1000) },
    });
    const afterExpiry = await consumeRateLimit("feedback_ip", key);
    expect(afterExpiry.allowed).toBe(true);
    if (afterExpiry.allowed) {
      expect(afterExpiry.remaining).toBe(2);
    }
  });

  it("throttles opportunistic pruning to once per hour", async () => {
    const expiredKey = `expired-${Date.now()}`;
    await prisma.rateLimiterFlexible.create({
      data: { key: expiredKey, points: 1, expire: new Date(Date.now() - 2 * 3600_000) },
    });
    const deleteSpy = vi.spyOn(prisma.rateLimiterFlexible, "deleteMany");
    const getPruneCalls = () =>
      deleteSpy.mock.calls.filter(([arg]) => {
        const where = (arg as { where?: { key?: unknown; expire?: { lt?: unknown } } } | undefined)
          ?.where;
        return where !== undefined && !("key" in where) && where.expire?.lt instanceof Date;
      });

    await consumeRateLimit("feedback_ip", `prune-a-${Date.now()}`);
    await new Promise((r) => setTimeout(r, 50));
    expect(await prisma.rateLimiterFlexible.findUnique({ where: { key: expiredKey } })).toBeNull();
    expect(getPruneCalls()).toHaveLength(1);

    // Second call within 1 hour must skip pruning
    await consumeRateLimit("feedback_ip", `prune-b-${Date.now()}`);
    await new Promise((r) => setTimeout(r, 50));
    expect(getPruneCalls()).toHaveLength(1);
  });

  it("handles concurrent boundary requests atomically", async () => {
    const key = `concurrent-${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 6 }, () => consumeRateLimit("feedback_ip", key))
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    expect(results.filter((r) => !r.allowed)).toHaveLength(3);
  });

  it("does not emit an unhandled rejection when next/server import rejects during opportunistic prune", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      vi.resetModules();
      vi.doMock("next/server", () => {
        throw new Error("next/server unavailable");
      });
      (
        globalThis as unknown as { __beQuizRateLimitPrunedAt__: number }
      ).__beQuizRateLimitPrunedAt__ = 0;

      const { consumeRateLimit: freshConsumeRateLimit } = await import("@/lib/rateLimit");
      const res = await freshConsumeRateLimit("feedback_ip", `reject-after-${Date.now()}`);
      expect(res.allowed).toBe(true);
      await new Promise((r) => setTimeout(r, 25));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
      vi.doUnmock("next/server");
      vi.resetModules();
    }
  });
});
