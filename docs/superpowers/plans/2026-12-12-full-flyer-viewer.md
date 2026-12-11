# Full Flyer Viewer / Lightbox (`#F.8`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: NEVER run `git commit` without explicit user consent.

**Goal:** Make the cropped flyer banner on `/quizzes/[id]` interactive (`Bekijk volledige flyer`) and open a clean, accessible full-screen lightbox (`FlyerLightbox`) displaying the uncropped flyer (`object-contain`), with close button, `Escape` key, and backdrop dismissal.

**Architecture:** Create a focused `"use client"` modal component `src/components/FlyerLightbox.tsx` using a thin guard + `FlyerLightboxContent` split (`EditQuizDialog.tsx` pattern) so `Escape`-key `useEffect` hooks run unconditionally when open. In `src/components/QuizDetailClient.tsx`, keep the outer banner `<div>` and `pointer-events-none` gradient `<h2>` overlay while wrapping the `<Image />` and top-right `"Bekijk volledige flyer"` pill inside a semantic `<button type="button">`, driving `FlyerLightbox` from `quizDetails.flyerImageUrl` and `quizDetails.title`.

**Tech Stack:** Next.js 16, React 19, TypeScript 6, Tailwind CSS v4, `lucide-react` (`Maximize2`, `X`), Vitest 5 (`environment: "node"`, `renderToStaticMarkup`).

**Spec:** [`docs/superpowers/specs/2026-12-12-full-flyer-viewer-design.md`](../specs/2026-12-12-full-flyer-viewer-design.md)

## Global Constraints

- Zero new npm runtime or dev dependencies.
- Valid HTML5 phrasing content inside `<button>`: keep `<div>` and `<h2>` title overlay outside `<button>` as a `pointer-events-none` sibling inside the outer banner `<div>`.
- `FlyerLightbox` must return `null` when `isOpen={false}` and never call `useEffect` conditionally after an early return.
- No extra footer links (`"Origineel openen"`, download links, etc.) — clean image + close only.
- All Vitest tests run in `environment: "node"` using `renderToStaticMarkup`.
- Never run `git commit` without explicit user consent.

## Review Focus

1. **Fallback banner isolation:** When `flyerImageUrl` is absent (`null` / `undefined`), neither `"Bekijk volledige flyer"` nor `<img` nor `FlyerLightbox` renders.
2. **Closed-by-default DOM cleanliness:** On initial `QuizDetailClient` render with a `flyerImageUrl`, `role="dialog"` is absent (`isFlyerOpen` starts `false`).
3. **HTML5 phrasing-content validity:** The bottom gradient `<div>` + `<h2>` stays outside the banner `<button>` (`pointer-events-none`) so heading hierarchy and screen-reader semantics remain intact.

---

### Task 1: Build `FlyerLightbox` & Wire Tappable Flyer Banner in `QuizDetailClient`

**Files:**

- Create: `src/components/FlyerLightbox.tsx`
- Modify: `src/components/QuizDetailClient.tsx`
- Modify: `tests/components/QuizDetailFlyer.test.tsx`

**Interfaces:**

- Produces in `src/components/FlyerLightbox.tsx`:
  - `export interface FlyerLightboxProps { isOpen: boolean; imageUrl: string; title: string; onClose: () => void; }`
  - `export function FlyerLightbox(props: FlyerLightboxProps)`

- [x] **Step 1: Add failing tests in `tests/components/QuizDetailFlyer.test.tsx`**

Import `FlyerLightbox` from `@/components/FlyerLightbox` and add assertions:

```tsx
  it("renders interactive flyer trigger and keeps lightbox closed initially when flyerImageUrl is present", () => {
    const quizWithFlyer = {
      ...baseQuiz,
      flyerImageUrl: "/uploads/quiz-flyer-poster.jpg",
    };

    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={defaultCaps}>
        <QuizDetailClient
          quiz={quizWithFlyer}
          currentMemberId="member-1"
          currentMemberName="Marc"
        />
      </CapabilitiesProvider>
    );

    expect(html).toContain('src="/uploads/quiz-flyer-poster.jpg"');
    expect(html).toContain('alt="Flyer voor Pubquiz De Vagant"');
    expect(html).toContain('aria-label="Bekijk volledige flyer"');
    expect(html).toContain("Bekijk volledige flyer");
    expect(html).not.toContain('role="dialog"');
    // Ensure <h2> title overlay is not nested inside the <button>
    expect(html).toMatch(/<button[^>]*aria-label="Bekijk volledige flyer"/);
    expect(html).not.toMatch(
      /<button[^>]*aria-label="Bekijk volledige flyer"[^>]*>(?:(?!<\/button>)[\s\S])*<h2/
    );
    expect(html).toContain("<h2");
  });

  it.each([undefined, null])(
    "renders default gradient banner without lightbox trigger when quiz.flyerImageUrl is %s",
    (flyerImageUrl) => {
      const html = renderToStaticMarkup(
        <CapabilitiesProvider capabilities={defaultCaps}>
          <QuizDetailClient
            quiz={{ ...baseQuiz, flyerImageUrl }}
            currentMemberId="member-1"
            currentMemberName="Marc"
          />
        </CapabilitiesProvider>
      );

      expect(html).not.toContain("<img");
      expect(html).not.toContain("Bekijk volledige flyer");
      expect(html).not.toContain('role="dialog"');
      expect(html).toContain("🏆");
    }
  );
});

describe("FlyerLightbox", () => {
  it("renders nothing when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <FlyerLightbox
        isOpen={false}
        imageUrl="/uploads/quiz-flyer-poster.jpg"
        title="Pubquiz De Vagant"
        onClose={() => {}}
      />
    );
    expect(html).toBe("");
  });

  it("renders accessible full uncropped flyer dialog without extra footer links when isOpen is true", () => {
    const html = renderToStaticMarkup(
      <FlyerLightbox
        isOpen={true}
        imageUrl="/uploads/quiz-flyer-poster.jpg"
        title="Pubquiz De Vagant"
        onClose={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Volledige flyer voor Pubquiz De Vagant"');
    expect(html).toContain('aria-label="Sluiten"');
    expect(html).toContain("Sluiten");
    expect(html).toContain('src="/uploads/quiz-flyer-poster.jpg"');
    expect(html).toContain('alt="Volledige flyer voor Pubquiz De Vagant"');
    expect(html).toContain("object-contain");
    expect(html).not.toContain("Origineel openen");
  });
});
```

- [x] **Step 2: Run `tests/components/QuizDetailFlyer.test.tsx` to verify RED**

Run: `npx vitest run tests/components/QuizDetailFlyer.test.tsx`
Expected: FAIL (`@/components/FlyerLightbox` does not exist yet).

- [x] **Step 3: Implement `src/components/FlyerLightbox.tsx` and update `src/components/QuizDetailClient.tsx`**

1. Create `src/components/FlyerLightbox.tsx` (`"use client"`):
   - Export `FlyerLightboxProps` and `FlyerLightbox(props)` returning `null` when `!props.isOpen` and `<FlyerLightboxContent {...props} />` when open.
   - Inside `FlyerLightboxContent`: attach `window` `keydown` listener in `useEffect` calling `onClose()` on `e.key === "Escape"` with cleanup; render `role="dialog" aria-modal="true" aria-label={`Volledige flyer voor ${title}`}` dark backdrop (`fixed inset-0 z-50 ... bg-black/85 p-4 backdrop-blur-xs`) closing when `e.target === e.currentTarget`, top title + `<button type="button" onClick={onClose} aria-label="Sluiten">` (`X` icon + `"Sluiten"`), and scrollable `<Image src={imageUrl} alt={`Volledige flyer voor ${title}`} width={1200} height={1600} unoptimized className="max-h-[85dvh] w-auto max-w-full rounded-xl object-contain" />`.
2. In `src/components/QuizDetailClient.tsx`:
   - Import `Maximize2` from `lucide-react` and `FlyerLightbox` from `@/components/FlyerLightbox`.
   - Add `const [isFlyerOpen, setIsFlyerOpen] = useState(false);`.
   - Keep outer banner `<div>`, wrap `<Image />` and top-right `"Bekijk volledige flyer"` pill `<span>` inside `<button type="button" onClick={() => setIsFlyerOpen(true)} aria-label="Bekijk volledige flyer" ...>`, keep the bottom gradient `<div>` + `<h2>` overlay as a `pointer-events-none` sibling inside the outer `<div>`, and mount `<FlyerLightbox isOpen={isFlyerOpen} imageUrl={quizDetails.flyerImageUrl} title={quizDetails.title} onClose={() => setIsFlyerOpen(false)} />`.

- [x] **Step 4: Run flyer & detail UI tests and typecheck**

Run: `npx vitest run tests/components/QuizDetailFlyer.test.tsx tests/components/QuizDetailEditTrigger.test.tsx tests/components/QuizStartLockdownUI.test.tsx && npm run typecheck`
Expected: PASS.

---

### Task 2: Roadmap Removal & Verification Gate

**Files:**

- Modify: `docs/roadmap.md`

_(Note: `v2.12.0` is already released for `#A.5`; release versioning/archival for `#F.7` + `#F.8` will run cleanly together via `documenting-feature-release` in closeout after `#F.8` passes implementation review.)_

- [x] **Step 1: Remove `#F.8` from `docs/roadmap.md` keeping `Rank 1..25` contiguous and remaining IDs unchanged**

Remove `#F.8` from the Value Ranking Summary (renumbering `Rank 1..25`) and from Section `F`.

- [x] **Step 2: Format and run `npm run check:all`**

Run: `npm run format:write && npm run check:all`
Expected: PASS (all 8 gates green).
