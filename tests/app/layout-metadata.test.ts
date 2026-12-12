import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/quizService", () => ({
  getConfiguredTeamName: vi.fn(),
}));

import { generateMetadata } from "@/app/layout";
import { getConfiguredTeamName } from "@/services/quizService";

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilterPngByte(
  filter: number,
  val: number,
  left: number,
  up: number,
  upLeft: number
): number {
  if (filter === 1) return (val + left) & 0xff;
  if (filter === 2) return (val + up) & 0xff;
  if (filter === 3) return (val + ((left + up) >> 1)) & 0xff;
  if (filter === 4) return (val + paethPredictor(left, up, upLeft)) & 0xff;
  return val;
}

function extractPngIdatData(buf: Buffer): Buffer {
  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "IDAT") {
      idatChunks.push(buf.subarray(offset + 8, offset + 8 + length));
    }
    offset += 12 + length;
    if (type === "IEND") break;
  }
  return zlib.inflateSync(Buffer.concat(idatChunks));
}

function decodeRgbaPng(filePath: string) {
  const buf = fs.readFileSync(filePath);
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buf.subarray(0, 8).equals(PNG_SIG)).toBe(true);

  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  const interlace = buf[28];

  const raw = extractPngIdatData(buf);
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + stride)];
    const rowIn = y * (1 + stride) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const left = x >= bpp ? pixels[rowOut + x - bpp] : 0;
      const up = y > 0 ? pixels[rowOut - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[rowOut - stride + x - bpp] : 0;
      pixels[rowOut + x] = unfilterPngByte(filter, val, left, up, upLeft);
    }
  }

  const alphaAt = (x: number, y: number) => pixels[(y * width + x) * 4 + 3];
  return { width, height, bitDepth, colorType, interlace, alphaAt };
}

describe("RootLayout generateMetadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("formats title as 'Be-Quiz - <teamname>' when a team name is configured", async () => {
    vi.mocked(getConfiguredTeamName).mockResolvedValue("De Slimste Ploeg");

    const metadata = await generateMetadata();

    expect(metadata.title).toBe("Be-Quiz - De Slimste Ploeg");
    expect(metadata.icons).toEqual({
      icon: "/icon-192.png",
      apple: "/icon-192.png",
    });
    expect(metadata.appleWebApp).toEqual(
      expect.objectContaining({
        title: "Be-Quiz - De Slimste Ploeg",
        capable: true,
      })
    );
  });

  it("defaults title to 'Be-Quiz' when there is no team name configured", async () => {
    vi.mocked(getConfiguredTeamName).mockResolvedValue(null);

    const metadata = await generateMetadata();

    expect(metadata.title).toBe("Be-Quiz");
    expect(metadata.icons).toEqual({
      icon: "/icon-192.png",
      apple: "/icon-192.png",
    });
    expect(metadata.appleWebApp).toEqual(
      expect.objectContaining({
        title: "Be-Quiz",
        capable: true,
      })
    );
  });

  it("falls back to 'Be-Quiz' when getConfiguredTeamName rejects without a reachable database", async () => {
    vi.mocked(getConfiguredTeamName).mockRejectedValue(
      new Error("Can't reach database server at localhost:5432")
    );

    const metadata = await generateMetadata();

    expect(metadata.title).toBe("Be-Quiz");
    expect(metadata.icons).toEqual({
      icon: "/icon-192.png",
      apple: "/icon-192.png",
    });
    expect(metadata.appleWebApp).toEqual(
      expect.objectContaining({
        title: "Be-Quiz",
        capable: true,
      })
    );
  });
});

describe("PWA App Icons", () => {
  it.each([
    ["public/icon-192.png", 192],
    ["public/icon-512.png", 512],
  ])("%s is a valid %ix%i RGBA PNG with transparent corners and opaque center", (relPath, size) => {
    const png = decodeRgbaPng(path.join(process.cwd(), relPath));
    expect(png.width).toBe(size);
    expect(png.height).toBe(size);
    expect(png.bitDepth).toBe(8);
    expect(png.colorType).toBe(6);
    expect(png.interlace).toBe(0);
    expect(png.alphaAt(0, 0)).toBe(0);
    expect(png.alphaAt(size - 1, 0)).toBe(0);
    expect(png.alphaAt(0, size - 1)).toBe(0);
    expect(png.alphaAt(size - 1, size - 1)).toBe(0);
    expect(png.alphaAt(Math.floor(size / 2), Math.floor(size / 2))).toBe(255);
  });
});
