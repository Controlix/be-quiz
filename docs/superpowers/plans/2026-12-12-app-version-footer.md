# App Version Footer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: NEVER run `git commit` without explicit user consent.

**Goal:** Display `vX.Y.Z` (sourced directly from `package.json#version`) in a subtle centered footer across all app screens inside `RootLayout`.

**Architecture:** Create `src/components/AppFooter.tsx` importing `package.json` (`resolveJsonModule: true`) and rendering `<footer className="mt-auto px-4 pt-2 pb-6 text-center text-[11px] text-slate-400">v{pkg.version}</footer>`. Mount `<AppFooter />` inside `RootLayout` (`src/app/layout.tsx`) right below `{children}` inside `<main>`, and test both `<AppFooter />` and `RootLayout` in `tests/components/AppFooter.test.tsx`.

**Tech Stack:** Next.js 16, React 19, TypeScript 6, Tailwind CSS v4, Vitest 5 (`environment: "node"`, `renderToStaticMarkup`).

**Spec:** [`docs/superpowers/specs/2026-12-12-app-version-footer-design.md`](../specs/2026-12-12-app-version-footer-design.md)

## Global Constraints

- Zero new npm runtime or dev dependencies, and zero new `process.env` variables.
- Single source of truth: read version solely from `package.json#version`.
- Omit `border-t` and include `mt-auto` so the footer pins cleanly to the bottom without crossing behind the bottom-right floating `FeedbackWidget` pill.
- All Vitest tests run in `environment: "node"` using `renderToStaticMarkup`.

## Review Focus

1. **Standalone bundle & DB-free fallback compatibility:** `RootLayout` must still render `<AppFooter />` when `getSessionMember()` rejects during DB-free static builds (`/_not-found`).
2. **Dynamic version sync:** `AppFooter` must reflect `package.json#version` dynamically rather than hardcoding `"v2.13.0"` or `"v2.13.1"`.

---

### Task 1: Build `AppFooter`, Mount in `RootLayout`, and Release `v2.13.1`

**Files:**

- Create: `src/components/AppFooter.tsx`
- Modify: `src/app/layout.tsx`
- Create: `tests/components/AppFooter.test.tsx`

- [x] **Step 1: Write failing tests in `tests/components/AppFooter.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import pkg from "../../package.json";
import { AppFooter } from "@/components/AppFooter";
import RootLayout from "@/app/layout";
import { getSessionMember } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
  getSessionMember: vi.fn(),
}));

vi.mock("@/features/capabilities", async () => {
  const actual =
    await vi.importActual<typeof import("@/features/capabilities")>("@/features/capabilities");
  return {
    ...actual,
    getCapabilities: vi.fn(() => ({
      vision: false,
      icalExport: false,
      whatsappShare: false,
      emailRegistration: false,
      sharedGoogleCalendar: false,
    })),
  };
});

describe("AppFooter & RootLayout version display", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the package.json version in a muted centered footer", () => {
    const html = renderToStaticMarkup(<AppFooter />);
    expect(html).toContain("<footer");
    expect(html).toContain(`v${pkg.version}`);
    expect(html).toMatch(/v\d+\.\d+\.\d+/);
    expect(html).toContain("mt-auto");
    expect(html).not.toContain("border-t");
  });

  it("renders AppFooter inside RootLayout even when getSessionMember rejects (DB-free fallback)", async () => {
    vi.mocked(getSessionMember).mockRejectedValue(new Error("DB unreachable"));

    const element = await RootLayout({ children: <div>Child Content</div> });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Child Content");
    expect(html).toContain("<footer");
    expect(html).toContain(`v${pkg.version}`);
  });
});
```

- [x] **Step 2: Run `tests/components/AppFooter.test.tsx` to verify RED**

Run: `npx vitest run tests/components/AppFooter.test.tsx`
Expected: FAIL (`@/components/AppFooter` does not exist yet).

- [x] **Step 3: Implement `src/components/AppFooter.tsx` and mount in `src/app/layout.tsx`**

1. Create `src/components/AppFooter.tsx`:

```tsx
import pkg from "../../package.json";

export function AppFooter() {
  return (
    <footer className="mt-auto px-4 pt-2 pb-6 text-center text-[11px] text-slate-400">
      v{pkg.version}
    </footer>
  );
}
```

2. In `src/app/layout.tsx`: import `AppFooter` from `@/components/AppFooter` and render `<AppFooter />` right after `{children}` inside `<CapabilitiesProvider>`.

- [x] **Step 4: Run `AppFooter` & `layout-metadata` tests and typecheck**

Run: `npx vitest run tests/components/AppFooter.test.tsx tests/app/layout-metadata.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 2: Release Closeout (`v2.13.1`) & Full Gate

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `CHANGELOG.md`
- Modify: `docs/roadmap.md` (`**Current App Version:**` header)
- Create: `docs/superpowers/feedback/archive-v2.13.1-completed.md`

- [x] **Step 1: Update version (`2.13.1`), `CHANGELOG.md`, `docs/roadmap.md` header, and `archive-v2.13.1-completed.md`**
- [x] **Step 2: Format and run `npm run check:all`**

Run: `npm run format:write && npm run check:all`
Expected: PASS (all 8 gates green).
