import { describe, it, expect } from "vitest";
import { detectImageMimeType } from "@/lib/imageValidation";

describe("detectImageMimeType", () => {
  it("detects JPEG, PNG, and WEBP from magic bytes and rejects non-image payloads", () => {
    expect(detectImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectImageMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe(
      "image/png"
    );
    expect(detectImageMimeType(Buffer.from("RIFF1234WEBPdata", "ascii"))).toBe("image/webp");
    expect(detectImageMimeType(Buffer.from("<script>alert(1)</script>", "utf8"))).toBeNull();
    expect(detectImageMimeType(Buffer.from([0x00, 0x01]))).toBeNull();
  });
});
