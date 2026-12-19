import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "fs/promises";
import path from "path";
import type { Role } from "@prisma/client";

const mockState = vi.hoisted(() => ({
  headers: new Headers(),
  sessionMember: null as { id: string; name: string; role: Role } | null,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => Promise.resolve(mockState.headers)),
}));

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/quizzes"),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getSessionMember: vi.fn(() => Promise.resolve(mockState.sessionMember)),
  };
});

import { prisma } from "@/lib/db";
import { submitFeedbackAction } from "@/actions/feedbackActions";
import { createQuizAction } from "@/actions/quizActions";
import { addGuestAction } from "@/actions/guestActions";
import { createQuiz } from "@/services/quizService";
import { addGuestRsvp } from "@/services/rsvpService";
import { saveUploadedFeedbackImage, deleteFeedbackImage } from "@/lib/feedbackStorage";
import type { AllowedImageMimeType } from "@/lib/imageValidation";
import { FeedbackWidget } from "@/components/FeedbackWidget";
import { POST as uploadFlyerPost } from "@/app/api/quizzes/upload-flyer/route";
import { POST as extractFlyerPost } from "@/app/api/quizzes/extract/route";
import * as storage from "@/lib/storage";
import * as visionService from "@/services/visionService";
import { NextRequest } from "next/server";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

function makeJpegBuffer(size = 16): Buffer {
  const buf = Buffer.alloc(Math.max(size, 4));
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  return buf;
}

function buildFeedbackFormData(opts: {
  message: string;
  pageUrl?: string;
  userAgent?: string;
  file?: File;
}): FormData {
  const formData = new FormData();
  formData.append("message", opts.message);
  formData.append("category", "BUG");
  formData.append("pageUrl", opts.pageUrl ?? "/auth/login");
  if (opts.userAgent !== undefined) {
    formData.append("userAgent", opts.userAgent);
  }
  if (opts.file) {
    formData.append("screenshot", opts.file);
  }
  return formData;
}

describe("Anti-Abuse Quotas — Part 1: Tiered Feedback & Magic-Byte Validation", () => {
  const createdFeedbackIds: string[] = [];
  const createdMemberIds: string[] = [];

  async function cleanupCreatedFeedbacksAndFiles() {
    if (createdFeedbackIds.length > 0) {
      const rows = await prisma.feedback.findMany({
        where: { id: { in: createdFeedbackIds } },
        select: { id: true, screenshot: true },
      });
      for (const row of rows) {
        if (row.screenshot) {
          await deleteFeedbackImage(row.screenshot);
        }
      }
      await prisma.feedback.deleteMany({
        where: { id: { in: createdFeedbackIds } },
      });
      createdFeedbackIds.length = 0;
    }
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    mockState.headers = new Headers({ "x-forwarded-for": "203.0.113.10" });
    mockState.sessionMember = null;
    await resetRateLimitersForTest();
  });

  afterEach(async () => {
    await cleanupCreatedFeedbacksAndFiles();
  });

  afterAll(async () => {
    await cleanupCreatedFeedbacksAndFiles();
    if (createdMemberIds.length > 0) {
      await prisma.member.deleteMany({ where: { id: { in: createdMemberIds } } });
    }
    await resetRateLimitersForTest();
  });

  it("allows 3 unauthenticated feedbacks with <= 2 MB JPEG for a known IP and blocks the 4th", async () => {
    mockState.headers = new Headers({ "x-forwarded-for": "203.0.113.10" });
    const validJpeg = makeJpegBuffer(1024);

    for (let i = 0; i < 3; i++) {
      const file = new File([new Uint8Array(validJpeg)], `screen-${i}.jpg`, {
        type: "image/jpeg",
      });
      const res = await submitFeedbackAction(
        buildFeedbackFormData({ message: `Anoniem probleem ${i + 1}`, file })
      );
      if (res.feedbackId) createdFeedbackIds.push(res.feedbackId);
      expect(res.success).toBe(true);
      expect(res.feedbackId).toBeDefined();
    }

    const fourthFile = new File([new Uint8Array(validJpeg)], "screen-4.jpg", {
      type: "image/jpeg",
    });
    const fourth = await submitFeedbackAction(
      buildFeedbackFormData({ message: "Vierde poging moet blokkeren", file: fourthFile })
    );
    if (fourth.feedbackId) createdFeedbackIds.push(fourth.feedbackId);
    expect(fourth.success).toBe(false);
    expect(fourth.error).toMatch(/te veel/i);
  });

  it("allows 10 unauthenticated feedbacks for unidentified-ip and blocks the 11th", async () => {
    mockState.headers = new Headers();

    for (let i = 0; i < 10; i++) {
      const res = await submitFeedbackAction(
        buildFeedbackFormData({ message: `Unidentified feedback ${i + 1}` })
      );
      if (res.feedbackId) createdFeedbackIds.push(res.feedbackId);
      expect(res.success).toBe(true);
    }

    const eleventh = await submitFeedbackAction(
      buildFeedbackFormData({ message: "Elfde feedback moet blokkeren" })
    );
    if (eleventh.feedbackId) createdFeedbackIds.push(eleventh.feedbackId);
    expect(eleventh.success).toBe(false);
    expect(eleventh.error).toMatch(/te veel/i);
  });

  it("rejects screenshots > 2 MB for unauthenticated callers", async () => {
    mockState.headers = new Headers({ "x-forwarded-for": "203.0.113.11" });
    const oversizedJpeg = makeJpegBuffer(2 * 1024 * 1024 + 1);
    const file = new File([new Uint8Array(oversizedJpeg)], "big.jpg", {
      type: "image/jpeg",
    });

    const res = await submitFeedbackAction(
      buildFeedbackFormData({ message: "Te grote screenshot anoniem", file })
    );
    if (res.feedbackId) createdFeedbackIds.push(res.feedbackId);
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/2\s*MB/i);
  });

  it("allows authenticated members up to 15 feedbacks/hr with <= 5 MB screenshots and blocks the 16th", async () => {
    const member = await prisma.member.create({
      data: {
        name: `FeedbackMember-${Date.now()}`,
        role: "USER",
      },
    });
    createdMemberIds.push(member.id);
    mockState.sessionMember = { id: member.id, name: member.name, role: "USER" };

    // First submission with a 3 MB screenshot (> 2 MB, <= 5 MB) must succeed for authenticated member
    const mediumJpeg = makeJpegBuffer(3 * 1024 * 1024);
    const mediumFile = new File([new Uint8Array(mediumJpeg)], "medium.jpg", {
      type: "image/jpeg",
    });
    const first = await submitFeedbackAction(
      buildFeedbackFormData({ message: "Lid feedback 1 met 3MB bijlage", file: mediumFile })
    );
    if (first.feedbackId) createdFeedbackIds.push(first.feedbackId);
    expect(first.success).toBe(true);

    for (let i = 1; i < 15; i++) {
      const res = await submitFeedbackAction(
        buildFeedbackFormData({ message: `Lid feedback ${i + 1}` })
      );
      if (res.feedbackId) createdFeedbackIds.push(res.feedbackId);
      expect(res.success).toBe(true);
    }

    const sixteenth = await submitFeedbackAction(
      buildFeedbackFormData({ message: "Zestiende feedback moet blokkeren" })
    );
    if (sixteenth.feedbackId) createdFeedbackIds.push(sixteenth.feedbackId);
    expect(sixteenth.success).toBe(false);
    expect(sixteenth.error).toMatch(/te veel/i);
  });

  it("rejects spoofed image mime types via magic-byte detection and invalid feedbackStorage mimeType", async () => {
    const spoofedFile = new File([Buffer.from("not-an-image")], "fake.jpg", {
      type: "image/jpeg",
    });

    const actionRes = await submitFeedbackAction(
      buildFeedbackFormData({ message: "Spoofed image upload test", file: spoofedFile })
    );
    if (actionRes.feedbackId) createdFeedbackIds.push(actionRes.feedbackId);
    expect(actionRes.success).toBe(false);
    expect(actionRes.error).toMatch(/ongeldig afbeeldingsformaat/i);

    await expect(
      saveUploadedFeedbackImage(
        Buffer.from("not-an-image"),
        "image/svg+xml" as unknown as AllowedImageMimeType
      )
    ).rejects.toThrow();

    // Verify no orphan file was created for the rejected action call
    const uploadDir = path.join(process.cwd(), "public", "uploads", "feedback");
    const exists = await fs
      .access(uploadDir)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      const files = await fs.readdir(uploadDir);
      expect(files.some((name) => name.endsWith(".svg"))).toBe(false);
    }
  });

  it("rejects non-file string 'screenshot' in submitFeedbackAction without throwing", async () => {
    const formData = new FormData();
    formData.append("message", "Feedback met ongeldige string bijlage");
    formData.append("category", "BUG");
    formData.append("pageUrl", "/auth/login");
    formData.append("screenshot", "not-a-file");

    const res = await submitFeedbackAction(formData);
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/ongeldig bestand/i);
  });

  it("rejects message > 2000 chars and truncates pageUrl and userAgent to 500 chars", async () => {
    const tooLong = "a".repeat(2001);
    const rejected = await submitFeedbackAction(buildFeedbackFormData({ message: tooLong }));
    if (rejected.feedbackId) createdFeedbackIds.push(rejected.feedbackId);
    expect(rejected.success).toBe(false);
    expect(rejected.error).toMatch(/2000/);

    const longPageUrl = `/quizzes/${"x".repeat(600)}`;
    const longUserAgent = `Mozilla/5.0-${"y".repeat(600)}`;
    const accepted = await submitFeedbackAction(
      buildFeedbackFormData({
        message: "Geldig bericht met lange metadata",
        pageUrl: longPageUrl,
        userAgent: longUserAgent,
      })
    );
    expect(accepted.success).toBe(true);
    createdFeedbackIds.push(accepted.feedbackId!);

    const stored = await prisma.feedback.findUnique({
      where: { id: accepted.feedbackId! },
    });
    expect(stored?.pageUrl).toHaveLength(500);
    expect(stored?.userAgent).toHaveLength(500);
    expect(stored?.pageUrl).toBe(longPageUrl.slice(0, 500));
    expect(stored?.userAgent).toBe(longUserAgent.slice(0, 500));
  });

  it("renders FeedbackWidget with visitor fallback, member name, and disabled close/cancel buttons while submitting", () => {
    const anonHtml = renderToStaticMarkup(
      React.createElement(FeedbackWidget, { defaultOpen: true })
    );
    expect(anonHtml).toContain("Bezoeker (niet aangemeld)");
    expect(anonHtml).not.toContain("Aangemeld lid");

    const memberHtml = renderToStaticMarkup(
      React.createElement(FeedbackWidget, {
        defaultOpen: true,
        currentMemberName: "Marc",
      })
    );
    expect(memberHtml).toContain("Marc");
    expect(memberHtml).not.toContain("Bezoeker (niet aangemeld)");

    const submittingHtml = renderToStaticMarkup(
      React.createElement(FeedbackWidget, {
        defaultOpen: true,
        currentMemberName: "Marc",
        initialSubmitting: true,
      })
    );
    const closeButtonTag = /<button[^>]*aria-label="Sluiten"[^>]*>/.exec(submittingHtml)?.[0];
    expect(closeButtonTag).toBeDefined();
    expect(closeButtonTag).toContain("disabled");

    const cancelButtonMatch = /<button[^>]*>Annuleren<\/button>/.exec(submittingHtml)?.[0];
    expect(cancelButtonMatch).toBeDefined();
    expect(cancelButtonMatch).toContain("disabled");
  });
});

function buildFlyerRequest(url: string, file: File): NextRequest {
  const formData = new FormData();
  formData.append("file", file);
  return new NextRequest(url, {
    method: "POST",
    body: formData,
  });
}

describe("Anti-Abuse Quotas — Part 2: Quiz, Guest & Flyer Endpoint Quotas", () => {
  const createdQuizIds: string[] = [];
  const createdMemberIds: string[] = [];
  const originalEnv = { ...process.env };

  async function createTestMember(prefix: string, role: Role = "USER") {
    const member = await prisma.member.create({
      data: {
        name: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role,
      },
    });
    createdMemberIds.push(member.id);
    return member;
  }

  async function cleanupCreatedQuizzes() {
    if (createdQuizIds.length > 0) {
      await prisma.quiz.deleteMany({
        where: { id: { in: createdQuizIds } },
      });
      createdQuizIds.length = 0;
    }
  }

  beforeEach(async () => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.ENABLE_AI_VISION;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.AI_API_KEY;
    mockState.headers = new Headers({ "x-forwarded-for": "203.0.113.20" });
    mockState.sessionMember = null;
    await resetRateLimitersForTest();
  });

  afterEach(async () => {
    process.env = originalEnv;
    await cleanupCreatedQuizzes();
  });

  afterAll(async () => {
    await cleanupCreatedQuizzes();
    if (createdMemberIds.length > 0) {
      await prisma.quiz.deleteMany({ where: { createdById: { in: createdMemberIds } } });
      await prisma.member.deleteMany({ where: { id: { in: createdMemberIds } } });
      createdMemberIds.length = 0;
    }
    await resetRateLimitersForTest();
  });

  it("createQuizAction rejects unauthenticated calls, ignores spoofed _creatorId, and enforces 10/hr quiz_member quota", async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const unauthRes = await createQuizAction(
      {
        title: "Unauth Quiz",
        startsAt: futureDate,
        location: "Gent",
        maxTeamSize: 4,
      },
      "spoofed-member-id"
    );
    expect(unauthRes.success).toBe(false);
    expect(unauthRes.error).toBe("Niet ingelogd.");

    const member = await createTestMember("QuizCreator");
    const otherMember = await createTestMember("SpoofTarget");
    mockState.sessionMember = { id: member.id, name: member.name, role: "USER" };

    for (let i = 0; i < 10; i++) {
      const res = await createQuizAction(
        {
          title: `Quota Quiz ${i + 1}`,
          startsAt: futureDate,
          location: "Gent",
          maxTeamSize: 4,
        },
        otherMember.id
      );
      expect(res.success).toBe(true);
      expect(res.quizId).toBeDefined();
      if (res.quizId) createdQuizIds.push(res.quizId);

      if (i === 0 && res.quizId) {
        const stored = await prisma.quiz.findUnique({ where: { id: res.quizId } });
        expect(stored?.createdById).toBe(member.id);
        expect(stored?.createdById).not.toBe(otherMember.id);
      }
    }

    const eleventh = await createQuizAction({
      title: "Quota Quiz 11",
      startsAt: futureDate,
      location: "Gent",
      maxTeamSize: 4,
    });
    expect(eleventh.success).toBe(false);
    expect(eleventh.error).toMatch(/te veel/i);
  });

  it("createQuiz enforces maxOpenQuizzes cap for OPEN future quizzes", async () => {
    const member = await createTestMember("OpenCapCreator");
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const baselineOpenCount = await prisma.quiz.count({
      where: {
        status: "OPEN",
        startsAt: { gte: cutoff },
      },
    });
    const cap = baselineOpenCount + 2;

    const q1 = await createQuiz(
      {
        title: "Open Cap Quiz 1",
        startsAt: futureDate,
        location: "Gent",
        maxTeamSize: 4,
      },
      member.id,
      { maxOpenQuizzes: cap }
    );
    createdQuizIds.push(q1.id);

    const q2 = await createQuiz(
      {
        title: "Open Cap Quiz 2",
        startsAt: futureDate,
        location: "Gent",
        maxTeamSize: 4,
      },
      member.id,
      { maxOpenQuizzes: cap }
    );
    createdQuizIds.push(q2.id);

    await expect(
      createQuiz(
        {
          title: "Open Cap Quiz 3",
          startsAt: futureDate,
          location: "Gent",
          maxTeamSize: 4,
        },
        member.id,
        { maxOpenQuizzes: cap }
      )
    ).rejects.toThrow(/maximum|actieve quizzen/i);
  });

  it("addGuestAction enforces 15/hr guest_member quota across teams and rsvpService enforces 10 guests/team", async () => {
    const memberA = await createTestMember("GuestInviterA");
    const memberB = await createTestMember("GuestInviterB");
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const quizA = await createQuiz(
      { title: "Guest Quota Quiz A", startsAt: futureDate, location: "Gent", maxTeamSize: 4 },
      memberA.id
    );
    createdQuizIds.push(quizA.id);

    const quizB = await createQuiz(
      { title: "Guest Quota Quiz B", startsAt: futureDate, location: "Antwerpen", maxTeamSize: 4 },
      memberA.id
    );
    createdQuizIds.push(quizB.id);

    mockState.sessionMember = { id: memberA.id, name: memberA.name, role: "USER" };

    // 10 guests on Team A
    for (let i = 1; i <= 10; i++) {
      const res = await addGuestAction(quizA.team.id, `Gast A${i}`);
      expect(res.success).toBe(true);
    }

    // Team A now has 10 guests -> another member trying to add an 11th guest on Team A must fail via rsvpService cap
    await expect(addGuestRsvp(quizA.team.id, "Gast A11", memberB.id)).rejects.toThrow(
      /10|maximaal/i
    );

    // 5 more guests on Team B (total 15 for memberA)
    for (let i = 1; i <= 5; i++) {
      const res = await addGuestAction(quizB.team.id, `Gast B${i}`);
      expect(res.success).toBe(true);
    }

    // 16th call for memberA on Team B triggers 15/hr guest_member rate limit
    const sixteenth = await addGuestAction(quizB.team.id, "Gast B6");
    expect(sixteenth.success).toBe(false);
    if (!sixteenth.success) {
      expect(sixteenth.error).toMatch(/te veel/i);
    }
  });

  it("POST /api/quizzes/upload-flyer and /api/quizzes/extract require 401 auth before 501 capability check", async () => {
    mockState.sessionMember = null;
    delete process.env.ENABLE_AI_VISION;

    const validJpeg = makeJpegBuffer(64);
    const file1 = new File([new Uint8Array(validJpeg)], "flyer.jpg", { type: "image/jpeg" });
    const file2 = new File([new Uint8Array(validJpeg)], "flyer.jpg", { type: "image/jpeg" });

    const uploadRes = await uploadFlyerPost(
      buildFlyerRequest("http://localhost:3000/api/quizzes/upload-flyer", file1)
    );
    expect(uploadRes.status).toBe(401);

    const extractRes = await extractFlyerPost(
      buildFlyerRequest("http://localhost:3000/api/quizzes/extract", file2)
    );
    expect(extractRes.status).toBe(401);

    const member = await createTestMember("FlyerCapMember");
    mockState.sessionMember = { id: member.id, name: member.name, role: "USER" };

    const file3 = new File([new Uint8Array(validJpeg)], "flyer.jpg", { type: "image/jpeg" });
    const extractDisabledRes = await extractFlyerPost(
      buildFlyerRequest("http://localhost:3000/api/quizzes/extract", file3)
    );
    expect(extractDisabledRes.status).toBe(501);
  });

  it("rejects spoofed image mime types with 400 on both flyer endpoints", async () => {
    const member = await createTestMember("FlyerMimeMember");
    mockState.sessionMember = { id: member.id, name: member.name, role: "USER" };
    process.env.ENABLE_AI_VISION = "true";
    process.env.GEMINI_API_KEY = "ci-test-vision-key";

    const saveSpy = vi.spyOn(storage, "saveUploadedFlyer").mockResolvedValue("/uploads/mock.jpg");
    const extractSpy = vi.spyOn(visionService, "extractQuizDetailsFromImage").mockResolvedValue({
      isValid: true,
      missingFields: [],
      data: { title: "Mock Quiz" },
    });

    const spoofed1 = new File([Buffer.from("not-an-image")], "fake.jpg", {
      type: "image/jpeg",
    });
    const spoofed2 = new File([Buffer.from("not-an-image")], "fake.jpg", {
      type: "image/jpeg",
    });

    const uploadRes = await uploadFlyerPost(
      buildFlyerRequest("http://localhost:3000/api/quizzes/upload-flyer", spoofed1)
    );
    expect(uploadRes.status).toBe(400);

    const extractRes = await extractFlyerPost(
      buildFlyerRequest("http://localhost:3000/api/quizzes/extract", spoofed2)
    );
    expect(extractRes.status).toBe(400);

    expect(saveSpy).not.toHaveBeenCalled();
    expect(extractSpy).not.toHaveBeenCalled();
  });

  it("rejects non-file string 'file' fields with 400 on both flyer endpoints", async () => {
    const member = await createTestMember("FlyerNonFileMember");
    mockState.sessionMember = { id: member.id, name: member.name, role: "USER" };
    process.env.ENABLE_AI_VISION = "true";
    process.env.GEMINI_API_KEY = "ci-test-vision-key";

    const buildStringFileReq = (url: string) => {
      const formData = new FormData();
      formData.append("file", "not-a-file");
      return new NextRequest(url, {
        method: "POST",
        body: formData,
      });
    };

    const uploadRes = await uploadFlyerPost(
      buildStringFileReq("http://localhost:3000/api/quizzes/upload-flyer")
    );
    expect(uploadRes.status).toBe(400);

    const extractRes = await extractFlyerPost(
      buildStringFileReq("http://localhost:3000/api/quizzes/extract")
    );
    expect(extractRes.status).toBe(400);
  });

  it("enforces unified 15/hr flyer_member budget across /extract and /upload-flyer", async () => {
    const member = await createTestMember("FlyerQuotaMember");
    mockState.sessionMember = { id: member.id, name: member.name, role: "USER" };
    process.env.ENABLE_AI_VISION = "true";
    process.env.GEMINI_API_KEY = "ci-test-vision-key";

    vi.spyOn(storage, "saveUploadedFlyer").mockResolvedValue("/uploads/mock.jpg");
    vi.spyOn(visionService, "extractQuizDetailsFromImage").mockResolvedValue({
      isValid: true,
      missingFields: [],
      data: { title: "Mock Quiz" },
    });

    const validJpeg = makeJpegBuffer(64);

    // 10 calls to /extract
    for (let i = 0; i < 10; i++) {
      const file = new File([new Uint8Array(validJpeg)], `extract-${i}.jpg`, {
        type: "image/jpeg",
      });
      const res = await extractFlyerPost(
        buildFlyerRequest("http://localhost:3000/api/quizzes/extract", file)
      );
      expect(res.status).toBe(200);
    }

    // 5 calls to /upload-flyer (15 total)
    for (let i = 0; i < 5; i++) {
      const file = new File([new Uint8Array(validJpeg)], `upload-${i}.jpg`, {
        type: "image/jpeg",
      });
      const res = await uploadFlyerPost(
        buildFlyerRequest("http://localhost:3000/api/quizzes/upload-flyer", file)
      );
      expect(res.status).toBe(200);
    }

    // 16th call on /extract -> 429
    const sixteenthExtract = await extractFlyerPost(
      buildFlyerRequest(
        "http://localhost:3000/api/quizzes/extract",
        new File([new Uint8Array(validJpeg)], "extract-16.jpg", { type: "image/jpeg" })
      )
    );
    expect(sixteenthExtract.status).toBe(429);

    // 16th/17th call on /upload-flyer -> 429
    const blockedUpload = await uploadFlyerPost(
      buildFlyerRequest(
        "http://localhost:3000/api/quizzes/upload-flyer",
        new File([new Uint8Array(validJpeg)], "upload-17.jpg", { type: "image/jpeg" })
      )
    );
    expect(blockedUpload.status).toBe(429);
  });
});
