# Valid PWA App Icons (`#F.7`) & Retire `#B.3` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: NEVER run `git commit` without explicit user consent.

**Goal:** Replace the `1×1` placeholder PNG icons (`public/icon-192.png`, `public/icon-512.png`) with transparent-corner `192×192` and `512×512` PNG versions of `~/Downloads/test/file_00000000f5ec8210acb69ca40d1b7262.png`, wire `icons` in `src/app/layout.tsx`, and retire `#B.3` as Won't Do.

**Architecture:** Use local Python Pillow (`PIL`) offline to flood-fill the solid black outer corners of the `1254×1254` source PNG to transparent alpha and Lanczos-resample to `192×192` and `512×512`. Expose `icons: { icon: "/icon-192.png", apple: "/icon-192.png" }` in `generateMetadata()` (`src/app/layout.tsx`) and verify PNG IHDR dimensions, 4-corner transparency, interior opacity, and metadata in Vitest (`environment: "node"`).

**Tech Stack:** Next.js 16, TypeScript 6, Python Pillow (`PIL` 12.1.1, offline asset generation only), Vitest 5 (`environment: "node"`).

**Spec:** [`docs/superpowers/specs/2026-12-11-pwa-app-icons-design.md`](../specs/2026-12-11-pwa-app-icons-design.md)

## Global Constraints

- Zero new npm runtime or dev dependencies (`package.json` runtime/dev dependencies unchanged).
- Exact PNG dimensions: `public/icon-192.png` must be `192×192` 8-bit RGBA PNG (`interlace: 0`); `public/icon-512.png` must be `512×512` 8-bit RGBA PNG (`interlace: 0`), with transparent outer corners outside the rounded badge.
- `generateMetadata()` in `src/app/layout.tsx` must return `icons: { icon: "/icon-192.png", apple: "/icon-192.png" }` in all branches (including DB-error fallback).
- All Vitest assertions run in `environment: "node"`.
- Never run `git commit` without explicit user consent.

## Review Focus

1. **Flood-fill edge cleanliness:** Corner flood-fill must remove only the exterior black `#000000` corner pixels outside the rounded square border (all 4 corners `alpha === 0`) without eating into the dark-blue interior (`center alpha === 255`).
2. **DB-error fallback metadata consistency:** `generateMetadata()` in `src/app/layout.tsx` must still include `icons` when `getConfiguredTeamName()` rejects.
3. **Roadmap contiguous rank re-numbering:** Removing `#B.3` and `#F.7` from `docs/roadmap.md` must re-number subsequent `Rank` cells contiguously (`1..26`) without changing permanent IDs (`#A.*`–`#F.*`).

---

### Task 1: Generate Transparent-Corner PWA Icons & Wire Layout Metadata

**Files:**

- Modify: `public/icon-192.png`
- Modify: `public/icon-512.png`
- Modify: `src/app/layout.tsx`
- Modify: `tests/app/layout-metadata.test.ts`

- [x] **Step 1: Add failing PNG dimension, alpha & `metadata.icons` tests in `tests/app/layout-metadata.test.ts`**

Add `expect(metadata.icons).toEqual({ icon: "/icon-192.png", apple: "/icon-192.png" })` to all 3 existing `generateMetadata` tests, plus a pure-Node PNG decoder/assertion block using `node:fs`, `node:path`, and `node:zlib`:

```ts
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function decodeRgbaPng(filePath: string) {
  const buf = fs.readFileSync(filePath);
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buf.subarray(0, 8).equals(PNG_SIG)).toBe(true);

  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  const interlace = buf[28];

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

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + stride)];
    const rowIn = y * (1 + stride) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const left = x >= bpp ? pixels[rowOut + x - bpp] : 0;
      const up = y > 0 ? pixels[rowOut - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[rowOut - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + left) & 0xff;
      else if (filter === 2) recon = (val + up) & 0xff;
      else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paeth(left, up, upLeft)) & 0xff;
      pixels[rowOut + x] = recon;
    }
  }

  const alphaAt = (x: number, y: number) => pixels[(y * width + x) * 4 + 3];
  return { width, height, bitDepth, colorType, interlace, alphaAt };
}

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
```

- [x] **Step 2: Run `tests/app/layout-metadata.test.ts` to verify RED**

Run: `npx vitest run tests/app/layout-metadata.test.ts`
Expected: FAIL (`1×1` PNG dimensions != `192` / `512`, `metadata.icons` undefined).

- [x] **Step 3: Generate `public/icon-192.png` and `public/icon-512.png` and update `src/app/layout.tsx`**

1. Run Python Pillow offline against `/home/marc/Downloads/test/file_00000000f5ec8210acb69ca40d1b7262.png`:
   - Convert to `"RGBA"`.
   - Flood-fill connected near-black pixels (`r <= 24 && g <= 24 && b <= 24`) starting strictly from the 4 corners `(0,0)`, `(w-1,0)`, `(0,h-1)`, `(w-1,h-1)` to `(0, 0, 0, 0)`.
   - Resize with `Image.Resampling.LANCZOS` to `(512, 512)` -> `public/icon-512.png` (`optimize=True`) and `(192, 192)` -> `public/icon-192.png` (`optimize=True`).
2. Add `icons: { icon: "/icon-192.png", apple: "/icon-192.png" }` to the returned `Metadata` object in `src/app/layout.tsx` `generateMetadata()`.

- [x] **Step 4: Visually inspect both PNGs and run tests**

Inspect `public/icon-192.png` and `public/icon-512.png` and run:
`npx vitest run tests/app/layout-metadata.test.ts tests/e2e/acceptance.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 2: Retire `#B.3`, Update Roadmap & Run Verification Gate

**Files:**

- Modify: `docs/superpowers/feedback/archive-retired-items.md`
- Modify: `docs/roadmap.md`

_(Note: `archive-v2.12.0-completed.md` is closed for `v2.12.0` (`#A.5`); `#F.7` release archival & `CHANGELOG.md` / version bump will be finalized via `documenting-feature-release` either bundled with `#F.8` or as `v2.12.1`.)_

- [x] **Step 1: Retire `#B.3` and update `docs/roadmap.md`**

1. Append `#B.3 Dynamic Capacity Icon for Player Count` (Won't Do, `2026-12-11`) to `docs/superpowers/feedback/archive-retired-items.md`.
2. Remove `#B.3` and `#F.7` from `docs/roadmap.md` (both Value Ranking Summary and Topic Sections), renumbering `Rank 1..26` contiguously while keeping all remaining permanent IDs (`#A.*`–`#F.*`) unchanged.

- [x] **Step 2: Format and run `npm run check:all`**

Run: `npm run format:write && npm run check:all`
Expected: PASS (all 8 gates green).
