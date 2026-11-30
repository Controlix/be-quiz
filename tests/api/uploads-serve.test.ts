import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET } from "@/app/uploads/[...path]/route";

describe("GET /uploads/[...path]", () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "be-quiz-uploads-test-"));
    await fs.mkdir(path.join(tmpRoot, "public", "uploads", "feedback"), { recursive: true });
    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("serves an uploaded JPEG flyer from public/uploads with image/jpeg headers", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    await fs.writeFile(path.join(tmpRoot, "public", "uploads", "flyer-123.jpg"), bytes);

    const req = new NextRequest("http://localhost:3000/uploads/flyer-123.jpg");
    const res = await GET(req, { params: Promise.resolve({ path: ["flyer-123.jpg"] }) });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });

  it("serves nested feedback PNG and WEBP images from public/uploads/feedback", async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
    await fs.writeFile(path.join(tmpRoot, "public", "uploads", "feedback", "shot.png"), pngBytes);
    await fs.writeFile(path.join(tmpRoot, "public", "uploads", "flyer.webp"), webpBytes);

    const pngRes = await GET(new NextRequest("http://localhost:3000/uploads/feedback/shot.png"), {
      params: Promise.resolve({ path: ["feedback", "shot.png"] }),
    });
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await pngRes.arrayBuffer())).toEqual(pngBytes);

    const webpRes = await GET(new NextRequest("http://localhost:3000/uploads/flyer.webp"), {
      params: Promise.resolve({ path: ["flyer.webp"] }),
    });
    expect(webpRes.status).toBe(200);
    expect(webpRes.headers.get("Content-Type")).toBe("image/webp");
  });

  it("returns 404 when the requested upload does not exist", async () => {
    const req = new NextRequest("http://localhost:3000/uploads/missing.jpg");
    const res = await GET(req, { params: Promise.resolve({ path: ["missing.jpg"] }) });

    expect(res.status).toBe(404);
  });

  it("blocks path traversal and disallowed file extensions with 404", async () => {
    await fs.writeFile(path.join(tmpRoot, "public", "secret.txt"), "top-secret");
    await fs.writeFile(path.join(tmpRoot, "public", "uploads", "page.html"), "<script>1</script>");

    const traversalRes = await GET(new NextRequest("http://localhost:3000/uploads/../secret.txt"), {
      params: Promise.resolve({ path: ["..", "secret.txt"] }),
    });
    expect(traversalRes.status).toBe(404);

    const extRes = await GET(new NextRequest("http://localhost:3000/uploads/page.html"), {
      params: Promise.resolve({ path: ["page.html"] }),
    });
    expect(extRes.status).toBe(404);
  });
});
