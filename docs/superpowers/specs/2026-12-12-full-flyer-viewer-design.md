# Design Document: Full Flyer Viewer / Lightbox on Quiz Detail (`#F.8`)

- **Date:** 2026-12-12
- **Status:** Approved (Ready for Implementation Planning)
- **Author:** Team & AI Agent
- **Related ADRs:**
  - [ADR 0003: Single Source of Truth for Client State](../../adr/0003-single-source-of-truth-for-client-state.md)
  - [ADR 0004: Code Quality and Security Tooling](../../adr/0004-code-quality-and-security-tooling.md)
  - [ADR 0011: Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)
- **Roadmap Item:** [`#F.8` Full Flyer Viewer / Lightbox on Quiz Detail](../../roadmap.md#f-quiz-entry-ux--visual-polish)

---

## 1. Intent & Work Size

**Work Size:** Small change (1 new UI modal component `src/components/FlyerLightbox.tsx`, 1 interactive banner trigger + modal mount in `src/components/QuizDetailClient.tsx`, and unit/SSR tests in `tests/components/QuizDetailFlyer.test.tsx`).

On `/quizzes/[id]`, uploaded flyers currently render only inside a cropped header banner (`max-h-64 w-full object-cover object-top`), cutting off fine print, registration details, and QR codes near the bottom or edges of tall portrait posters. This change makes the flyer banner tappable to open a clean, full-screen in-app lightbox showing the complete uncropped flyer (`object-contain`), with nothing extra cluttering the modal.

---

## 2. Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - Keep the existing cropped poster header look on `/quizzes/[id]`, wrapping it in a semantic `<button type="button">` (`aria-label="Bekijk volledige flyer"`) with a subtle **`Bekijk volledige flyer`** pill badge (`Maximize2` icon) whenever `quizDetails.flyerImageUrl` is set.
  - Extract a dedicated `FlyerLightbox` component (`src/components/FlyerLightbox.tsx`) displaying the uncropped flyer (`object-contain`), quiz title header, accessible `role="dialog"` / `aria-modal="true"` / `aria-label`, `× Sluiten` close button, `Escape` key handler, and backdrop-click dismissal.
  - Keep the fallback gradient banner (`🏆`) non-interactive when `flyerImageUrl` is absent.
- **Non-Goals:**
  - No `"Origineel openen"` footer link, download button, or custom zoom/pan JS controls (native browser viewport/overflow handles scrolling cleanly).
  - No flyer upload/replacement during edit (`EditQuizDialog`).
- **Anti-Goals:**
  - Zero new npm dependencies (`lucide-react` already provides `Maximize2` and `X`).
  - Do not render `FlyerLightbox` DOM markup when `isOpen={false}` (guards `renderToStaticMarkup` and keeps closed DOM clean).

---

## 3. Approaches Considered

1. **Approach 1: Dedicated `FlyerLightbox.tsx` modal + tappable banner button _(Selected — Clean Lightbox Only)_**
   - Keeps `QuizDetailClient.tsx` focused, matches `EditQuizDialog` / `AddGuestDialog` modal isolation, and allows direct `renderToStaticMarkup` testing of both open and closed lightbox states under Vitest `environment: "node"`.
2. **Approach 2: Inline modal JSX inside `QuizDetailClient.tsx` _(Rejected)_**
   - Bloats `QuizDetailClient.tsx` (~470 lines) and cannot render-test the open modal markup directly in SSR tests.
3. **Approach 3: Raw `<a target="_blank">` image link _(Rejected)_**
   - Breaks out of PWA standalone mode on mobile.

---

## 4. Technical Design

### 4.1 `src/components/FlyerLightbox.tsx` (`"use client"`)

- Props:
  ```ts
  export interface FlyerLightboxProps {
    isOpen: boolean;
    imageUrl: string;
    title: string;
    onClose: () => void;
  }
  ```
- Guard & Hook Order: Export `FlyerLightbox` as a thin guard (`if (!props.isOpen) return null; return <FlyerLightboxContent {...props} />;`, matching `EditQuizDialog.tsx`) so `FlyerLightboxContent` mounts only when open and registers its `Escape` key `useEffect` unconditionally without violating React Rules of Hooks.
- `Escape` key handling: `useEffect` inside `FlyerLightboxContent` attaches a `keydown` listener on `window`, calling `onClose()` on `e.key === "Escape"`, and cleans up on unmount/close.
- Markup & Accessibility:
  - Backdrop container (`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-xs`, `role="dialog"`, `aria-modal="true"`, `aria-label={`Volledige flyer voor ${title}`}`, `onClick={onClose}`).
  - Inner header + image wrapper stops click propagation (`onClick={(e) => e.stopPropagation()}` on header bar & image container, or `if (e.target === e.currentTarget) onClose()` on backdrop) so tapping empty backdrop space closes while tapping the image or header text does not close accidentally.
  - Header bar shows `title` and `<button type="button" onClick={onClose} aria-label="Sluiten">` with `X` icon + `"Sluiten"`.
  - Scrollable image container (`max-h-[85dvh] max-w-4xl overflow-auto rounded-xl`) containing `<Image src={imageUrl} alt={`Volledige flyer voor ${title}`} width={1200} height={1600} unoptimized className="max-h-[85dvh] w-auto max-w-full rounded-xl object-contain" />`.

### 4.2 `src/components/QuizDetailClient.tsx`

- Add `[isFlyerOpen, setIsFlyerOpen] = useState(false)` (UI-only modal toggle, mirroring `isEditDialogOpen`).
- Derive `flyerImageUrl` solely from `quizDetails.flyerImageUrl` (`ADR 0003`).
- When `quizDetails.flyerImageUrl` is truthy:
  - Keep the outer `<div className="relative mb-4 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm">`.
  - Wrap only phrasing content (`<Image ... className="max-h-64 w-full object-cover object-top" />` and the top-right `<span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition-colors group-hover:bg-slate-900/90"><Maximize2 className="h-3 w-3" /><span>Bekijk volledige flyer</span></span>` pill) inside `<button type="button" onClick={() => setIsFlyerOpen(true)} aria-label="Bekijk volledige flyer" className="group relative block w-full cursor-pointer text-left focus:ring-2 focus:ring-blue-500 focus:outline-none focus:ring-inset">`.
  - Keep the bottom gradient `<div>` + `<h2>` title/team overlay as a `pointer-events-none` sibling inside the outer `<div>` so HTML5 phrasing-content rules and `<h2>` heading accessibility remain valid while clicks anywhere on the poster still open the lightbox.
  - Mount `<FlyerLightbox isOpen={isFlyerOpen} imageUrl={quizDetails.flyerImageUrl} title={quizDetails.title} onClose={() => setIsFlyerOpen(false)} />`.

---

## 5. ADR Compliance

- **ADR 0003 (Single Source of Truth):** `FlyerLightbox` reads `quizDetails.flyerImageUrl` and `quizDetails.title` directly from `QuizDetailClient`'s single `quizDetails` state.
- **ADR 0004 (Code Quality & Security Tooling):** Zero new dependencies; `FlyerLightbox` is consumed by `QuizDetailClient` (`knip:prod` clean).
- **ADR 0011 (Testing Strategy & Scope Boundaries):** All component tests use `renderToStaticMarkup` in Vitest `environment: "node"`.
- **New-ADR Trigger Check:** No new runtime dependency, no security/auth/deployment/testing invariant change, no lasting multi-option architectural trade-off. **No new ADR required.**

---

## 6. Review Focus & Testing Strategy

1. **`QuizDetailClient` Banner & Fallback (`tests/components/QuizDetailFlyer.test.tsx`):**
   - When `quiz.flyerImageUrl` is set: renders `<img src="...">`, interactive `<button` with `aria-label="Bekijk volledige flyer"` and `"Bekijk volledige flyer"`, and does NOT render the open lightbox dialog markup (`role="dialog"`) initially.
   - When `quiz.flyerImageUrl` is absent: renders default `🏆` banner and does NOT render `"Bekijk volledige flyer"` or `<img`.
2. **`FlyerLightbox` Open & Closed States (`tests/components/QuizDetailFlyer.test.tsx`):**
   - When `isOpen={false}`: returns empty string `""`.
   - When `isOpen={true}`: renders `role="dialog"`, `aria-modal="true"`, `aria-label="Volledige flyer voor Pubquiz De Vagant"`, `Sluiten` button (`aria-label="Sluiten"`), `<img src="/uploads/quiz-flyer-poster.jpg"`, `alt="Volledige flyer voor Pubquiz De Vagant"`, `object-contain`, and does NOT render `"Origineel openen"`.
3. **Full Gate:** `npm run check:all`.
