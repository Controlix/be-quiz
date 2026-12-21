# ADR 0019: Gemini Google Search Grounding for Venue & Address Lookup

**Date:** 2026-12-21  
**Status:** Accepted  
**Deciders:** Marc, Core Engineering Team

---

## Context & Problem Statement

In **be-quiz**, pub quiz flyers and manual quiz entries frequently contain incomplete, ambiguous, or slightly inaccurate venue and address strings across Belgium/Flanders:

- **Venue-only or dialect entries** omitting the street address (e.g., `"De Sjalet va Lebbeek"`, `"Zaal De Bron, Lede"`, `"De Spot Denderhoutem, Denderhoutem"`).
- **Generic room names paired with secondary campus addresses** without naming the underlying school or building (e.g., `"Turnzaal Opwijksestraat 22 9280 Lebbeke"`, where `Opwijksestraat 22` is the kindergarten/gym campus _Het Puzzeltje_ of _Gemeentelijke Basisschool De Puzzel_, whose main secretariat is at `Opwijksestraat 1A`).
- **Minor flyer house-number or postal-code omissions** (e.g., `"De Wattenfabriek, Solleveld 34, Herzele"` instead of `"Solleveld 35, 9550 Herzele"`).

We needed an optional, capability-gated (`ADR 0002`) server-side lookup mechanism to enrich AI flyer extraction (`POST /api/quizzes/extract`) and power an optional manual `"Zoek adres"` helper (`POST /api/locations/lookup`) without forcing validation on manual quiz saves.

## Decision Drivers

- **Accuracy on Temporary Events & Multi-Campus Venues:** Resolve seasonal/pop-up events listed on municipal websites (e.g. `lebbeke.be`) and verify secondary campus addresses listed on school websites without overwriting valid door numbers (`22` vs `1`).
- **Dialect & Fuzzy Belgian Venue Handling:** Resolve local Flemish/dialect names (`"De Sjalet va Lebbeek"`) and village-only hall names (`"Zaal De Bron, Lede"`).
- **Minimal Operational & Secret Footprint:** Avoid introducing a second Google Cloud API key/billing SKU or new external egress host when `GEMINI_API_KEY` (`generativelanguage.googleapis.com`) is already configured.
- **Core Domain Independence (`ADR 0002`):** Keep the core app functional with PostgreSQL and Next.js alone, with explicit opt-in capability gating (`ENABLE_ADDRESS_LOOKUP=true`).

## Considered Options

1. **Option 1: Gemini `gemini-3.5-flash-lite` with Live Google Search Grounding (`tools: [{ google_search: {} }]`) (Selected)**
   - _Pros:_ Searches live web pages (municipal, cultural center, and school sites), accurately resolving seasonal events (_De Sjalet va Lebbeek_ → _Grote Plaats, 9280 Lebbeke_), verifying secondary campus entrances (_Opwijksestraat 22_ → _Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)_), and catching official street numbers (_Solleveld 35, 9550 Herzele_). Reuses the existing `GEMINI_API_KEY` and `generativelanguage.googleapis.com` egress host (5,000 free search requests/month on Gemini Paid Tier 1) with zero new npm dependencies.
   - _Cons:_ Requires `GEMINI_API_KEY` on a Paid Tier 1 project (Search Grounding is unavailable on unpaid Free Tier keys), introduces ~1–3s LLM + search latency per lookup, and returns markdown-fenced non-deterministic JSON requiring strict schema parsing and graceful fallback. Also unavailable in OpenAI-only deployments lacking `GEMINI_API_KEY`.
2. **Option 2: Google Places API (New) Text Search (`places.googleapis.com`)**
   - _Pros:_ Fast (~300ms), deterministic JSON (`displayName`, `formattedAddress`, `types`), 5,000 free Pro requests/month, works independently of Gemini/OpenAI Vision provider choice.
   - _Cons:_ Strictly limited to permanent Google Maps business pins. Live testing against six real database venues demonstrated two failure modes: (a) unindexed seasonal pop-up `"De Sjalet va Lebbeek"` returned a false fuzzy match (`"De Frietchalet Dendermonde"` in another municipality), and (b) `"Turnzaal Opwijksestraat 22 9280 Lebbeke"` returned only the school's main office pin (`Opwijksestraat 1`), risking overwriting a valid gym entrance. Also required provisioning a separate `GOOGLE_PLACES_API_KEY` and egress host.
3. **Option 3: OpenStreetMap (Nominatim + Overpass)**
   - _Pros:_ Free with no API key or billing account.
   - _Cons:_ Weak fuzzy/dialect matching on informal Belgian venue names (`"De Sjalet va Lebbeek"`), incomplete rural hall POI coverage, and strict public rate limits (`1 req/sec`).
4. **Option 4: Flemish Official Address Registry (Geopunt / Vlaanderen CRAB)**
   - _Pros:_ Authoritative verification of Flemish street names, house numbers, and postal codes.
   - _Cons:_ Knows address parcels only—cannot resolve venue-only names (`"Zaal De Bron, Lede"`) or discover building/school context (`"Turnzaal"` → _GBS De Puzzel_).

## Decision Outcome

We chose **Option 1 (Gemini `gemini-3.5-flash-lite` with Live Google Search Grounding)** gated behind `ENABLE_ADDRESS_LOOKUP=true` and an active `GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`. Live validation proved that web-grounded search resolves all six real-world Belgian cases—including seasonal events and multi-campus buildings—while keeping operational complexity minimal by reusing our existing Gemini API key and egress configuration.

## Consequences

- **Positive:**
  - Zero new API keys, GCP Places SKUs, npm packages, or outbound egress hosts (`generativelanguage.googleapis.com` is already approved).
  - Resolves temporary/seasonal event locations and verifies secondary campus doors alongside standard permanent halls.
  - Core quiz creation, editing, and manual location entry remain 100% independent (`ADR 0002`) and unblocked when `ENABLE_ADDRESS_LOOKUP` is disabled or on lookup failure.
- **Negative / Trade-offs:**
  - Production instances using `ENABLE_ADDRESS_LOOKUP=true` must configure a Paid Tier 1 `GEMINI_API_KEY` (unpaid Free Tier keys cannot invoke `google_search` grounding).
  - OpenAI-only deployments (`OPENAI_API_KEY` without `GEMINI_API_KEY`) have `addressLookup: false` and hide the `"Zoek adres"` button cleanly.
  - Outputs are parsed via `stripMarkdownJsonFence` (`src/lib/jsonExtract.ts`) because `response_mime_type: "application/json"` is omitted alongside `google_search`.
- **Invariants Introduced:**
  - `src/features/addressLookup/` must never be imported by core domain services (`src/services/quizService.ts`, enforced by `tests/features/core-isolation.test.ts`).
  - `POST /api/locations/lookup` must enforce session authentication (`401`), non-`GUEST` authorization (`403`), capability gating (`501`), input bounds (`400`), and per-member PostgreSQL rate limiting (`address_lookup_member`, `429` + `Retry-After`) before calling Gemini.
  - Lookup failures or misses must never block manual quiz submission or fail `/api/quizzes/extract`.

## Validation & Confirmation

- Verified live against `generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent` with `tools: [{ google_search: {} }]` on real Belgian inputs (`"De Sjalet va Lebbeek"` and `"Turnzaal Opwijksestraat 22 9280 Lebbeke"`).
- Covered by unit tests (`tests/features/addressLookup/addressLookupService.test.ts` using recorded live responses), isolation tests (`tests/features/core-isolation.test.ts`), endpoint auth/rate-limit tests (`tests/api/locationsLookup.test.ts`, `tests/api/extract.test.ts`), and `npm run check:all`.
