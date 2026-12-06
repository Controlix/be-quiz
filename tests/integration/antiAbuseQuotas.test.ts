import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "fs/promises";
import path from "path";

const mockState = vi.hoisted(() => ({
  headers: new Headers(),
  sessionMember: null as { id: string; name: string; role: "USER" | "ADMIN" } | null,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => mockState.headers),
}));

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/quizzes"),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getSessionMember: vi.fn(async () => mockState.sessionMember),
  };
});

import { prisma } from "@/lib/db";
import { submitFeedbackAction } from "@/actions/feedbackActions";
import { saveUploadedFeedbackImage, deleteFeedbackImage } from "@/lib/feedbackStorage";
import type { AllowedImageMimeType } from "@/lib/imageValidation";
import { FeedbackWidget } from "@/components/FeedbackWidget";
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
    const closeButtonTag = submittingHtml.match(/<button[^>]*aria-label="Sluiten"[^>]*>/)?.[0];
    expect(closeButtonTag).toBeDefined();
    expect(closeButtonTag).toContain("disabled");

    const cancelButtonMatch = submittingHtml.match(/<button[^>]*>Annuleren<\/button>/)?.[0];
    expect(cancelButtonMatch).toBeDefined();
    expect(cancelButtonMatch).toContain("disabled");
  });
});
