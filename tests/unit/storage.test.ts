import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import path from "path";
import { domainEvents } from "@/lib/events";
import { saveUploadedFlyer } from "@/lib/storage";

describe("Storage Service (Local Volume)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    domainEvents.clear();
    vi.spyOn(fs, "mkdir").mockResolvedValue(undefined);
    vi.spyOn(fs, "writeFile").mockResolvedValue(undefined);
  });

  afterEach(() => {
    domainEvents.clear();
  });

  it("saves image to public/uploads directory and returns /uploads/... url", async () => {
    const buffer = Buffer.from("image-content");
    const url = await saveUploadedFlyer(buffer, "image/png");

    expect(url).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);
    expect(fs.mkdir).toHaveBeenCalledWith(path.join(process.cwd(), "public", "uploads"), {
      recursive: true,
    });
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/public\/uploads\/[a-f0-9-]+\.png$/),
      buffer
    );
  });

  it("defaults unrecognized mime types to .jpg", async () => {
    const buffer = Buffer.from("image-content");
    const url = await saveUploadedFlyer(buffer, "application/octet-stream");

    expect(url).toMatch(/^\/uploads\/[a-f0-9-]+\.jpg$/);
  });

  it("emits asset.uploaded domain event upon saving", async () => {
    const emitted: any[] = [];
    domainEvents.subscribe("asset.uploaded", (event) => {
      emitted.push(event);
    });

    const buffer = Buffer.from("image-content");
    const url = await saveUploadedFlyer(buffer, "image/webp");

    expect(emitted).toHaveLength(1);
    expect(emitted[0].url).toBe(url);
    expect(emitted[0].category).toBe("flyer");
    expect(emitted[0].occurredAt).toBeInstanceOf(Date);
  });
});
