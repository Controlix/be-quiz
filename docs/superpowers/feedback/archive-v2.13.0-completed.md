# Archive: v2.13.0 Completed PWA App Icons & Full Flyer Viewer

- **Release Version:** `v2.13.0`
- **Release Date:** 2026-12-12
- **Focus:** Valid PWA App Icons (`#F.7`), Full Flyer Viewer / Lightbox (`#F.8`), and `#B.3` Roadmap Retirement

---

## Completed Items

### #F.7 Valid PWA App Icons (`icon-192.png` & `icon-512.png`)

- **Original Backlog Item:** Part 2, Section F, Item 7 (`#F.7`)
- **Status:** Completed in `v2.13.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-11-pwa-app-icons-design.md`](../specs/2026-12-11-pwa-app-icons-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-11-pwa-app-icons.md`](../plans/2026-12-11-pwa-app-icons.md)
- **Changes Delivered:**
  - Replaced `1×1` placeholder PNGs in `public/icon-192.png` and `public/icon-512.png` with transparent-corner `192×192` and `512×512` RGBA PNG icons derived from the team quiz badge.
  - Wired `icons: { icon: "/icon-192.png", apple: "/icon-192.png" }` in `generateMetadata()` (`src/app/layout.tsx`) and added deterministic PNG IHDR/IDAT alpha & metadata tests in `tests/app/layout-metadata.test.ts`.

### #F.8 Full Flyer Viewer / Lightbox on Quiz Detail

- **Original Backlog Item:** Part 2, Section F, Item 8 (`#F.8`)
- **Status:** Completed in `v2.13.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-12-full-flyer-viewer-design.md`](../specs/2026-12-12-full-flyer-viewer-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-12-full-flyer-viewer.md`](../plans/2026-12-12-full-flyer-viewer.md)
  - Intake: [`docs/superpowers/feedback/inbox/2026-12-09-full-flyer-viewer-quiz-detail.md`](./inbox/2026-12-09-full-flyer-viewer-quiz-detail.md)
- **Changes Delivered:**
  - Created `src/components/FlyerLightbox.tsx` (`FlyerLightbox` guard + `FlyerLightboxContent` with `Escape` key listener, backdrop dismissal, `× Sluiten` button, and uncropped `object-contain` display).
  - Updated `src/components/QuizDetailClient.tsx` to wrap the poster image and `"Bekijk volledige flyer"` pill inside a semantic `<button type="button">` while keeping the gradient `<h2>` overlay as a `pointer-events-none` sibling, and added SSR/component tests in `tests/components/QuizDetailFlyer.test.tsx`.

### Retired Alongside Release

- **`#B.3` Dynamic Capacity Icon for Player Count:** Retired as Won't Do in [`docs/superpowers/feedback/archive-retired-items.md`](./archive-retired-items.md).
