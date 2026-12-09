# Feedback Intake: Full Flyer Viewer / Lightbox on Quiz Detail

- **Date:** 2026-12-09
- **Source:** Feature request during PR #36 review
- **Reporter:** Marc
- **Status:** Triaged into [`docs/roadmap.md`](../../roadmap.md) (`#F.8 Full Flyer Viewer / Lightbox on Quiz Detail`, Tier 2)

---

## Problem / User Need

On `/quizzes/[id]` (`src/components/QuizDetailClient.tsx`), an uploaded flyer is currently rendered strictly as a cropped header banner (`max-h-64 w-full object-cover object-top`) with a dark bottom gradient overlay. Tall portrait flyers or flyers with fine print near the bottom/edges (registration instructions, prizes, parking notes, QR codes) cannot be viewed in full without opening the raw image URL manually.

---

## Proposed Solution (`#F.8`)

- Keep the clean cropped poster header on `/quizzes/[id]`, and make it interactive (tappable banner + clear `"Bekijk volledige flyer"` affordance/icon) whenever `quizDetails.flyerImageUrl` is set.
- Tapping opens a full-screen lightbox/modal displaying the uncropped flyer (`object-contain`, responsive viewport fit with scroll/zoom support on mobile and desktop), close button, `Escape` key handling, and backdrop click dismissal.
- **Scope:** `src/components/QuizDetailClient.tsx`, optional reusable lightbox component (`src/components/FlyerLightbox.tsx`), and `tests/components/QuizDetailFlyer.test.tsx`.
