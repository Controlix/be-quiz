import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;

  if (
    !Array.isArray(segments) ||
    segments.length === 0 ||
    segments.some(
      (seg) =>
        !seg ||
        seg === "." ||
        seg === ".." ||
        seg.includes("/") ||
        seg.includes("\\") ||
        seg.includes("\0")
    )
  ) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
  const targetPath = path.resolve(uploadsRoot, ...segments);

  if (!targetPath.startsWith(uploadsRoot + path.sep)) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = ALLOWED_CONTENT_TYPES[ext];
  if (!contentType) {
    return new NextResponse("Not Found", { status: 404 });
  }

  try {
    const fileBuffer = await fs.readFile(targetPath);
    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") {
      return new NextResponse("Not Found", { status: 404 });
    }
    console.error("Failed to read uploaded asset:", err);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
