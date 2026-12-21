# Design Document: Venue Maps Navigation, Address Separation & Web-Grounded Address Lookup (`#A.3`)

- **Date:** 2026-12-21
- **Status:** Approved (Ready for Implementation)
- **Author:** Marc & AI Agent
- **Related ADRs:**
  - [ADR 0001: Use Next.js App Router and Server Actions](../../adr/0001-use-nextjs-and-server-actions.md)
  - [ADR 0002: Decouple Core Domain from Auxiliary Integrations](../../adr/0002-decouple-core-from-auxiliary-integrations.md)
  - [ADR 0003: Single Source of Truth for Client State](../../adr/0003-single-source-of-truth-for-client-state.md)
  - [ADR 0008: Role-Based Authorization over Granular Permissions](../../adr/0008-role-based-authorization-over-granular-permissions.md)
  - [ADR 0009: Versioned Prisma Migrate Workflow](../../adr/0009-versioned-prisma-migrate-workflow.md)
  - [ADR 0011: Testing Strategy and Scope Boundaries](../../adr/0011-testing-strategy-and-scope-boundaries.md)
  - [ADR 0013: Rate-Limiting and PIN-Abuse Architecture](../../adr/0013-rate-limiting-and-pin-abuse-architecture.md)
  - [ADR 0015: Hybrid Type-Aware ESLint, Vitest V8 Coverage & SonarQube Cloud CI](../../adr/0015-hybrid-eslint-coverage-and-sonarcloud-ci.md)
  - [ADR 0019: Gemini Google Search Grounding for Venue & Address Lookup](../../adr/0019-gemini-search-grounding-for-address-lookup.md) _(Proposed)_
- **Roadmap Item:** [`#A.3` Venue Maps Integration & Physical Address Separation](../../roadmap.md#a-integrations--logistics)

---

## 1. Intent & Problem Statement

In **be-quiz**, `Quiz.location` currently stores a single combined string (e.g., `"Turnzaal Opwijksestraat 22 9280 Lebbeke"`, `"De Wattenfabriek, Solleveld 34, Herzele"`, `"Zaal De Bron, Lede"`, `"De Sjalet va Lebbeek"`). This causes three practical problems:

1. **Broken Calendar Geocoding:** Google Calendar and `.ics` calendar apps fail to resolve locations when a room or hall prefix (like `"Turnzaal"`) precedes the street address.
2. **Manual Copy-Paste for Navigation:** Players must manually copy and paste addresses from the quiz detail screen into Google Maps, Apple Maps, or Waze.
3. **Incomplete or Unverified Flyer Locations:** Real pub quiz flyers frequently omit the street address (giving only `"Zaal De Bron, Lede"` or `"De Sjalet va Lebbeek"`), contain minor house-number errors (`Solleveld 34` instead of `35`), or mention a generic room (`"Turnzaal"`) at a secondary campus address (`Opwijksestraat 22, 9280 Lebbeke`) without naming the school (`Gemeentelijke Basisschool De Puzzel`, vestigingsplaats `Het Puzzeltje`).

At the same time, real-world usage shows that **most quizzes only have a street address** (no venue name), some have **both** a venue name and an address, and exceptional quizzes (e.g., `"Bij Peter thuis"`) have **only a venue name**.

This design cleanly separates **Physical Address (`address`)** from **Venue Name (`venueName`)** across PostgreSQL, forms, AI flyer extraction, calendar sync, WhatsApp sharing, and adds an optional **Gemini Google Search Grounding** lookup capability plus **device-aware 1-tap route navigation** on the quiz detail page.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals

- **Clean Two-Field Data Model (`address` + `venueName`):** Replace `Quiz.location` with nullable `address` and `venueName` columns on `Quiz`, migrating existing `location` values into `address` and enforcing that **at least one** (`address` or `venueName`) is non-empty.
- **Clean Calendar Sync (`address` First):** `.ics` export, "Add to Google Calendar" URL, and Shared Google Calendar API sync receive `address` whenever present (falling back to `venueName` only when `address` is empty), while placing `Zaal: <venueName>` in the event description when both exist.
- **Optional Web-Grounded Address Lookup (`ADR 0002`):** Introduce `addressLookup` (`ENABLE_ADDRESS_LOOKUP=true` + existing `GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`) backed by **Gemini `gemini-3.5-flash-lite` with `google_search` grounding** (`tools: [{ google_search: {} }]`):
  - Automatically runs right after AI flyer OCR (`POST /api/quizzes/extract`) to resolve missing street addresses (e.g., `"De Sjalet va Lebbeek"` → `"Grote Plaats, 9280 Lebbeke"`, `"Zaal De Bron, Lede"` → `"Kerkevijverstraat 19A, 9340 Lede"`), verify house numbers (`"De Wattenfabriek"` → `"Solleveld 35, 9550 Herzele"`), and discover building/school context without overwriting valid secondary campus numbers (`"Turnzaal"` + `"Opwijksestraat 22, 9280 Lebbeke"` → `"Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)"`, `"Opwijksestraat 22, 9280 Lebbeke"`).
  - Available on-demand via an optional **"Zoek adres"** button in `QuizMetadataFields` during manual quiz creation or editing, pre-filling the editable form fields (with a brief non-persisted context hint) for human confirmation before saving.
- **Device-Aware 1-Tap Route Navigation on Quiz Detail (`/quizzes/[id]`):** Whenever `address` is present, `QuizDetailClient` renders a **1-tap Route** trigger:
  - **Android** (no manual app override): `geo:0,0?q=<address>` triggers Android's native OS app chooser in 1 tap.
  - **iOS & Desktop** (or any user who sets a preference): HTTPS Universal Links for **Google Maps**, **Apple Maps**, or **Waze** (defaulting to Google Maps), with a compact preference switcher beside the button saved in `localStorage` so repeat taps remain 1 tap.

### Non-Goals

- **No Route Button on `QuizCard`:** Per user decision, dashboard cards (`/quizzes`) only display the formatted location text cleanly; route navigation lives exclusively on `/quizzes/[id]` (`QuizDetailClient`).
- **No Blocking Validation on Manual Entry:** Manual typing in `address` and `venueName` never requires external lookup approval; users can always save any non-empty `address` or `venueName` freely.
- **No Stored Coordinates (`latitude` / `longitude`):** Storing separate lat/lng columns risks stale coordinates if a user later edits `address` manually. Verified street addresses route accurately in all map apps and Google Calendar.
- **No New Runtime npm Packages or Separate Google Places Key:** Reuses Node's built-in `fetch` and the already-configured `GEMINI_API_KEY` (`generativelanguage.googleapis.com`).

### Anti-Goals

- **No Deprecated `location` Column Alongside New Columns:** Never retain `Quiz.location` alongside `venueName` and `address` as dual sources of truth.
- **No Client Exposure of `GEMINI_API_KEY`:** All Gemini search-grounding requests execute strictly server-side behind session authentication, non-GUEST checks, and per-member rate limiting.
- **No `quizService` Dependency on `src/features/addressLookup/`:** Core `quizService` remains 100% independent (`ADR 0002`); enrichment happens in `/api/quizzes/extract` and `/api/locations/lookup`.

---

## 3. Sizing & Approaches Considered

**Work Size:** Project / Medium-Large Feature (~1 versioned Prisma SQL migration, 2 pure `src/lib/` modules, validation & service/action updates, 1 new optional feature module `src/features/addressLookup/` + capability flag + rate-limit policy + `POST /api/locations/lookup` route, Vision prompt & route enrichment, iCal/Google Calendar/WhatsApp updates, 5 UI components, OpenAPI/schema/infra/deployment docs, and unit/integration/UI tests).

### Approach 1: Clean Schema Split + Gemini Search Grounding + Device-Aware 1-Tap Detail Navigation _(Selected)_

- **How it works:** Replace `Quiz.location` with `venueName?` + `address?`, backfill existing rows into `address`, add `addressLookup` (`ENABLE_ADDRESS_LOOKUP` using `GEMINI_API_KEY` + `tools: [{ google_search: {} }]`) for post-OCR enrichment and manual `"Zoek adres"` lookup, and render a device-aware 1-tap Route link (`geo:` on Android, Universal HTTPS Links + `localStorage` preference switcher on iOS/desktop) on `QuizDetailClient`.
- **Trade-offs:** Reuses existing `GEMINI_API_KEY` and `generativelanguage.googleapis.com` egress (5,000 free search grounding requests/month on Gemini Paid Tier 1; unavailable on unpaid Free Tier keys), resolves temporary events and multi-campus schools accurately from live municipal/school websites, and gracefully degrades if disabled or unconfigured.

### Approach 2: Google Places API (New) Text Search _(Rejected after Live Testing)_

- **How it works:** Query `places.googleapis.com/v1/places:searchText` with a new `GOOGLE_PLACES_API_KEY`.
- **Trade-offs:** Live `curl` tests against the 6 real Belgian venues showed Google Places failed on seasonal pop-up `"De Sjalet va Lebbeek"` (returning `"De Frietchalet Dendermonde"` in another city) and returned only the main secretariat pin (`Opwijksestraat 1`) instead of verifying secondary school campus `Opwijksestraat 22`. Also required provisioning a second GCP key and egress host.

### Approach 3: OpenStreetMap (Nominatim/Overpass) or Flemish Geopunt _(Rejected)_

- **How it works:** Query free OSM or Flemish CRAB APIs.
- **Trade-offs:** Geopunt cannot resolve venue-only names (`"Zaal De Bron, Lede"`) or school context; Nominatim struggles with dialect/informal Belgian venue names (`"De Sjalet va Lebbeek"`).

### Approach 4: Universal 3-App Popover Menu on Every Click _(Rejected)_

- **How it works:** Always open an in-app dropdown menu (Google Maps / Apple Maps / Waze) on every Route tap.
- **Trade-offs:** Forces two taps even on Android where `geo:` invokes the native OS app chooser in one tap.

---

## 4. ADR Compliance

| Accepted ADR                                             | Alignment Assessment                                                                                                                                                                                                                                                                                                                            |
| :------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ADR 0001** (Next.js App Router & Server Actions)       | Quiz mutations flow through `createQuizAction` and `updateQuizDetailsAction`; pure location formatting, validation, JSON fence stripping, and navigation URL builders live in `src/lib/` so client components never import Prisma-bound `src/services/`.                                                                                        |
| **ADR 0002** (Decouple Core from Auxiliary Integrations) | `addressLookup` is registered in `src/features/capabilities/` with explicit opt-in (`ENABLE_ADDRESS_LOOKUP === "true"` + `GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`). Core `quizService.ts` never imports `src/features/addressLookup/`. Disabled deployments hide `"Zoek adres"` cleanly and return `501` from `/api/locations/lookup`. |
| **ADR 0003** (Single Source of Truth for Client State)   | `QuizDetailClient` holds `quizDetails` (`venueName`, `address`) as its single state object; `ActionToolbar`, `EditQuizDialog`, and the Route section derive directly from `quizDetails`.                                                                                                                                                        |
| **ADR 0008** (Coarse RBAC)                               | `GUEST` read-only sessions are blocked (`403`) from `POST /api/locations/lookup` and quiz mutations; `USER` pre-start and `ADMIN` always rules remain unchanged.                                                                                                                                                                                |
| **ADR 0009** (Versioned Prisma Migrate Workflow)         | Schema change authored via `prisma migrate dev` with explicit SQL data migration from `location` to `address`.                                                                                                                                                                                                                                  |
| **ADR 0011** (Testing Strategy & Scope Boundaries)       | All unit, service, action, API contract, and `renderToStaticMarkup` UI tests run deterministically in Vitest `environment: "node"`.                                                                                                                                                                                                             |
| **ADR 0013** (Rate-Limiting Architecture)                | Adds `address_lookup_member` (`30` calls/hour) in `src/lib/rateLimit.ts` (`RateLimiterPrisma`) to protect Gemini Search Grounding quota against authenticated abuse.                                                                                                                                                                            |
| **ADR 0015** (Code Quality & Duplication Gates)          | Extracts shared `stripMarkdownJsonFence` into `src/lib/jsonExtract.ts` rather than duplicating fence-stripping logic across `visionService.ts` and `addressLookupService.ts`.                                                                                                                                                                   |

**New-ADR Trigger Check:**

- _(a) New cross-cutting runtime dependency or backing mechanism?_ **No** — zero new npm packages (`fetch` native), zero new API keys or egress hosts (reuses `GEMINI_API_KEY` + `generativelanguage.googleapis.com`), and capability gating follows **ADR 0002** directly.
- _(b) New or changed system-wide security, auth, deployment, or testing invariant?_ **No** — reuses existing session auth (`401`/`403`), `ADR 0013` PostgreSQL rate limiting, `ADR 0002` capability opt-in, and Node Vitest testing.
- _(c) Lasting multi-option architectural trade-off?_ **Yes** — selecting Gemini `google_search` grounding over Google Places API (New), OpenStreetMap, and Flemish Geopunt carries lasting operational trade-offs (Paid Tier 1 `GEMINI_API_KEY` requirement, non-OpenAI-only availability, web-grounded LLM JSON parsing, and non-overwrite campus door preservation).
- **Outcome:** **New ADR required and drafted:** [ADR 0019: Gemini Google Search Grounding for Venue & Address Lookup](../../adr/0019-gemini-search-grounding-for-address-lookup.md).

---

## 5. Detailed Technical Design

### Builder Calls Made

1. **Migrate Existing `Quiz.location` Rows Directly into `address` [Our Call]:** Existing production rows are predominantly addresses (or address-containing strings), so `UPDATE "Quiz" SET "address" = "location";` preserves 100% of existing data without brittle SQL regex heuristics; admins can move any exceptional venue-only entry to `venueName` via `EditQuizDialog`.
2. **Default Navigation App on iOS & Desktop (`"google"`) [Our Call]:** When `localStorage` (`be-quiz:nav-app`) has no override, iOS and Desktop default to `https://www.google.com/maps/search/?api=1&query=...` (never errors if no native app is installed), while the compact switcher beside the Route button lets any user save `"apple"` (`Apple Maps`) or `"waze"` (`Waze`) in one click for all future visits.
3. **Android `geo:` Link `target` Handling [Our Call]:** Android `geo:0,0?q=...` links omit `target="_blank"` (`opensNewTab: false`) because opening custom URI schemes in `_blank` can leave an empty browser tab behind on mobile Chrome/Samsung Internet, whereas HTTPS Universal Links (`google`, `apple`, `waze`) use `target="_blank" rel="noopener noreferrer"`.
4. **Dedicated `POST /api/locations/lookup` Route Handler [Our Call]:** Exposes manual `"Zoek adres"` lookup via a Route Handler (rather than a Server Action) so HTTP status semantics (`401`, `403`, `400`, `429` + `Retry-After`, `501`, `502`) match `/api/quizzes/extract` and are formally contracted in `docs/api/openapi.yaml`.
5. **Preserve `"location"` Key for Missing-Location Highlighting in Forms [Our Call]:** In `QuizEntryForm`, `EditQuizDialog`, and `visionService.missingFields`, keep `"location"` as the missing-field token when _both_ `address` and `venueName` are empty so form validation highlights the location section cleanly without falsely flagging an optional sub-field in red.
6. **Lookup Button Empty-State & Error Placement [Our Call]:** Disable `"Zoek adres"` when both `address` and `venueName` are empty; surface `found: false`, `429`, `502`, or network errors inline next to the lookup button (never clobbering the main submit `errorBanner` so manual saving remains unblocked).
7. **WhatsApp Fallback When Both Location Fields Are Omitted [Our Call]:** If a direct helper caller passes empty `venueName` and `address` to `generateWhatsAppShareUrl`, omit the `"te ..."` clause rather than emitting `"te !"`.
8. **Shared Pure JSON Fence Helper (`src/lib/jsonExtract.ts`) [Our Call]:** Extract `stripMarkdownJsonFence` from `src/services/visionService.ts` into `src/lib/jsonExtract.ts` so `visionService.ts` and `addressLookupService.ts` share one linear-time fence stripper without code duplication (`ADR 0015`).

---

### 5.1 Database Schema & Migration (`prisma/schema.prisma`)

In `model Quiz`:

```prisma
  durationMinutes  Int        @default(180)
  venueName        String?
  address          String?
  organizerEmail   String?
```

Create a versioned migration via `npm run db:migrate -- --name split_quiz_venue_and_address` and edit the generated `migration.sql` to preserve existing data cleanly:

```sql
ALTER TABLE "Quiz" ADD COLUMN "venueName" TEXT;
ALTER TABLE "Quiz" ADD COLUMN "address" TEXT;
UPDATE "Quiz" SET "address" = "location";
ALTER TABLE "Quiz" DROP COLUMN "location";
```

Update `docs/database/schema.md` to reflect `venueName` (`string, nullable`) and `address` (`string, nullable`).

---

### 5.2 Pure Location, Validation, JSON & Navigation Helpers (`src/lib/`)

#### 1. `src/lib/quizLocation.ts`

Pure module (zero server/Prisma imports):

- `QuizLocationParts`: `{ venueName?: string | null; address?: string | null }`
- `normalizeLocationParts(input: QuizLocationParts): { venueName: string | null; address: string | null }` — trims each string and maps empty strings to `null`.
- `hasValidQuizLocation(input: QuizLocationParts): boolean` — returns `true` iff `venueName` or `address` is non-empty after trimming.
- `formatQuizLocationDisplay(input: QuizLocationParts): string`:
  - Both present → `` `${venueName} · ${address}` ``
  - Only `address` → `address`
  - Only `venueName` → `venueName`
  - Neither → `""`
- `getCalendarLocation(input: QuizLocationParts): string`:
  - Returns normalized `address` if present, otherwise normalized `venueName`, otherwise `""`.
- `MapAppPreference = "google" | "apple" | "waze"` and `DevicePlatform = "android" | "ios" | "desktop"`.
- `detectDevicePlatform(userAgent: string, maxTouchPoints = 0): DevicePlatform`:
  - `/\bAndroid\b/i.test(userAgent)` → `"android"`
  - `/\b(iPhone|iPad|iPod)\b/i.test(userAgent)` or (`/\bMacintosh\b/i.test(userAgent)` && `maxTouchPoints > 1`) → `"ios"`
  - Otherwise → `"desktop"`
- `buildMapNavigationUrl(address: string, target: MapAppPreference | "geo"): string`:
  - `"geo"` → `` `geo:0,0?q=${encodeURIComponent(address)}` ``
  - `"google"` → `` `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` ``
  - `"apple"` → `` `https://maps.apple.com/?q=${encodeURIComponent(address)}` ``
  - `"waze"` → `` `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes` ``
- `resolveNavigationTarget(params: { address?: string | null; platform: DevicePlatform; preference?: MapAppPreference | null })`:
  - Returns `null` when `address` is empty/null after trimming.
  - When `preference` is `"google" | "apple" | "waze"`: `{ href: buildMapNavigationUrl(addr, preference), target: preference, opensNewTab: true }`.
  - When `platform === "android"` and no override: `{ href: buildMapNavigationUrl(addr, "geo"), target: "geo", opensNewTab: false }`.
  - Otherwise (`"ios"` or `"desktop"` without override): `{ href: buildMapNavigationUrl(addr, "google"), target: "google", opensNewTab: true }`.

#### 2. `src/lib/quizValidation.ts`

Update `validateQuizFields`:

- Accept `venueName?: string | null; address?: string | null; requireLocation?: boolean;` (default `requireLocation: true`).
- `venueName` trimmed > `120` chars → `errors.venueName = "Zaalnaam mag maximaal 120 tekens bevatten"`.
- `address` trimmed > `200` chars → `errors.address = "Adres mag maximaal 200 tekens bevatten"`.
- If `requireLocation` and `!hasValidQuizLocation(data)` → `errors.location = "Vul minstens een adres of zaalnaam in"`.

#### 3. `src/lib/jsonExtract.ts`

- Pure helper `stripMarkdownJsonFence(rawInput: string): string` (moved from `src/services/visionService.ts`), shared by `visionService.ts` and `addressLookupService.ts`.

---

### 5.3 Core Domain Services & Server Actions

- **`src/services/quizService.ts`**:
  - `CreateQuizInput`: replace `location: string` with `venueName?: string | null; address?: string | null;`. Normalize via `normalizeLocationParts`; throw `new Error("Vul minstens een adres of zaalnaam in")` if both are `null`.
  - `UpdateQuizDetailsInput`: replace `location?: string` with `venueName?: string | null; address?: string | null;`. Inside `updateQuizDetails`, normalize any provided `venueName` or `address` (`trim()` + empty string → `null`) via `normalizeLocationParts` _before_ merging with existing DB values (`undefined` retains existing value; `null` clears it), then validate `hasValidQuizLocation` so clearing the last remaining field throws `"Vul minstens een adres of zaalnaam in"`, while omitting both preserves existing values.
- **`src/actions/quizActions.ts`**:
  - `createQuizAction` and `updateQuizDetailsAction` accept `venueName` and `address` instead of `location`, validate via `validateQuizFields`, and return `{ id, title, startsAt, venueName, address, organizerEmail, registrationUrl, registrationNote, entryFee }` in `UpdateQuizDetailsActionResult`.

---

### 5.4 Calendar Export, Shared Google Calendar Sync & WhatsApp Share

- **`src/lib/ical.ts` (`generateIcsCalendar`, `generateGoogleCalendarUrl`)**:
  - Accept `{ venueName?: string | null; address?: string | null }`.
  - Set `LOCATION:` / URL `location=` strictly to `getCalendarLocation(quiz)` (clean `address` when available; fallback to `venueName` only when `address` is empty).
  - When both `venueName` and `address` are non-empty, include `Zaal: ${venueName}` inside `DESCRIPTION` / `details` so hall context is never lost in calendar apps.
- **`src/app/api/quizzes/[id]/calendar.ics/route.ts`**: Pass `{ venueName: quiz.venueName, address: quiz.address }`.
- **`src/features/calendar/shared/formatter.ts` & `subscriber.ts`**:
  - `formatGoogleCalendarPayload` accepts `venueName?: string | null; address?: string | null;`.
  - `payload.location = getCalendarLocation(quiz)`.
  - When both `venueName` and `address` are present, include `Zaal: ${venueName}` in `description`.
- **`src/lib/whatsapp.ts` (`generateWhatsAppShareUrl`)**:
  - Accept `{ id?: string; title: string; startsAt: Date; venueName?: string | null; address?: string | null }`.
  - Compute `locationText = formatQuizLocationDisplay(quiz)`; emit `te ${locationText}` when non-empty, or omit `"te ..."` cleanly (`🏆 Kwis: *${quiz.title}* op *${dateTimeStr}*!`) if empty.

---

### 5.5 Capability Registry, Rate Limit & Gemini Search-Grounded Address Lookup (`src/features/addressLookup/`)

#### 1. Capability Flag (`src/features/capabilities/`)

- `AppCapabilities` adds `addressLookup: boolean`.
- `getCapabilities(env)` sets:
  ```ts
  const hasGeminiKey = Boolean(
    env.GEMINI_API_KEY?.trim() || env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
  );
  // ...
  addressLookup: env.ENABLE_ADDRESS_LOOKUP === "true" && hasGeminiKey,
  ```
- Update all `AppCapabilities` literals in tests and `CapabilitiesProvider` defaults.

#### 2. Rate Limit (`src/lib/rateLimit.ts`)

- Add `"address_lookup_member"` to `RateLimitPolicyName`:
  ```ts
  address_lookup_member: {
    points: 30,
    duration: 3600,
    blockDuration: 3600,
    inMemoryBlockOnConsumed: 31,
    inMemoryBlockDuration: 3600,
  },
  ```

#### 3. Address Lookup Feature Module (`src/features/addressLookup/addressLookupService.ts`)

Isolated from `src/services/*` (`ADR 0002`):

- `lookupAddressWithGemini(input: { venueName?: string | null; address?: string | null }, geminiKey?: string): Promise<AddressLookupResult>`:
  - Builds clean query text from `input.venueName?.trim()` and `input.address?.trim()` (passing both labels explicitly in the prompt when both exist so generic rooms like `"Turnzaal"` and campus numbers like `"Opwijksestraat 22, 9280 Lebbeke"` stay grounded).
  - Calls `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent` with an `8000ms` `AbortController` timeout:
    - Headers: `Content-Type: application/json`, `x-goog-api-key: <apiKey>`.
    - Body:
      ```json
      {
        "contents": [{ "parts": [{ "text": "..." }] }],
        "tools": [{ "google_search": {} }]
      }
      ```
    - Note: Omit `generationConfig.response_mime_type` when `google_search` is attached; parse fenced/raw JSON via `stripMarkdownJsonFence`.
  - **Prompt & Output Contract:**
    - Instructs Gemini to search the live web for the Belgian/Flemish venue or address and return strict JSON `{ found: boolean, venueName: string | null, address: string | null, note: string | null }`:
      - `found`: `true` only when a real Belgian/Flemish address or public venue is verified via search; `false` if unverifiable.
      - `address`: clean street + house number (when applicable) + Belgian postal code + municipality (e.g., `"Grote Plaats, 9280 Lebbeke"`, `"Solleveld 35, 9550 Herzele"`, `"Opwijksestraat 22, 9280 Lebbeke"`). Must preserve a valid secondary campus house number (e.g., `Opwijksestraat 22` at GBS De Puzzel) when web sources confirm it belongs to the venue.
      - `venueName`: public venue/hall/school context when applicable (e.g., `"De Sjalet va Lebbeek"`, `"Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)"`, `"De Wattenfabriek"`, `"Zaal De Bron"`). Return `null` when the input is only a residential/generic street address with no named public venue.
      - `note`: concise optional Dutch context hint (e.g., `"Turnzaal van vestigingsplaats Het Puzzeltje van GBS De Puzzel"`), displayed inline in the form and not stored in DB.
  - **Response Normalization (`parseAddressLookupResponse(rawText, rawInput)`):**
    - Joins candidate text parts, runs `stripMarkdownJsonFence`, parses JSON safely.
    - Strips trailing `", België"` / `", Belgium"` from `address` if present (`cleanBelgianAddress`).
    - If `found === false` (or both `venueName` and `address` are null/empty): returns `{ ok: true, found: false, venueName: null, address: null, note: null }`.
    - If `rawInput.venueName` was non-empty and the model returned `venueName: null` while returning a verified `address` (e.g. a named private room), preserves `rawInput.venueName`.
    - Never throws on non-OK HTTP status (including `400`/`403` if key lacks Paid Tier search grounding), `AbortError` timeout, or malformed JSON: returns `{ ok: false, error: "..." }`. (Module-internal helpers such as `cleanBelgianAddress` stay unexported and `parseAddressLookupResponse` is called inside `addressLookupService.ts` to keep `knip:prod` clean.)

#### 4. Manual Lookup Route (`src/app/api/locations/lookup/route.ts`)

- `POST /api/locations/lookup` accepting JSON `{ venueName?: string | null; address?: string | null; query?: string | null }`:
  - Preserves `venueName` and `address` separately when supplied (treating legacy `{ query }` as `{ address: query }` fallback if both are omitted).
  1. `401` if `!sessionMember`
  2. `403` if `isGuestRole(sessionMember.role)`
  3. `501` if `!getCapabilities().addressLookup`
  4. `400` if both `venueName` and `address` (and fallback `query`) are empty after trimming, OR if `venueName.trim().length > 120`, `address.trim().length > 200`, or legacy `query.trim().length > 200`
  5. `429` (with `Retry-After`) if `!consumeRateLimit("address_lookup_member", sessionMember.id).allowed`
  6. Calls `lookupAddressWithGemini({ venueName, address })` and returns `200` `{ found: true, venueName, address, note }` or `{ found: false, venueName: null, address: null, note: null }`, and `502` on upstream HTTP/timeout/parse failure.

---

### 5.6 AI Vision Flyer Extraction (`src/services/visionService.ts` & `/api/quizzes/extract`)

- Update `VisionExtractionResult.data`: replace `location?: string` with `venueName?: string; address?: string;`.
- Update Gemini (`gemini-3.5-flash-lite` / `gemini-2.5-flash`) and OpenAI (`gpt-4o-mini`) prompts to request:
  - `venueName` (string or null — hall, room, school, café, or building name if printed on the flyer, e.g. `"Turnzaal"` or `"De Wattenfabriek"`, otherwise `null`)
  - `address` (string or null — clean street, house number, postal code, and city without room/hall prefixes, e.g. `"Opwijksestraat 22, 9280 Lebbeke"`, otherwise `null`)
- Backward-compatible parsing in `parseVisionExtractionResponse`:
  - Read `venueName` and `address`; if a model legacy-returns `location` without `venueName`/`address`, fall back to setting `address` (or `venueName` if no digits) so degraded model output still populates the form.
  - Flag `"location"` in `missingFields` only when **both** `venueName` and `address` are missing.
- In `POST /api/quizzes/extract` (`src/app/api/quizzes/extract/route.ts`):
  - Uses the existing `flyer_member` (15/hr) rate limit only—does **not** double-charge `address_lookup_member`.
  - If `getCapabilities().addressLookup` is `true` and `(extraction.data.venueName || extraction.data.address)` is present, invokes `lookupAddressWithGemini({ venueName: extraction.data.venueName, address: extraction.data.address })`.
  - When `result.ok && result.found`: updates `extraction.data.venueName` (if returned) and `extraction.data.address` (if returned), keeps `extraction.isValid` consistent with `missingFields.length === 0`, and includes `addressLookupNote: result.note ?? null` in the JSON response (documented in `docs/api/openapi.yaml`) so `QuizEntryForm` can display the same grounded context hint as manual lookup.
  - On miss/timeout/error: preserves the original AI-extracted `venueName` and `address` intact without failing the flyer upload.

---

### 5.7 UI Components

1. **`QuizMetadataFields.tsx`**:
   - Replace the single `Locatie / Zaal *` input with two inputs in a clean responsive layout:
     - **`Adres`** (`id="quiz-address-input"`, `maxLength={200}`, placeholder `"bv. Opwijksestraat 22, 9280 Lebbeke"`)
     - **`Zaal / Locatienaam (optioneel)`** (`id="quiz-venue-name-input"`, `maxLength={120}`, placeholder `"bv. Turnzaal, Zaal De Kring, Bij Peter thuis"`)
     - Subtle helper text: `"Vul minstens een adres of zaalnaam in."` (and red border highlight on both when `missingFields.includes("location")`).
   - When `useCapabilities().addressLookup` is `true` and `onLookupAddress` prop is provided by the parent form (`QuizEntryForm` & `EditQuizDialog`):
     - Render a compact secondary **"Zoek adres"** button (disabled when `disabled`, `isLookingUp`, or both `address.trim()` and `venueName.trim()` are empty) with loading spinner + inline non-blocking status/error line (displaying `lookupStatus` such as `note`, `"Adres aangevuld via Google Zoeken"`, `"Geen overeenkomst gevonden — vul handmatig aan"`, or `429`/`502`/network error feedback, never clobbering the main submit `errorBanner`).
2. **`QuizEntryForm.tsx` & `EditQuizDialog.tsx`**:
   - Maintain `address`, `venueName`, `isLookingUp`, and `lookupStatus` state separately in the parent form/dialog (replace `location` in `EditableQuizMetadata` and `UpdateQuizMetadataInput`).
   - Pre-fill `address`, `venueName`, and optional `addressLookupNote` from `POST /api/quizzes/extract` response in `QuizEntryForm`.
   - Validate `hasValidQuizLocation({ venueName, address })` + `validateQuizFields`.
   - Own `handleLookupAddress`: set `isLookingUp = true`, reset inside `finally`, call `POST /api/locations/lookup` with `{ venueName, address }`, apply returned `address`/`venueName` and `lookupStatus`, and guard form submission + `EditQuizDialog` close/cancel controls (`disabled={isSubmitting || isLookingUp}`) while in-flight. Clear `lookupStatus` whenever the user edits `address`/`venueName` or reopens/closes `EditQuizDialog`.
3. **`QuizzesDashboard.tsx` & `QuizCard.tsx`**:
   - Replace `location` prop with `venueName?: string | null` and `address?: string | null` on `DashboardQuizItem` and `QuizCardQuiz`.
   - Render `formatQuizLocationDisplay(quiz)` beside `MapPin` (`truncate`). **No navigation button on `QuizCard`.**
4. **`QuizDetailClient.tsx` & `ActionToolbar.tsx`**:
   - `QuizDetailClient` stores `venueName` and `address` inside `quizDetails` (`ADR 0003` single source of truth; remove `location` from `QuizDetailQuizInput`).
   - In the Meta Details Card:
     - Display `venueName` (in its own `<span>` when set) and `address` (in its own `<span>` when set, preserving exact text matching for E2E `a11y-viewports.spec.ts`) cleanly beside `MapPin`.
     - When `address` is non-empty, display the **1-tap Route** link (`<a href={navTarget.href} target={navTarget.opensNewTab ? "_blank" : undefined} rel="noopener noreferrer">Route</a>`) and a compact preference button/popover (`Google Maps` / `Apple Maps` / `Waze`, plus `"Standaard (Android)"` reset when overridden) persisted in `localStorage` under `be-quiz:nav-app` (guarded in `try/catch` and validated against `"google" | "apple" | "waze"`).
     - Read `navigator.userAgent` + `navigator.maxTouchPoints` + `localStorage` inside `useEffect` after mount so SSR and initial hydration stay deterministic (`buildMapNavigationUrl(address, "google")`), switching seamlessly on Android/saved preferences without hydration mismatch.
   - Replace `ActionToolbarProps.location` with `venueName?: string | null; address?: string | null`. `ActionToolbar` passes `{ title: quizTitle, startsAt: quizDate, durationMinutes, venueName, address }` to `generateGoogleCalendarUrl` and `{ id: quizId, title: quizTitle, startsAt: quizDate, venueName, address }` to `generateWhatsAppShareUrl`.

---

## 6. Documentation & Environment Sync Scope

When implementing `#A.3`, update:

- `prisma/schema.prisma` & `prisma/migrations/<timestamp>_split_quiz_venue_and_address/migration.sql`
- `docs/database/schema.md`
- `docs/api/openapi.yaml` (`POST /api/locations/lookup` placed after `/uploads/{path}:` so existing `tests/api/openapi-sync.test.ts` path slicing stays intact, plus `VisionExtractionResponse.data` `venueName`/`address`)
- `docs/infrastructure/backing-services.md` (note `generativelanguage.googleapis.com` also serves optional `ENABLE_ADDRESS_LOOKUP=true` Gemini Search Grounding)
- `docs/architecture/overview.md` (Capability Registry table + `src/features/addressLookup/`)
- `docs/deployment/overview.md`, `DEPLOYMENT.md`, `docker-compose.prod.yml` (`ENABLE_ADDRESS_LOOKUP` env passthrough; reuses `GEMINI_API_KEY`), and `.env.example` (`ENABLE_ADDRESS_LOOKUP=false`)
- Existing `location` and `AppCapabilities` callers across `tests/` (including `tests/e2e-browser/helpers/e2eDb.ts` so `npm run typecheck` and E2E pass)
- `docs/roadmap.md` (link spec/plan during work; archive on release per `documenting-feature-release`)

---

## 7. Testing Strategy & Review Focus

All tests run under Vitest `environment: "node"` (`ADR 0011`) without `jsdom`:

1. **Pure Location, JSON Fence & Navigation Unit Tests (`tests/unit/quizLocation.test.ts`, `tests/services/visionMarkdown.test.ts`):**
   - `normalizeLocationParts`, `hasValidQuizLocation`, `formatQuizLocationDisplay`, `getCalendarLocation` across all 4 combinations (both, address-only, venue-only, neither).
   - `detectDevicePlatform` across Android UAs, iPhone/iPad UAs, iPadOS `Macintosh` + `maxTouchPoints > 1`, and desktop UAs.
   - `resolveNavigationTarget`: Android default (`geo:0,0?q=...`, `opensNewTab: false`), iOS/Desktop default (`google`, `opensNewTab: true`), explicit overrides (`google`, `apple`, `waze`), and `null` when `address` is empty.
2. **Validation & Domain Service Tests (`tests/ui/formValidation.test.ts`, `tests/services/quizService.test.ts` [new], `tests/actions/createQuizAction.test.ts`, `tests/actions/editQuizDetailsAction.test.ts`, `tests/services/domain-events-emission.test.ts`):**
   - Reject creating or updating a quiz when both `venueName` and `address` are empty.
   - Allow address-only, venue-only, and both; verify partial updates preserve untouched field and reject clearing the last remaining field.
   - Verify `domainEvents`, Shared Google Calendar `formatter.ts`, and `ical.ts` output clean `address` in `LOCATION` (and `Zaal:` in `DESCRIPTION` when both exist), falling back to `venueName` when `address` is null, plus WhatsApp message formatting (including empty-location omission).
3. **Address Lookup Service, Isolation & Endpoint Tests (`tests/features/addressLookup/addressLookupService.test.ts`, `tests/features/core-isolation.test.ts`, `tests/api/locationsLookup.test.ts`, `tests/api/extract.test.ts`, `tests/api/openapi-sync.test.ts`):**
   - Mock `fetch` using **real recorded Gemini `gemini-3.5-flash-lite` Search Grounding JSON payloads** (including `De Sjalet va Lebbeek` → `Grote Plaats, 9280 Lebbeke` and `Turnzaal Opwijksestraat 22 9280 Lebbeke` → `Turnzaal Het Puzzeltje (Gemeentelijke Basisschool De Puzzel)`, `Opwijksestraat 22, 9280 Lebbeke`), plus `De Wattenfabriek`, `Zaal De Bron`, `De Spot`, `Zaal 't Kapelleken`, street-only `venueName: null`, `found: false`, timeouts, HTTP 400/403/500, and malformed outputs; verify `tools: [{ google_search: {} }]` and `x-goog-api-key` header in the request body/headers.
   - Extend `tests/features/core-isolation.test.ts` to assert `src/services/quizService.ts` does not import from `features/addressLookup` or `addressLookupService` (`ADR 0002`).
   - Verify `/api/locations/lookup` enforces `401` -> `403` (GUEST) -> `501` (disabled) -> `400` (empty or `venueName > 120` / `address > 200`) -> `429` (`Retry-After`) -> `200` (and `502` on upstream failure), preserves `{ venueName, address }` context, and never leaks `GEMINI_API_KEY`.
   - Verify `/api/quizzes/extract` enriches extracted locations and forwards `addressLookupNote` when `addressLookup` is enabled (without double-charging `address_lookup_member`) and preserves raw OCR when disabled or unmatched.
   - Update `tests/features/capabilities.test.ts`, `tests/features/CapabilitiesContext.test.tsx`, `tests/api/openapi-sync.test.ts` (asserting `/api/locations/lookup` `200`, `400`, `401`, `403`, `429`, `501`, `502`), and all `AppCapabilities` / `location` test callers (including `tests/e2e-browser/helpers/e2eDb.ts`).
4. **UI Markup Tests (`renderToStaticMarkup`):**
   - `QuizMetadataFields`: renders `Adres` and `Zaal / Locatienaam` inputs; renders `"Zoek adres"` only when `addressLookup` capability is `true` and `onLookupAddress` is wired.
   - `QuizCard`: renders formatted location cleanly without any route link or nested `<a>` tags inside the card.
   - `QuizDetailClient`: renders 1-tap Route link (`https://www.google.com/maps/search/?api=1&query=...` SSR default) when `address` is present, and omits it when only `venueName` is set.
5. **Migration, Database & Static Gate Verification:**
   - Verify `prisma migrate deploy` migrates pre-existing `Quiz.location` rows into `Quiz.address` without data loss and `prisma migrate diff` exits `0`.
   - Keep `src/` exports consumed (or module-internal where only needed locally) so `npm run check:all` (`knip` & `knip:prod`, `typecheck`, `test:coverage`, `lint`, `format:check`, `audit:check`, `scan:secrets`) passes cleanly.

**Review Focus:**

- Single Source of Truth (`Quiz.venueName` + `Quiz.address`, no duplicate `Quiz.location`).
- Clean separation between `src/services/` (Core) and `src/features/addressLookup/` (`ADR 0002`).
- Strict `address_lookup_member` rate limiting and zero `GEMINI_API_KEY` client exposure.
- Zero hydration mismatches or nested `<a>` tags in `QuizCard` / `QuizDetailClient`.
