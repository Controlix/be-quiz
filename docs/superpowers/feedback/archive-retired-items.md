# Archive: Retired & Superseded Roadmap Items

This document records roadmap items that were intentionally **retired or superseded** rather than implemented, keeping `docs/roadmap.md` strictly focused on active priorities.

---

## Retired Items

### #12. Vercel Functions Storage & Serverless Bundle Optimization

- **Retired Date:** 2026-12-05
- **Original Backlog Item:** Part 1, Item 12 (Infrastructure / Storage Optimization)
- **Archived Analysis:** [`docs/deployment/archive/2026-11-15-vercel-functions-storage-analysis-optimization-plan.md`](../deployment/archive/2026-11-15-vercel-functions-storage-analysis-optimization-plan.md)
- **Reason for Retirement:**
  - Immediate quota pressure was resolved on 2026-11-23 via Vercel retention policies and manual deployment cleanup.
  - Following successful rollout and production validation of the Dokploy Compose stack (`v2.9.0`), **Dokploy / Docker** is now the preferred primary production deployment strategy, rendering Vercel Hobby Functions Storage optimization unnecessary.

### Low-ROI Testing Layers Excluded by ADR 0011

- **Retired / Excluded Date:** 2026-12-05
- **Governing ADR:** [`docs/adr/0011-testing-strategy-and-scope-boundaries.md`](../adr/0011-testing-strategy-and-scope-boundaries.md)
- **Excluded Items:**
  1. **Visual Screenshot Regression (`toHaveScreenshot`):** Excluded due to cross-OS font rendering diffs and high churn relative to UI risk.
  2. **Live AI Vision OCR CI Tests (Gemini / OpenAI):** Excluded due to recurring API token costs, PR secret requirements, and LLM non-determinism; parser & QR tests remain deterministic offline.
  3. **Load / Stress Testing (`k6` / Artillery):** Excluded as unnecessary for ~10 active team members; RSVP concurrency is already covered by PostgreSQL row-lock tests in Vitest.

### #B.3 Dynamic Capacity Icon for Player Count

- **Retired Date:** 2026-12-11
- **Original Backlog Item:** Part 2, Section B, Item 3 (`#B.3`)
- **Disposition:** Won't Do
- **Reason for Retirement:**
  - `QuizCard.tsx` already shows clear semantic status pills (`Ploeg vol`, `Nog X nodig`, `Ingeschreven`, `Geannuleerd`) alongside the `attending / maxTeamSize` count; replacing the static `👥` icon adds visual churn with negligible clarity gain.

### #D.2 Read-Only Fractional Star Rating Component

- **Retired Date:** 2026-12-12
- **Original Backlog Item:** Section D, Item 2 (`#D.2`)
- **Archived Spec:** [`docs/superpowers/specs/2026-11-15-fractional-star-rating-design.md`](../specs/2026-11-15-fractional-star-rating-design.md)
- **Disposition:** Won't Do
- **Reason for Retirement:**
  - Every read-only rating display in the app (`QuizCard.tsx` badge pill and `QuizRatingWidget.tsx` visitor card / team score footer) already renders an exact single star with decimal precision (`★ 4.3` via `toFixed(1)`), rather than rounded integer stars.
  - Adding a 5-star fractional bar would crowd the mobile `QuizCard` header and risk confusing voters when placed beneath the interactive 1–5 star buttons in `QuizRatingWidget`, while `#D.1` (Smart Historical Suggestion) remains deferred.

### #C.3 Member Contact Details & Privacy-Safe Editing

- **Retired Date:** 2026-12-24
- **Original Backlog Item:** Section C, Item 2 (`#C.3`)
- **Disposition:** Won't Do
- **Reason for Retirement:**
  - Strict privacy-by-design and zero personal data storage: the application intentionally avoids storing personal contact details (email addresses, phone numbers, GDPR overhead) in the database.
  - Team communications and contact sharing are naturally and securely handled out-of-band via WhatsApp.
