import { describe, it, expect, vi, beforeEach } from "vitest";
import path from "path";
import fs from "fs/promises";
import {
  extractStorageKey,
  getReferencedStorageKeys,
  pruneOrphanedUploads,
} from "@/lib/storagePruner";

describe("storagePruner", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("extractStorageKey", () => {
    it("extracts key from relative local flyer path", () => {
      expect(extractStorageKey("/uploads/flyer-1.jpg")).toBe("uploads/flyer-1.jpg");
    });

    it("extracts key from relative nested local path", () => {
      expect(extractStorageKey("/uploads/nested/screen-1.png")).toBe("uploads/nested/screen-1.png");
    });

    it("extracts key from absolute URL with uploads prefix", () => {
      expect(extractStorageKey("https://storage.example.com/uploads/flyer-2.jpg")).toBe(
        "uploads/flyer-2.jpg"
      );
      expect(extractStorageKey("https://storage.example.com/uploads/nested/screen-2.png")).toBe(
        "uploads/nested/screen-2.png"
      );
    });

    it("returns null for external non-storage URLs", () => {
      expect(extractStorageKey("https://images.unsplash.com/photo-12345")).toBeNull();
      expect(extractStorageKey("https://example.com/logo.png")).toBeNull();
      expect(extractStorageKey("")).toBeNull();
    });
  });

  describe("getReferencedStorageKeys", () => {
    it("queries quizzes and returns unique normalized storage keys", async () => {
      const mockPrisma = {
        quiz: {
          findMany: vi.fn().mockResolvedValue([
            { flyerImageUrl: "/uploads/quiz-flyer.jpg" },
            {
              flyerImageUrl: "https://storage.example.com/uploads/blob-flyer.png",
            },
            { flyerImageUrl: "https://external.com/pic.jpg" },
            { flyerImageUrl: null },
          ]),
        },
      };

      const keys = await getReferencedStorageKeys(mockPrisma);
      expect(keys.has("uploads/quiz-flyer.jpg")).toBe(true);
      expect(keys.has("uploads/blob-flyer.png")).toBe(true);
      expect(keys.size).toBe(2);
    });
  });

  describe("pruneOrphanedUploads (Local Mode)", () => {
    it("deletes unreferenced files older than 24 hours, but preserves young files and referenced files", async () => {
      const now = 100_000_000;
      const olderThan24h = now - 25 * 60 * 60 * 1000;
      const youngerThan24h = now - 2 * 60 * 60 * 1000;

      const mockPrisma = {
        quiz: {
          findMany: vi.fn().mockResolvedValue([{ flyerImageUrl: "/uploads/referenced.jpg" }]),
        },
      };

      // Mock fs.readdir
      vi.spyOn(fs, "readdir").mockImplementation((dirPath) => {
        const str = String(dirPath);
        if (str.endsWith(path.join("public", "uploads"))) {
          return Promise.resolve([
            { name: "referenced.jpg", isFile: () => true, isDirectory: () => false },
            { name: "old-orphan.jpg", isFile: () => true, isDirectory: () => false },
            { name: "young-orphan.jpg", isFile: () => true, isDirectory: () => false },
            { name: "nested", isFile: () => false, isDirectory: () => true },
          ]) as any;
        }
        if (str.endsWith(path.join("public", "uploads", "nested"))) {
          return Promise.resolve([
            { name: "old-nested-orphan.png", isFile: () => true, isDirectory: () => false },
          ]) as any;
        }
        return Promise.resolve([]);
      });

      // Mock fs.stat
      vi.spyOn(fs, "stat").mockImplementation((filePath) => {
        const str = String(filePath);
        if (str.includes("referenced.jpg")) {
          return Promise.resolve({ mtimeMs: olderThan24h, size: 5000 }) as any;
        }
        if (str.includes("old-orphan.jpg")) {
          return Promise.resolve({ mtimeMs: olderThan24h, size: 10000 }) as any;
        }
        if (str.includes("young-orphan.jpg")) {
          return Promise.resolve({ mtimeMs: youngerThan24h, size: 8000 }) as any;
        }
        if (str.includes("old-nested-orphan.png")) {
          return Promise.resolve({ mtimeMs: olderThan24h, size: 12000 }) as any;
        }
        return Promise.resolve({ mtimeMs: now, size: 0 }) as any;
      });

      const unlinkSpy = vi.spyOn(fs, "unlink").mockResolvedValue(undefined);

      const summary = await pruneOrphanedUploads({
        dryRun: false,
        now,
        prismaClient: mockPrisma,
      });

      expect(summary.mode).toBe("local");
      expect(summary.examined).toBe(4); // 3 root files + 1 nested file
      expect(summary.referenced).toBe(1);
      expect(summary.deleted).toBe(2); // old-orphan.jpg and old-nested-orphan.png
      expect(summary.reclaimedBytes).toBe(22000);
      expect(unlinkSpy).toHaveBeenCalledTimes(2);
    });

    it("does not unlink files when dryRun is true", async () => {
      const now = 100_000_000;
      const olderThan24h = now - 25 * 60 * 60 * 1000;

      const mockPrisma = {
        quiz: { findMany: vi.fn().mockResolvedValue([]) },
      };

      vi.spyOn(fs, "readdir").mockImplementation((dirPath) => {
        const str = String(dirPath);
        if (str.endsWith(path.join("public", "uploads"))) {
          return Promise.resolve([
            { name: "old-orphan.jpg", isFile: () => true, isDirectory: () => false },
          ]) as any;
        }
        return Promise.resolve([]);
      });

      vi.spyOn(fs, "stat").mockResolvedValue({ mtimeMs: olderThan24h, size: 10000 } as any);
      const unlinkSpy = vi.spyOn(fs, "unlink").mockResolvedValue(undefined);

      const summary = await pruneOrphanedUploads({
        dryRun: true,
        now,
        prismaClient: mockPrisma,
      });

      expect(summary.deleted).toBe(1);
      expect(summary.reclaimedBytes).toBe(10000);
      expect(unlinkSpy).not.toHaveBeenCalled();
    });

    it("deletes young unreferenced files when force is true", async () => {
      const now = 100_000_000;
      const youngerThan24h = now - 1 * 60 * 60 * 1000;

      const mockPrisma = {
        quiz: { findMany: vi.fn().mockResolvedValue([]) },
      };

      vi.spyOn(fs, "readdir").mockImplementation((dirPath) => {
        const str = String(dirPath);
        if (str.endsWith(path.join("public", "uploads"))) {
          return Promise.resolve([
            { name: "young-orphan.jpg", isFile: () => true, isDirectory: () => false },
          ]) as any;
        }
        return Promise.resolve([]);
      });

      vi.spyOn(fs, "stat").mockResolvedValue({ mtimeMs: youngerThan24h, size: 4000 } as any);
      const unlinkSpy = vi.spyOn(fs, "unlink").mockResolvedValue(undefined);

      const summary = await pruneOrphanedUploads({
        force: true,
        now,
        prismaClient: mockPrisma,
      });

      expect(summary.deleted).toBe(1);
      expect(summary.reclaimedBytes).toBe(4000);
      expect(unlinkSpy).toHaveBeenCalledTimes(1);
    });
  });
});
