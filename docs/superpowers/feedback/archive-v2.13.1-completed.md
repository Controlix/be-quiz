# Archive: v2.13.1 Completed App Version Footer

- **Release Version:** `v2.13.1`
- **Release Date:** 2026-12-12
- **Focus:** In-App Version Display (`AppFooter`)

---

## Completed Items

### App Version Footer (`vX.Y.Z` in `RootLayout`)

- **Status:** Completed in `v2.13.1`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-12-app-version-footer-design.md`](../specs/2026-12-12-app-version-footer-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-12-app-version-footer.md`](../plans/2026-12-12-app-version-footer.md)
- **Changes Delivered:**
  - Created `src/components/AppFooter.tsx` reading `package.json#version` at build time and rendering `<footer className="mt-auto px-4 pt-2 pb-6 text-center text-[11px] text-slate-400">v{pkg.version}</footer>`.
  - Mounted `<AppFooter />` inside `RootLayout` (`src/app/layout.tsx`) and added unit + layout fallback tests in `tests/components/AppFooter.test.tsx`.
