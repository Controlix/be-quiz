# Archive: v2.21.0 Completed Venue Maps Integration & Physical Address Separation (`#A.3`)

- **Release Version:** `v2.21.0`
- **Release Date:** 2026-12-21
- **Focus:** Physical Address vs. Venue Name Separation, Clean Calendar/WhatsApp Sync, Optional Gemini Google Search Grounding Lookup, and Device-Aware 1-Tap Route Navigation

---

## Completed Items

### #A.3 Venue Maps Integration & Physical Address Separation

- **Original Backlog Item:** Section A, Item 3 (`#A.3`)
- **Status:** Completed in `v2.21.0`
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-21-venue-maps-address-separation-design.md`](../specs/2026-12-21-venue-maps-address-separation-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-21-venue-maps-address-separation.md`](../plans/2026-12-21-venue-maps-address-separation.md)
  - ADR: [`docs/adr/0019-gemini-search-grounding-for-address-lookup.md`](../../adr/0019-gemini-search-grounding-for-address-lookup.md)
- **Changes Delivered:**
  - **Prisma Schema Split & Data Migration (`prisma/schema.prisma`, `20261221232000_split_quiz_venue_and_address`):** Replaced `Quiz.location` with nullable `venueName` and `address` (`UPDATE "Quiz" SET "address" = "location"` prior to dropping `"location"`), enforcing atomically in `quizService.ts` and `quizActions.ts` that at least one location field remains non-empty across creations and partial updates.
  - **Pure Location, Validation & Navigation Helpers (`src/lib/quizLocation.ts`, `src/lib/quizValidation.ts`, `src/lib/jsonExtract.ts`):** Added normalization, display formatting (`"Turnzaal · Opwijksestraat 22, 9280 Lebbeke"`), calendar-location preference, iPadOS-aware platform detection (`Macintosh` + `maxTouchPoints > 1`), map navigation target resolution (`geo:0,0?q=` on Android, Google Maps Universal HTTPS Link on iOS/Desktop), and shared linear-time `stripMarkdownJsonFence`.
  - **Calendar & WhatsApp Formatting (`src/lib/ical.ts`, `src/features/calendar/shared/`, `src/lib/whatsapp.ts`):** Emits clean `address` in `.ics` `LOCATION` and Google Calendar payloads (with `Zaal: <venueName>` in descriptions when both exist) and omits `"te ..."` in WhatsApp messages when both are empty.
  - **Optional Gemini Google Search Grounding (`src/features/addressLookup/`, `src/app/api/locations/lookup/route.ts`, `src/app/api/quizzes/extract/route.ts`, `src/lib/addressLookupClient.ts`):** Added `addressLookup` capability (`ENABLE_ADDRESS_LOOKUP=true` + Paid Tier 1 `GEMINI_API_KEY`), `address_lookup_member` rate limiting (30/hr), post-OCR flyer enrichment, and the on-demand **"Zoek adres"** button in `QuizMetadataFields` (`QuizEntryForm` & `EditQuizDialog`).
  - **UI & 1-Tap Route Navigation (`src/components/QuizDetailClient.tsx`, `QuizCard.tsx`, `QuizzesDashboard.tsx`, `ActionToolbar.tsx`):** Added separate `venueName`/`address` spans, deterministic SSR 1-tap `Route` link on `/quizzes/[id]` (omitting app-switcher pill clutter), and clean display-only location text inside `QuizCard`'s single `<Link>`.
  - **Verification:** Passed `npm run check:all` (114 Vitest files / 552 tests, `typecheck`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`), `next build`, and `npm run test:e2e` (15/15 Playwright + Axe WCAG AA viewport tests).
