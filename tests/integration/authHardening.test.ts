import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import type { Role } from "@prisma/client";

const { mockCookieStore, mockState, redirectSentinel, notFoundSentinel } = vi.hoisted(() => {
  const state = {
    cookies: new Map<string, string>(),
    headers: new Headers(),
  };

  const cookieStore = {
    get: vi.fn((name: string) => {
      const value = state.cookies.get(name);
      return value !== undefined ? { name, value } : undefined;
    }),
    set: vi.fn((name: string, value: string) => {
      state.cookies.set(name, value);
    }),
  };

  return {
    mockCookieStore: cookieStore,
    mockState: state,
    redirectSentinel: (url: string): never => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    },
    notFoundSentinel: (): never => {
      throw new Error("NEXT_NOT_FOUND");
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(() => Promise.resolve(mockCookieStore)),
  headers: vi.fn(() => Promise.resolve(mockState.headers)),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => redirectSentinel(url)),
  notFound: vi.fn(() => notFoundSentinel()),
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    refresh: vi.fn(),
  })),
}));

import { prisma } from "@/lib/db";
import { hashPin, hashToken } from "@/lib/crypto";
import { createSession, SESSION_COOKIE_NAME, verifyMemberPin } from "@/lib/auth";
import { getLoginMembers } from "@/services/memberService";
import { createQuiz } from "@/services/quizService";
import {
  loginWithPinAction,
  setupInitialPinAction,
  adminResetMemberPinAction,
} from "@/actions/authActions";
import { GET as joinGet } from "@/app/auth/join/route";
import { LoginPinClient } from "@/components/LoginPinClient";
import { SetPinClient } from "@/components/SetPinClient";
import QuizzesPage from "@/app/quizzes/page";
import QuizDetailPage from "@/app/quizzes/[id]/page";
import NewQuizPage from "@/app/quizzes/new/page";
import EditQuizPage from "@/app/quizzes/[id]/edit/page";
import AdminLayout from "@/app/admin/layout";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

describe("Auth Hardening & PIN Abuse Protection", () => {
  const createdMemberIds: string[] = [];
  const createdQuizIds: string[] = [];

  async function createTestMember(opts: { name: string; role?: Role; pin?: string | null }) {
    const member = await prisma.member.create({
      data: {
        name: opts.name,
        role: opts.role ?? "USER",
        pinHash: opts.pin ? await hashPin(opts.pin) : null,
      },
    });
    createdMemberIds.push(member.id);
    return member;
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    mockState.cookies.clear();
    mockState.headers = new Headers({ "x-forwarded-for": "198.51.100.7" });
    await resetRateLimitersForTest();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (createdQuizIds.length > 0) {
      await prisma.quiz.deleteMany({ where: { id: { in: createdQuizIds } } });
    }
    if (createdMemberIds.length > 0) {
      await prisma.member.deleteMany({ where: { id: { in: createdMemberIds } } });
    }
    await resetRateLimitersForTest();
  });

  describe("loginWithPinAction brute-force cooldowns", () => {
    it("triggers 15m cooldown on 5th invalid attempt for a member without leaking role or existence", async () => {
      const admin = await createTestMember({
        name: `BruteAdmin-${Date.now()}`,
        role: "ADMIN",
        pin: "4821",
      });

      for (let i = 0; i < 4; i++) {
        const res = await loginWithPinAction(admin.id, "0000");
        expect(res.success).toBe(false);
        expect(res.error).toBe("Ongeldige PIN. Probeer opnieuw.");
      }

      const fifth = await loginWithPinAction(admin.id, "0000");
      expect(fifth.success).toBe(false);
      expect(fifth.error).toMatch(/Te veel mislukte pogingen.*15 minuten/i);
      expect(fifth.error).not.toMatch(/admin/i);

      // Even the correct PIN is blocked during cooldown
      const blockedValid = await loginWithPinAction(admin.id, "4821");
      expect(blockedValid.success).toBe(false);
      expect(blockedValid.error).toMatch(/Te veel mislukte pogingen/i);
      expect(mockCookieStore.set).not.toHaveBeenCalled();

      // Non-existent member ID uses the exact same generic error and never leaks existence
      const unknown = await loginWithPinAction(`missing-${Date.now()}`, "0000");
      expect(unknown.success).toBe(false);
      expect(unknown.error).toBe("Ongeldige PIN. Probeer opnieuw.");
    });

    it("resets pin_member on valid login without resetting pin_ip", async () => {
      const memberA = await createTestMember({
        name: `ResetA-${Date.now()}`,
        role: "USER",
        pin: "1234",
      });
      const memberB = await createTestMember({
        name: `ResetB-${Date.now()}`,
        role: "USER",
        pin: "5678",
      });

      // 4 invalid attempts on memberA, then valid PIN resets memberA's counter
      for (let i = 0; i < 4; i++) {
        await loginWithPinAction(memberA.id, "0000");
      }
      const validA = await loginWithPinAction(memberA.id, "1234");
      expect(validA.success).toBe(true);

      // memberA should get 4 fresh invalid attempts before locking out on the 5th
      for (let i = 0; i < 4; i++) {
        const res = await loginWithPinAction(memberA.id, "0000");
        expect(res.success).toBe(false);
        expect(res.error).toBe("Ongeldige PIN. Probeer opnieuw.");
      }

      // Meanwhile, IP accumulated 4 + 4 = 8 failures; 7 more across memberB hits 15 IP failures
      for (let i = 0; i < 6; i++) {
        const res = await loginWithPinAction(memberB.id, "0000");
        expect(res.success).toBe(false);
      }
      // 15th IP failure triggers IP cooldown even on memberB (who only has 7 member fails? wait: 4+4+6=14, 15th triggers!)
      const fifteenthIp = await loginWithPinAction(memberB.id, "0000");
      expect(fifteenthIp.success).toBe(false);
      expect(fifteenthIp.error).toMatch(/Te veel mislukte pogingen.*15 minuten/i);
    });

    it("triggers IP block on 15th invalid attempt across different members for a known IP", async () => {
      const members = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          createTestMember({
            name: `IpSpray-${idx}-${Date.now()}`,
            role: "USER",
            pin: "2468",
          })
        )
      );

      for (let i = 0; i < 14; i++) {
        const target = members[i % members.length];
        const res = await loginWithPinAction(target.id, "9999");
        expect(res.success).toBe(false);
        expect(res.error).toBe("Ongeldige PIN. Probeer opnieuw.");
      }

      const fifteenth = await loginWithPinAction(members[0].id, "9999");
      expect(fifteenth.success).toBe(false);
      expect(fifteenth.error).toMatch(/Te veel mislukte pogingen.*15 minuten/i);

      // A fresh member from the same IP is also blocked
      const fresh = await createTestMember({
        name: `IpSprayFresh-${Date.now()}`,
        role: "USER",
        pin: "1111",
      });
      const blockedFresh = await loginWithPinAction(fresh.id, "1111");
      expect(blockedFresh.success).toBe(false);
      expect(blockedFresh.error).toMatch(/Te veel mislukte pogingen/i);
    });

    it("blocks unidentified-ip at the 30th failure", async () => {
      mockState.headers = new Headers(); // No IP headers -> UNIDENTIFIED_IP
      const members = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          createTestMember({
            name: `UnidIp-${idx}-${Date.now()}`,
            role: "USER",
            pin: "3579",
          })
        )
      );

      for (let i = 0; i < 29; i++) {
        const target = members[i % members.length];
        const res = await loginWithPinAction(target.id, "0000");
        expect(res.success).toBe(false);
        expect(res.error).toBe("Ongeldige PIN. Probeer opnieuw.");
      }

      const thirtieth = await loginWithPinAction(members[0].id, "0000");
      expect(thirtieth.success).toBe(false);
      expect(thirtieth.error).toMatch(/Te veel mislukte pogingen.*15 minuten/i);
    });

    it("transparently upgrades legacy SHA-256 hash on loginWithPinAction and preserves scrypt on wrong PIN", async () => {
      const legacyMember = await prisma.member.create({
        data: {
          name: `LegacyAction-${Date.now()}`,
          role: "USER",
          pinHash: hashToken("4821"),
        },
      });
      createdMemberIds.push(legacyMember.id);

      const firstLogin = await loginWithPinAction(legacyMember.id, "4821");
      expect(firstLogin).toEqual({ success: true });

      const afterFirst = await prisma.member.findUnique({ where: { id: legacyMember.id } });
      expect(afterFirst?.pinHash).toMatch(/^scrypt\$v1\$16384\$8\$1\$/);

      const secondLogin = await loginWithPinAction(legacyMember.id, "4821");
      expect(secondLogin).toEqual({ success: true });

      const wrongLogin = await loginWithPinAction(legacyMember.id, "9999");
      expect(wrongLogin).toEqual({ success: false, error: "Ongeldige PIN. Probeer opnieuw." });

      const afterWrong = await prisma.member.findUnique({ where: { id: legacyMember.id } });
      expect(afterWrong?.pinHash).toBe(afterFirst?.pinHash);
    });

    it("rotates PIN_PEPPER cleanly using PIN_PEPPER_PREVIOUS during loginWithPinAction", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("PIN_PEPPER", "prod-pepper-alpha-1234567890");
      const member = await createTestMember({
        name: `RotatePepper-${Date.now()}`,
        role: "USER",
        pin: "3141",
      });

      vi.stubEnv("PIN_PEPPER", "prod-pepper-bravo-0987654321");
      vi.stubEnv("PIN_PEPPER_PREVIOUS", "prod-pepper-alpha-1234567890");

      const rotatedLogin = await loginWithPinAction(member.id, "3141");
      expect(rotatedLogin).toEqual({ success: true });

      const upgraded = await prisma.member.findUnique({ where: { id: member.id } });
      expect(upgraded?.pinHash).not.toBe(member.pinHash);

      vi.stubEnv("PIN_PEPPER_PREVIOUS", "");
      const postRotationLogin = await loginWithPinAction(member.id, "3141");
      expect(postRotationLogin).toEqual({ success: true });
    });

    it("fails closed in production when PIN_PEPPER is missing on loginWithPinAction and setupInitialPinAction", async () => {
      const hasPinMember = await createTestMember({
        name: `FailClosedLogin-${Date.now()}`,
        role: "USER",
        pin: "2468",
      });
      const noPinMember = await createTestMember({
        name: `FailClosedSetup-${Date.now()}`,
        role: "USER",
        pin: null,
      });
      const { token } = await createSession(noPinMember.id);

      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("PIN_PEPPER", "");

      const loginRes = await loginWithPinAction(hasPinMember.id, "2468");
      expect(loginRes.success).toBe(false);
      expect(loginRes.error).toContain("PIN_PEPPER");
      expect(mockCookieStore.set).not.toHaveBeenCalled();

      mockState.cookies.set(SESSION_COOKIE_NAME, token);
      const setupRes = await setupInitialPinAction("2468");
      expect(setupRes.success).toBe(false);
      expect(setupRes.error).toContain("PIN_PEPPER");

      const refreshedNoPin = await prisma.member.findUnique({ where: { id: noPinMember.id } });
      expect(refreshedNoPin?.pinHash).toBeNull();
    });
  });

  describe("setupInitialPinAction invite-bound PIN setup", () => {
    it("fails with 'Niet ingelogd.' when unauthenticated", async () => {
      const res = await setupInitialPinAction("4821");
      expect(res).toEqual({ success: false, error: "Niet ingelogd." });
    });

    it("fails with 'PIN is al ingesteld.' when authenticated member already has a PIN", async () => {
      const member = await createTestMember({
        name: `HasPin-${Date.now()}`,
        role: "USER",
        pin: "1234",
      });
      const { token } = await createSession(member.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, token);

      const res = await setupInitialPinAction("9999");
      expect(res).toEqual({ success: false, error: "PIN is al ingesteld." });

      const refreshed = await prisma.member.findUnique({ where: { id: member.id } });
      expect(refreshed?.pinHash).toBe(member.pinHash);
      expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/);
      expect(await verifyMemberPin(member.id, "1234")).toBe(true);
    });

    it("succeeds when authenticated member has pinHash === null and sets PIN", async () => {
      const member = await createTestMember({
        name: `NeedsPin-${Date.now()}`,
        role: "USER",
        pin: null,
      });
      const { token } = await createSession(member.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, token);

      const res = await setupInitialPinAction("4821");
      expect(res).toEqual({ success: true });

      const refreshed = await prisma.member.findUnique({ where: { id: member.id } });
      expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/);
      expect(await verifyMemberPin(member.id, "4821")).toBe(true);
      expect(await verifyMemberPin(member.id, "0000")).toBe(false);
    });

    it("succeeds for a GUEST member with pinHash === null: sets PIN and allows loginWithPinAction to issue login cookie", async () => {
      const guest = await createTestMember({
        name: `GuestNeedsPin-${Date.now()}`,
        role: "GUEST",
        pin: null,
      });
      const { token } = await createSession(guest.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, token);

      const setupRes = await setupInitialPinAction("4821");
      expect(setupRes).toEqual({ success: true });

      const refreshed = await prisma.member.findUnique({ where: { id: guest.id } });
      expect(refreshed?.pinHash).toMatch(/^scrypt\$v1\$/);
      expect(await verifyMemberPin(guest.id, "4821")).toBe(true);
      expect(await verifyMemberPin(guest.id, "0000")).toBe(false);

      mockCookieStore.set.mockClear();
      mockState.cookies.clear();

      const loginRes = await loginWithPinAction(guest.id, "4821");
      expect(loginRes).toEqual({ success: true });
      expect(mockCookieStore.set).toHaveBeenCalledWith(
        SESSION_COOKIE_NAME,
        expect.any(String),
        expect.objectContaining({
          httpOnly: true,
          path: "/",
        })
      );
      expect(mockState.cookies.get(SESSION_COOKIE_NAME)).toBeTruthy();
    });
  });

  describe("/auth/join/route.ts hardening", () => {
    it("rejects 'admin-marc-login' when NODE_ENV !== 'development' (test and production)", async () => {
      const admin = await createTestMember({
        name: `DevMasterTarget-${Date.now()}`,
        role: "ADMIN",
        pin: null,
      });
      await prisma.invite.create({
        data: {
          memberId: admin.id,
          tokenHash: hashToken("admin-marc-login"),
          usedAt: null,
        },
      });

      vi.stubEnv("NODE_ENV", "test");
      const reqTest = new NextRequest("http://localhost:3000/auth/join?token=admin-marc-login");
      const resTest = await joinGet(reqTest);
      expect(resTest.status).toBe(307);
      expect(resTest.headers.get("location")).toContain("/auth/login?error=invalid_token");

      vi.stubEnv("NODE_ENV", "production");
      const reqProd = new NextRequest("http://localhost:3000/auth/join?token=admin-marc-login");
      const resProd = await joinGet(reqProd);
      expect(resProd.status).toBe(307);
      expect(resProd.headers.get("location")).toContain("/auth/login?error=invalid_token");
    });

    it("redirects pinHash === null invite redemption to /auth/set-pin and pinHash !== null to /quizzes", async () => {
      const newMember = await createTestMember({
        name: `JoinNoPin-${Date.now()}`,
        role: "USER",
        pin: null,
      });
      const tokenNoPin = `join-nopin-${Date.now()}-${crypto.randomUUID()}`;
      await prisma.invite.create({
        data: {
          memberId: newMember.id,
          tokenHash: hashToken(tokenNoPin),
        },
      });

      const resNoPin = await joinGet(
        new NextRequest(`http://localhost:3000/auth/join?token=${tokenNoPin}`)
      );
      expect(resNoPin.status).toBe(307);
      expect(new URL(resNoPin.headers.get("location")!).pathname).toBe("/auth/set-pin");
      expect(resNoPin.cookies.get(SESSION_COOKIE_NAME)?.value).toBeTruthy();

      const existingMember = await createTestMember({
        name: `JoinHasPin-${Date.now()}`,
        role: "USER",
        pin: "7777",
      });
      const tokenHasPin = `join-haspin-${Date.now()}-${crypto.randomUUID()}`;
      await prisma.invite.create({
        data: {
          memberId: existingMember.id,
          tokenHash: hashToken(tokenHasPin),
        },
      });

      const resHasPin = await joinGet(
        new NextRequest(`http://localhost:3000/auth/join?token=${tokenHasPin}`)
      );
      expect(resHasPin.status).toBe(307);
      expect(new URL(resHasPin.headers.get("location")!).pathname).toBe("/quizzes");
    });
  });

  describe("adminResetMemberPinAction session revocation & reset invite", () => {
    it("requires ADMIN, revokes all active sessions, clears pinHash, and issues single-use resetUrl", async () => {
      const admin = await createTestMember({
        name: `ResetterAdmin-${Date.now()}`,
        role: "ADMIN",
        pin: "1111",
      });
      const target = await createTestMember({
        name: `ResetTarget-${Date.now()}`,
        role: "USER",
        pin: "2222",
      });

      // Unauthenticated / non-admin check
      const nonAdminSession = await createSession(target.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, nonAdminSession.token);
      const denied = await adminResetMemberPinAction(target.id);
      expect(denied).toEqual({ success: false, error: "Niet geautoriseerd." });

      // Trigger a stale pin_member cooldown on target before reset
      mockState.headers = new Headers({ "x-forwarded-for": "198.51.100.99" });
      for (let i = 0; i < 5; i++) {
        await loginWithPinAction(target.id, "0000");
      }
      const lockedAttempt = await loginWithPinAction(target.id, "2222");
      expect(lockedAttempt.success).toBe(false);
      expect(lockedAttempt.error).toMatch(/Te veel mislukte pogingen/i);

      // Create multiple active sessions for target
      const targetSess1 = await createSession(target.id);
      const targetSess2 = await createSession(target.id);

      // Execute reset as admin
      const adminSession = await createSession(admin.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, adminSession.token);
      mockState.headers = new Headers({
        host: "quiz.example.com",
        "x-forwarded-proto": "https",
        "x-forwarded-for": "198.51.100.99",
      });

      const res = await adminResetMemberPinAction(target.id);
      expect(res.success).toBe(true);
      expect(res.resetUrl).toMatch(/^https:\/\/quiz\.example\.com\/auth\/join\?token=.+/);

      // All active sessions for target must be deleted
      const remainingSessions = await prisma.session.findMany({ where: { memberId: target.id } });
      expect(remainingSessions).toHaveLength(0);
      expect(
        await prisma.session.findUnique({ where: { tokenHash: hashToken(targetSess1.token) } })
      ).toBeNull();
      expect(
        await prisma.session.findUnique({ where: { tokenHash: hashToken(targetSess2.token) } })
      ).toBeNull();

      // pinHash cleared
      const refreshedTarget = await prisma.member.findUnique({ where: { id: target.id } });
      expect(refreshedTarget?.pinHash).toBeNull();

      // Reset URL redeems once and redirects to /auth/set-pin
      const redeemRes1 = await joinGet(new NextRequest(res.resetUrl!));
      expect(redeemRes1.status).toBe(307);
      expect(new URL(redeemRes1.headers.get("location")!).pathname).toBe("/auth/set-pin");

      // Second redemption of the same reset URL is rejected
      const redeemRes2 = await joinGet(new NextRequest(res.resetUrl!));
      expect(redeemRes2.status).toBe(307);
      expect(redeemRes2.headers.get("location")).toContain("/auth/login?error=invalid_token");

      // Completing /auth/set-pin via setupInitialPinAction works with the redeemed session
      // and clears the stale pin_member cooldown so logging in with the new PIN succeeds immediately
      const newSessionCookie = redeemRes1.cookies.get(SESSION_COOKIE_NAME)?.value;
      expect(newSessionCookie).toBeTruthy();
      mockState.cookies.set(SESSION_COOKIE_NAME, newSessionCookie!);
      const setupRes = await setupInitialPinAction("4321");
      expect(setupRes).toEqual({ success: true });
      const updated = await prisma.member.findUnique({ where: { id: target.id } });
      expect(updated?.pinHash).toMatch(/^scrypt\$v1\$/);
      expect(await verifyMemberPin(target.id, "4321")).toBe(true);
      expect(await verifyMemberPin(target.id, "0000")).toBe(false);

      const loginRes = await loginWithPinAction(target.id, "4321");
      expect(loginRes).toEqual({ success: true });
    });
  });

  describe("getLoginMembers() & /auth/login UI hardening", () => {
    it("getLoginMembers returns { id, name, hasPin } without role", async () => {
      const admin = await createTestMember({
        name: `LoginLoaderAdmin-${Date.now()}`,
        role: "ADMIN",
        pin: "1234",
      });
      const pending = await createTestMember({
        name: `LoginLoaderPending-${Date.now()}`,
        role: "USER",
        pin: null,
      });

      const list = await getLoginMembers();
      const adminRow = list.find((m) => m.id === admin.id);
      const pendingRow = list.find((m) => m.id === pending.id);

      expect(adminRow).toEqual({ id: admin.id, name: admin.name, hasPin: true });
      expect(pendingRow).toEqual({ id: pending.id, name: pending.name, hasPin: false });
      expect("role" in adminRow!).toBe(false);
      expect("role" in pendingRow!).toBe(false);
    });

    it("LoginPinClient shows 'Wacht op uitnodigingslink' without PIN input when hasPin is false (listed and pre-selected)", () => {
      const listedHtml = renderToStaticMarkup(
        React.createElement(LoginPinClient, {
          members: [
            { id: "m-pin", name: "Alice", hasPin: true },
            { id: "m-no-pin", name: "Bob", hasPin: false },
          ],
        })
      );
      expect(listedHtml).toContain("Wacht op uitnodigingslink");
      expect(listedHtml).not.toContain("Nieuw (kies PIN)");
      expect(listedHtml).not.toContain('type="password"');

      const preselectedHtml = renderToStaticMarkup(
        React.createElement(LoginPinClient, {
          members: [{ id: "m-no-pin", name: "Bob", hasPin: false }],
          initialSelectedMemberId: "m-no-pin",
        })
      );
      expect(preselectedHtml).toContain("Bob");
      expect(preselectedHtml).not.toContain('type="password"');
      expect(preselectedHtml).not.toContain("Kies een 4-cijferige PIN");
      expect(preselectedHtml).toContain("uitnodigingslink");
    });

    it("SetPinClient renders PIN and confirmation inputs", () => {
      const html = renderToStaticMarkup(React.createElement(SetPinClient, { memberName: "Laura" }));
      expect(html).toContain("Laura");
      expect(html).toContain("Bevestig je 4-cijferige PIN");
      expect(html.match(/type="password"/g)).toHaveLength(2);
    });
  });

  describe("Authenticated app entry points redirect pinHash === null to /auth/set-pin", () => {
    it("redirects /quizzes, /quizzes/[id], /quizzes/new, /quizzes/[id]/edit, and /admin/layout.tsx to /auth/set-pin (checking !pinHash before role !== ADMIN)", async () => {
      const adminCreator = await createTestMember({
        name: `QuizCreator-${Date.now()}`,
        role: "ADMIN",
        pin: "1111",
      });
      const quiz = await createQuiz(
        {
          title: `Redirect Guard Quiz ${Date.now()}`,
          startsAt: new Date(Date.now() + 86_400_000),
          location: "Gent",
          maxTeamSize: 4,
        },
        adminCreator.id
      );
      createdQuizIds.push(quiz.id);

      // Test with a USER who has pinHash === null (verifies !pinHash runs BEFORE role !== "ADMIN")
      const pendingUser = await createTestMember({
        name: `PendingUser-${Date.now()}`,
        role: "USER",
        pin: null,
      });
      const userSess = await createSession(pendingUser.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, userSess.token);

      await expect(QuizzesPage()).rejects.toThrow("NEXT_REDIRECT:/auth/set-pin");
      await expect(QuizDetailPage({ params: Promise.resolve({ id: quiz.id }) })).rejects.toThrow(
        "NEXT_REDIRECT:/auth/set-pin"
      );
      await expect(NewQuizPage()).rejects.toThrow("NEXT_REDIRECT:/auth/set-pin");
      await expect(EditQuizPage({ params: Promise.resolve({ id: quiz.id }) })).rejects.toThrow(
        "NEXT_REDIRECT:/auth/set-pin"
      );
      await expect(
        AdminLayout({ children: React.createElement("div", null, "Admin") })
      ).rejects.toThrow("NEXT_REDIRECT:/auth/set-pin");

      // Also test with an ADMIN who has pinHash === null
      const pendingAdmin = await createTestMember({
        name: `PendingAdmin-${Date.now()}`,
        role: "ADMIN",
        pin: null,
      });
      const adminSess = await createSession(pendingAdmin.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, adminSess.token);

      await expect(EditQuizPage({ params: Promise.resolve({ id: quiz.id }) })).rejects.toThrow(
        "NEXT_REDIRECT:/auth/set-pin"
      );
      await expect(
        AdminLayout({ children: React.createElement("div", null, "Admin") })
      ).rejects.toThrow("NEXT_REDIRECT:/auth/set-pin");
    });

    it("NewQuizPage renders read-only guest guard when session member has role GUEST and pinHash !== null, while !pinHash still redirects to /auth/set-pin", async () => {
      const pendingGuest = await createTestMember({
        name: `PendingGuestNewQuiz-${Date.now()}`,
        role: "GUEST",
        pin: null,
      });
      const pendingSess = await createSession(pendingGuest.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, pendingSess.token);

      await expect(NewQuizPage()).rejects.toThrow("NEXT_REDIRECT:/auth/set-pin");

      const activeGuest = await createTestMember({
        name: `ActiveGuestNewQuiz-${Date.now()}`,
        role: "GUEST",
        pin: "4821",
      });
      const activeSess = await createSession(activeGuest.id);
      mockState.cookies.set(SESSION_COOKIE_NAME, activeSess.token);

      const element = await NewQuizPage();
      const html = renderToStaticMarkup(element);

      expect(html).toContain("Alleen-lezen gastmodus");
      expect(html).toContain("Terug naar overzicht");
      expect(html).toContain('href="/quizzes"');
      expect(html).not.toContain("Quiz Aanmaken");
      expect(html).not.toContain("Quiz Titel");
    });
  });
});
