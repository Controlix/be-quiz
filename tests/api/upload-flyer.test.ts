import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/features/vision", () => {
  throw new Error("upload-flyer must not load @/features/vision");
});

import { POST } from "@/app/api/quizzes/upload-flyer/route";
import * as storage from "@/lib/storage";
import * as auth from "@/lib/auth";
import * as rateLimit from "@/lib/rateLimit";
import { resetRateLimitersForTest } from "../helpers/rateLimitTestHelpers";

describe("POST /api/quizzes/upload-flyer", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimitersForTest();
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "member-upload-test",
      name: "Test Member",
      role: "USER",
    } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(null);

    const formData = new FormData();
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "test.jpg", {
      type: "image/jpeg",
    });
    formData.append("file", file);

    const req = new NextRequest("http://localhost:3000/api/quizzes/upload-flyer", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 for GUEST role without calling consumeRateLimit or saveUploadedFlyer", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "guest-1",
      name: "Gast",
      role: "GUEST",
    } as any);
    const rateLimitSpy = vi.spyOn(rateLimit, "consumeRateLimit");
    const saveSpy = vi.spyOn(storage, "saveUploadedFlyer");

    const formData = new FormData();
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "test.jpg", {
      type: "image/jpeg",
    });
    formData.append("file", file);

    const req = new NextRequest("http://localhost:3000/api/quizzes/upload-flyer", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe(auth.READ_ONLY_GUEST_ERROR);
    expect(rateLimitSpy).not.toHaveBeenCalled();
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it("returns 400 when no file is uploaded", async () => {
    const formData = new FormData();
    const req = new NextRequest("http://localhost:3000/api/quizzes/upload-flyer", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBeDefined();
  });

  it("returns 400 when multipart 'file' field is a non-file string", async () => {
    const formData = new FormData();
    formData.append("file", "not-a-file");
    const req = new NextRequest("http://localhost:3000/api/quizzes/upload-flyer", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBeDefined();
  });

  it("saves the uploaded flyer and returns flyerImageUrl", async () => {
    vi.spyOn(storage, "saveUploadedFlyer").mockResolvedValue("/uploads/test-flyer.jpg");

    const formData = new FormData();
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "test.jpg", {
      type: "image/jpeg",
    });
    formData.append("file", file);

    const req = new NextRequest("http://localhost:3000/api/quizzes/upload-flyer", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.flyerImageUrl).toBe("/uploads/test-flyer.jpg");
  });
});
