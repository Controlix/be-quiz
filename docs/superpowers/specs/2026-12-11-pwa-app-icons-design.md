# Design Document: Valid PWA App Icons (`#F.7`) & Retire `#B.3`

- **Date:** 2026-12-11
- **Status:** Approved (Ready for Implementation Planning)
- **Author:** Team & AI Agent
- **Related ADRs:**
  - [ADR 0004: Code Quality and Security Tooling](../../adr/0004-code-quality-and-security-tooling.md)
  - [ADR 0011: Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)
- **Roadmap Items:**
  - [`#F.7` Valid PWA App Icons](../../roadmap.md#f-quiz-entry-ux--visual-polish)
  - [`#B.3` Dynamic Capacity Icon](../../roadmap.md#b-teams--headcount) _(Retired as Won't Do)_

---

## 1. Intent & Work Size

**Work Size:** Small change (2 static PNG replacements, 1 metadata property in `src/app/layout.tsx`, 2 unit/metadata tests, plus roadmap retirement of `#B.3`).

`public/icon-192.png` and `public/icon-512.png` are currently `1×1` pixel placeholders, causing browser DevTools manifest errors, while `src/app/layout.tsx` omits `icons` metadata so browser tabs show no app icon. This change generates valid `192×192` and `512×512` PNG icons from the user-supplied badge (`~/Downloads/test/file_00000000f5ec8210acb69ca40d1b7262.png`), removes its opaque black outer corners so the rounded badge sits on transparent corners, and wires `icons` in `generateMetadata()`. Separately, `#B.3` is retired as Won't Do.

---

## 2. Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - Generate crisp, valid PNG icons at exact dimensions `192×192` (`public/icon-192.png`) and `512×512` (`public/icon-512.png`) with transparent outer corners outside the rounded badge.
  - Wire `icons: { icon: "/icon-192.png", apple: "/icon-192.png" }` in `generateMetadata()` (`src/app/layout.tsx`) so browser tabs, bookmarks, and iOS/Android home screens display the icon.
  - Archive `#B.3` (Dynamic Capacity Icon) in `docs/superpowers/feedback/archive-retired-items.md` as Won't Do and remove it from `docs/roadmap.md`.
- **Non-Goals:**
  - Custom admin-uploaded team logos (`#F.5`).
  - Adding new npm image-processing dependencies (`package.json` remains unchanged; resizing uses existing local Python Pillow / ImageMagick offline).
- **Anti-Goals:**
  - Do not alter `public/manifest.json` `start_url`, `display`, or `theme_color` unless needed (existing `/icon-192.png` and `/icon-512.png` paths match).
  - Do not leave black opaque corner artifacts around the rounded badge.

---

## 3. Approaches Considered

1. **Approach 1: Clean transparent outer corners + resize (`192×192` & `512×512`) + `layout.tsx` `icons` metadata _(Selected)_**
   - Flood-fill the solid `#000000` outer corners from the 4 corner seeds to alpha `0` (preserving the rounded border cleanly), downsample with Lanczos to `192×192` and `512×512`, and expose `icons` in `generateMetadata()`.
   - _Trade-offs:_ Clean rounded-badge appearance in browser tabs, Android adaptive icons, and PWA install prompts with zero runtime dependencies.
2. **Approach 2: Direct resize only without transparency or `layout.tsx` metadata _(Rejected)_**
   - Fixes the manifest error only, leaving black corner boxes and no browser tab icon.

---

## 4. ADR Compliance

- **ADR 0004 (Code Quality & Security Tooling):** Zero new npm dependencies; assets pass `check:all`.
- **ADR 0011 (Testing Strategy & Scope Boundaries):** PNG header dimensions (`192×192`, `512×512`) and `generateMetadata().icons` are verified deterministically in Vitest `environment: "node"`.
- **New-ADR Trigger Check:** No new runtime dependency, no security/auth/deployment/testing invariant change, no lasting multi-option architectural trade-off. **No new ADR required.**

---

## 5. Review Focus & Testing Strategy

1. **PNG Dimension & Signature Verification (`tests/app/layout-metadata.test.ts`):**
   - Read `public/icon-192.png` and `public/icon-512.png` buffers, verify PNG magic bytes (`89 50 4E 47`) and parse the IHDR width/height bytes directly (`192×192` and `512×512`).
2. **Layout Metadata Verification (`tests/app/layout-metadata.test.ts`):**
   - Assert `generateMetadata().icons` equals `{ icon: "/icon-192.png", apple: "/icon-192.png" }` across configured, unconfigured, and DB-error fallback paths.
3. **Full Gate:** `npm run check:all`.
