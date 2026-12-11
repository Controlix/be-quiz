# Design Document: Flexible Quiz Registration Channels (`#A.5`)

- **Date:** 2026-12-11
- **Status:** Approved (Ready for Implementation Planning)
- **Author:** Team & AI Agent
- **Related ADRs:**
  - [ADR 0001: Use Next.js App Router and Server Actions](../../adr/0001-use-nextjs-and-server-actions.md)
  - [ADR 0002: Decouple Core Domain from Auxiliary Integrations](../../adr/0002-decouple-core-from-auxiliary-integrations.md)
  - [ADR 0003: Single Source of Truth for Client State](../../adr/0003-single-source-of-truth-for-client-state.md)
  - [ADR 0008: Role-Based Authorization over Granular Permissions](../../adr/0008-role-based-authorization-over-granular-permissions.md)
  - [ADR 0009: Versioned Prisma Migrate Workflow](../../adr/0009-versioned-prisma-migrate-workflow.md)
- **Roadmap Item:** [`#A.5` Flexible Quiz Registration Channels](../../roadmap.md#a-integrations--logistics)

---

## 1. Intent & Problem Statement

In **be-quiz**, teams currently only have an email-centric registration workflow (`Quiz.organizerEmail` + `mailto:` draft in `ActionToolbar`), even though pub quiz organizers frequently accept team signups via websites, Google Forms, Facebook events/pages, or non-URL channels (phone, WhatsApp, Facebook DM, or signing up at the bar).

Although `Quiz.registrationUrl` already exists in `prisma/schema.prisma`, `quizService.ts`, `visionService.ts`, and `QuizEntryForm.tsx` state, it is missing from manual entry and edit forms (`QuizMetadataFields.tsx`, `EditQuizDialog.tsx`, `updateQuizDetailsAction`), has no URL validation or sanitization, and is never displayed on `/quizzes/[id]` (`ActionToolbar.tsx`). Furthermore, non-URL signup instructions ("other means") have no schema field, form input, or AI Vision extraction support.

This design completes end-to-end support for **flexible, multi-channel quiz registration** across flyer scanning, manual quiz creation, collaborative editing, and the quiz detail action toolbar, while explicitly deferring client-side QR code decoding to a dedicated follow-up roadmap item.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals

- **Multi-Channel Data Model:** Retain `Quiz.organizerEmail` and `Quiz.registrationUrl`, and add one nullable `Quiz.registrationNote` (`String?`) column via a versioned Prisma migration (`ADR 0009`) for non-URL signup instructions (phone, WhatsApp, Facebook DM, in-person).
- **Safe, Shared URL & Input Validation:** Validate and normalize `registrationUrl` (`http:` / `https:` only, max 500 chars, auto-prepending `https://` for bare domains such as `forms.gle/abc`) and `registrationNote` (trimmed, max 300 chars) in pure `src/lib/` modules shared across client forms, Server Actions, domain services, and safe link rendering.
- **100% Shared Create & Edit Form Fields:** Expose `registrationUrl` and `registrationNote` alongside `organizerEmail` in `QuizMetadataFields.tsx` so `QuizEntryForm.tsx` and `EditQuizDialog.tsx` use identical fields, limits, and validation.
- **AI Vision Extraction:** Extend `visionService.ts` prompts (`Gemini` & `OpenAI`) and `parseVisionExtractionResponse` to extract `registrationUrl` (websites, Google Forms, Facebook) and `registrationNote` (non-URL signup methods), and document `registrationNote` in `docs/api/openapi.yaml`.
- **Clear Multi-Channel Detail Actions:** Upgrade `ActionToolbar.tsx` and `QuizDetailClient.tsx` to display every populated registration channel cleanly—an external registration link button (with platform hint such as `Google Formulier`, `Facebook`, or hostname), the existing `mailto:` button when applicable, and/or an inline instruction callout for `registrationNote`.

### Non-Goals

- **Client-Side QR Code Decoding:** Decoding QR pixel matrices from flyers (and disambiguating payment QRs such as Payconiq from signup QRs) is explicitly deferred to a follow-up roadmap item (`#A.6`).
- **New Capability Environment Flags:** `registrationUrl` and `registrationNote` are core `Quiz` metadata requiring no third-party SDKs or external services; `ENABLE_EMAIL_REGISTRATION` continues to gate only the `mailto:` helper (`ADR 0002`).
- **Dashboard List Card Changes:** `QuizCard.tsx` stays focused on schedule, location, team headcount, and registration/payment status badges.
- **Single-Channel Exclusive Mode:** Quizzes are not restricted to a single channel type; any combination of email, URL, and instructions can coexist.

### Anti-Goals

- **No Unsafe Link Schemes:** Never render unvalidated URLs (`javascript:`, `data:`, `vbscript:`) in `<a href>`. Both input validation and UI rendering must enforce `http:` / `https:`.
- **No Unaddressed `mailto:` Noise:** When `organizerEmail` is empty and a `registrationUrl` or `registrationNote` is configured, do not force an unaddressed `mailto:?subject=...` button ahead of the organizer's actual channel.
- **No Silent Field Loss on Existing Callers:** Extending `UpdateQuizMetadataInput` must keep new fields optional (`?: string | null`) so callers omitting them do not overwrite existing DB values, while `EditQuizDialog` passes `null` explicitly when a user clears a field.
- **No Client-to-Prisma Imports:** Client components must import validation/formatting helpers strictly from pure `src/lib/` modules rather than `src/services/quizService.ts` (which instantiates `PrismaClient`).
- **No New Runtime Dependencies:** Zero new npm dependencies are introduced.

---

## 3. Sizing & Approaches Considered

**Work Size:** Medium feature (~1 Prisma migration, 2 pure `src/lib/` modules, 2 service modules, 1 Server Action module, 5 UI components, OpenAPI/schema/roadmap docs, plus unit, action, and UI component tests).

### Approach 1: Multi-Channel Fields + AI Vision Extraction, Deferring QR Codes _(Selected)_

- **How it works:** Keep `organizerEmail` and `registrationUrl`, add `registrationNote`, expose all three in `QuizMetadataFields`, extract all three in `visionService`, and render all populated channels in `ActionToolbar`. Defer client-side QR decoding to `#A.6`.
- **Trade-offs:** Minimal 1-column migration, zero new dependencies, handles multi-channel flyers (e.g., email + website) cleanly without forcing users to pick one. Flyers whose _only_ signup info is an unprinted QR code will require pasting the link manually until `#A.6` ships.

### Approach 2: Multi-Channel Fields + Client-Side QR Decoding (`jsqr`) Now _(Rejected)_

- **How it works:** Add `jsqr` in `FlyerUploader.tsx` to scan full-resolution canvas `ImageData` before JPEG downscaling and filter out payment QRs.
- **Trade-offs:** Captures QR-only flyers automatically, but adds a new runtime dependency, canvas/heuristics complexity for multi-QR posters, and extra ADR/bundle overhead. Deferred by user decision.

### Approach 3: Single Primary-Channel Selector (`Email` | `Link` | `Other`) _(Dropped)_

- **How it works:** Replace separate fields with a channel-type dropdown and single value.
- **Trade-offs:** Forces users to discard one channel when flyers provide both an email and a Google Form/website, and clashes with the existing `organizerEmail` + `registrationUrl` columns.

---

## 4. ADR Compliance

| Accepted ADR                                             | Alignment Assessment                                                                                                                                                                           |
| :------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ADR 0001** (Next.js App Router & Server Actions)       | Mutations flow through `createQuizAction` and `updateQuizDetailsAction`; pure validation moves to `src/lib/quizValidation.ts` so client components never import Prisma-bound `quizService.ts`. |
| **ADR 0002** (Decouple Core from Auxiliary Integrations) | `registrationUrl` and `registrationNote` live in core `Quiz` domain with zero third-party runtime dependencies. `emailRegistration` capability continues gating only `mailto:`.                |
| **ADR 0003** (Single Source of Truth for Client State)   | `QuizDetailClient` keeps `quizDetails` as the single source of truth; `ActionToolbar` and `EditQuizDialog` receive props derived solely from `quizDetails`.                                    |
| **ADR 0008** (Coarse RBAC)                               | `updateQuizDetailsAction` enforces existing `isQuizLockedForUser(existingQuiz, currentMember.role)` (`USER` pre-start, `ADMIN` always).                                                        |
| **ADR 0009** (Versioned Prisma Migrate Workflow)         | Adds `registrationNote` via a committed Prisma migration under `prisma/migrations/`.                                                                                                           |
| **ADR 0011** (Testing Strategy & Scope Boundaries)       | All tests run deterministically under Vitest `environment: "node"` without `jsdom`.                                                                                                            |

**New-ADR Trigger Check:**

- _(a) New cross-cutting runtime dependency or backing mechanism?_ **No** — zero new packages or backing services.
- _(b) New or changed system-wide security, auth, deployment, or testing invariant?_ **No** — standard `http:`/`https:` URL validation and existing Node Vitest testing.
- _(c) Lasting multi-option architectural trade-off?_ **No** — extends established `Quiz` metadata and `QuizMetadataFields`/`ActionToolbar` patterns; QR decoding is deferred to `#A.6` without locking in a QR library.
- **Outcome:** **No new ADR required.**

---

## 5. Technical Design & Design Calls

### Builder Calls Made

1. **Pure Validation Module (`src/lib/quizValidation.ts`) [Our Call]:** Move `validateQuizFields` out of `src/services/quizService.ts` (which imports `prisma` from `src/lib/db.ts`) into `src/lib/quizValidation.ts`, and update `src/actions/quizActions.ts`, `src/components/QuizEntryForm.tsx`, `src/components/EditQuizDialog.tsx`, and `tests/ui/formValidation.test.ts` to import from `@/lib/quizValidation`. This keeps `ADR 0001` client/server boundaries clean, eliminates inline email validation duplication in the two forms, and avoids unused exports under `npm run knip:prod`.
2. **Service-Layer Strictness [Our Call]:** `createQuiz` and `updateQuizDetails` in `src/services/quizService.ts` validate/normalize `registrationUrl` via `normalizeRegistrationUrl` and throw if a direct caller passes an invalid/unsafe URL (rather than silently dropping it), while Server Actions continue returning `{ success: false, error }` upfront via `validateQuizFields`.
3. **Locked State Presentation in `ActionToolbar` [Our Call]:** When `isLocked` is `true` (after start time or when cancelled/archived for non-admin users), keep all registration links/email buttons/`registrationNote` hidden behind the `"Status vergrendeld na starttijd"` lock banner and display a neutral header subtitle (`isRegistered ? "Reeds officieel ingeschreven" : "Inschrijving afgesloten"`) so the header never instructs users to follow hidden instructions.
4. **Input Element Type for Bare Domains [Our Call]:** Use `type="text"` with `inputMode="url"` on `#quiz-registration-url-input` so native HTML5 `type="url"` validation does not block bare domains such as `forms.gle/abc` before `normalizeRegistrationUrl` prepends `https://` and displays Dutch error messages.

---

### 5.1 Database Schema (`prisma/schema.prisma`)

Add `registrationNote` directly below `registrationUrl` on `Quiz`:

```prisma
  organizerEmail   String?
  registrationUrl  String?
  registrationNote String?
```

Create a versioned Prisma migration (`prisma migrate dev --name add_quiz_registration_note`). Update `docs/database/schema.md` to reflect `registrationNote`.

### 5.2 Pure URL Normalization, Channel Hint & Validation Helpers

1. **`src/lib/registrationChannels.ts`** (pure, zero dependencies):
   - **`normalizeRegistrationUrl(raw?: string | null): { url: string | null; error?: string }`**:
     - Trim input. If empty/null/undefined, return `{ url: null }`.
     - Reject any string containing whitespace or ASCII control characters (`/[\s\u0000-\u001f\u007f]/`).
     - Scheme detection (preserving bare `host:port/path` inputs like `forms.gle:8080/abc`):
       - If `/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)`: allow only `http://` or `https://` (case-insensitive); reject other protocols (`ftp://`, etc.) with `"Inschrijflink moet beginnen met http:// of https://"`.
       - Else if `/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)/.test(trimmed)`: reject non-double-slash schemes (`javascript:`, `data:`, `mailto:`, `tel:`, `vbscript:`) with `"Inschrijflink moet beginnen met http:// of https://"`.
       - Else (bare domain, optionally with `:port`): prepend `https://`.
     - Parse with `new URL(candidate)`:
       - Verify `parsed.protocol === "http:" || parsed.protocol === "https:"`.
       - Reject embedded credentials (`parsed.username || parsed.password`) with `"Ongeldige inschrijflink (gebruik geen gebruikersnaam of wachtwoord in de URL)"`.
       - Verify hostname has at least two non-empty dot-separated labels (`const labels = parsed.hostname.split("."); labels.length >= 2 && labels.every((l) => l.length > 0)`), rejecting malformed hosts (`foo.`, `.foo`, `a..b`, `localhost`).
       - Verify normalized `parsed.toString().length <= 500` (returning `"Inschrijflink mag maximaal 500 tekens bevatten"` if exceeded).
       - On `TypeError` or validation failure, return `{ url: null, error: "Ongeldige inschrijflink (gebruik een geldige URL zoals https://...)" }`.
     - Return `{ url: parsed.toString() }`.
   - **`getSafeExternalUrl(raw?: string | null): string | null`**:
     - Calls `normalizeRegistrationUrl(raw)` and returns `result.url` (defensive UI guard before rendering `<a href>`).
   - **`getRegistrationChannelHint(url: string): string`**:
     - Wrap `new URL(url)` in `try/catch` (returning `"Externe link"` on malformed input).
     - Normalize `const cleanHost = parsed.hostname.toLowerCase().replace(/^www\./, "");` and `const pathname = parsed.pathname.toLowerCase();`:
       - `cleanHost === "forms.gle" || (cleanHost === "docs.google.com" && pathname.includes("/forms"))` → `"Google Formulier"`
       - `cleanHost === "facebook.com" || cleanHost.endsWith(".facebook.com") || cleanHost === "fb.com" || cleanHost === "fb.me"` → `"Facebook"`
       - Otherwise → `cleanHost` (e.g., `"devagant.be"`).

2. **`src/lib/quizValidation.ts`** (pure, zero Prisma imports):
   - Export `QuizValidationResult` and `validateQuizFields(data)` moved from `src/services/quizService.ts`.
   - Extend `validateQuizFields` to accept optional `registrationUrl?: string | null` and `registrationNote?: string | null`:
     - Validate `registrationUrl` via `normalizeRegistrationUrl(data.registrationUrl)` (setting `errors.registrationUrl` when `error` is present).
     - Validate `registrationNote`: if `data.registrationNote && data.registrationNote.trim().length > 300`, set `errors.registrationNote = "Inschrijfinstructies mogen maximaal 300 tekens bevatten"`.

### 5.3 Service Layer (`src/services/quizService.ts`)

- Remove `validateQuizFields` and `QuizValidationResult` from `src/services/quizService.ts` (moved to `src/lib/quizValidation.ts`).
- Add `registrationNote?: string` to `CreateQuizInput`, and `registrationNote?: string | null` to `UpdateQuizDetailsInput`.
- In `createQuiz`:
  - If `data.registrationUrl !== undefined`, run `normalizeRegistrationUrl(data.registrationUrl)`: throw `new Error(urlResult.error)` if `urlResult.error` is set; store `urlResult.url ?? undefined`.
  - Trim `data.registrationNote` (`data.registrationNote?.trim() || undefined`); throw if > 300 chars.
- In `updateQuizDetails`:
  - If `data.registrationUrl !== undefined`, run `normalizeRegistrationUrl(data.registrationUrl)`: throw `new Error(urlResult.error)` if `urlResult.error` is set; persist `urlResult.url`.
  - If `data.registrationNote !== undefined`, trim to `string | null` and throw if > 300 chars.
  - Only include `registrationUrl` / `registrationNote` in Prisma `data` when `!== undefined`.

### 5.4 Server Actions (`src/actions/quizActions.ts`)

1. **`createQuizAction(data: CreateQuizInput)`**:
   - Validate `title`, `location`, `organizerEmail`, `registrationUrl`, `registrationNote`, and `entryFee` via `validateQuizFields` from `@/lib/quizValidation`.
   - Normalize `registrationUrl` via `normalizeRegistrationUrl(data.registrationUrl).url ?? undefined` and trim `registrationNote` (`data.registrationNote?.trim() || undefined`) before calling `createQuiz`.
2. **`updateQuizDetailsAction(quizId, rawInput: UpdateQuizMetadataInput)`**:
   - Extend `UpdateQuizMetadataInput`:
     ```ts
     export interface UpdateQuizMetadataInput {
       title: string;
       startsAt: Date | string;
       location: string;
       organizerEmail: string | null;
       registrationUrl?: string | null;
       registrationNote?: string | null;
       entryFee: string | null;
     }
     ```
   - Extend `UpdateQuizDetailsActionResult` success `quiz` payload with `registrationUrl: string | null` and `registrationNote: string | null`.
   - **Order of operations (validate raw inputs before normalizing):**
     1. Run `validateQuizFields({ title, location, organizerEmail, registrationUrl: rawInput.registrationUrl, registrationNote: rawInput.registrationNote, entryFee })`; if invalid, return `{ success: false, error: Object.values(validation.errors)[0] }`.
     2. Normalize optional fields only when `!== undefined`:
        - `registrationUrl = rawInput.registrationUrl !== undefined ? normalizeRegistrationUrl(rawInput.registrationUrl).url : undefined`
        - `registrationNote = rawInput.registrationNote !== undefined ? (rawInput.registrationNote?.trim() ? rawInput.registrationNote.trim() : null) : undefined`
     3. Call `updateQuizDetails(quizId, { title, startsAt, location, organizerEmail, ...(registrationUrl !== undefined && { registrationUrl }), ...(registrationNote !== undefined && { registrationNote }), entryFee })`.
     4. Return `{ success: true, quiz: { id, title, startsAt, location, organizerEmail, registrationUrl: updated.registrationUrl, registrationNote: updated.registrationNote, entryFee } }`.

### 5.5 AI Vision Extraction (`src/services/visionService.ts` & `docs/api/openapi.yaml`)

1. Extend `VisionExtractionResult["data"]` with `registrationNote?: string`.
2. Update both Gemini and OpenAI prompts to request:
   - `registrationUrl`: website, Google Form (`forms.gle` / `docs.google.com/forms`), or Facebook event/page link for registration, or `null`.
   - `registrationNote`: non-URL registration instructions (e.g., phone number, WhatsApp number, Facebook DM, "inschrijven aan de toog"), or `null`, without duplicating an email or URL already placed in `organizerEmail` / `registrationUrl`.
3. Update `parseVisionExtractionResponse` with explicit string guards so non-string or whitespace-only values never throw or leak:
   - `registrationUrl`: `typeof parsed.registrationUrl === "string" ? parsed.registrationUrl.trim() || undefined : undefined`
   - `registrationNote`: `typeof parsed.registrationNote === "string" ? parsed.registrationNote.trim() || undefined : undefined`
4. Document `registrationNote` (`type: string, nullable: true`) in `docs/api/openapi.yaml` under `VisionExtractionResponse.properties.data.properties`.

### 5.6 Shared Form Fields & Entry/Edit Forms

1. **`src/components/QuizMetadataFields.tsx`**:
   - Add props:
     - `registrationUrl: string`, `onRegistrationUrlChange: (value: string) => void`
     - `registrationNote: string`, `onRegistrationNoteChange: (value: string) => void`
   - Render inputs cleanly inside the form:
     - `Inschrijf Email` (`id="quiz-organizer-email-input"`) and `Inschrijvingsgeld` (`id="quiz-entry-fee-input"`) remain in their grid.
     - `Inschrijflink (Website / Form / Facebook)` (`id="quiz-registration-url-input"`, `type="text"`, `inputMode="url"`, `maxLength={500}`, placeholder `"https://forms.gle/... of facebook.com/..."`).
     - `Andere inschrijfmanier / instructies` (`id="quiz-registration-note-input"`, `type="text"`, `maxLength={300}`, placeholder `"bv. WhatsApp 04xx..., Facebook DM, of aan de toog"`).
2. **`src/components/QuizEntryForm.tsx`**:
   - Add `registrationNote` state (`""`).
   - In `handleExtraction`: populate `registrationUrl` and `registrationNote` when present in `result.data`.
   - In `handleSubmit`: validate `title`, `location`, `organizerEmail`, `registrationUrl`, `registrationNote`, and `entryFee` using `validateQuizFields` from `@/lib/quizValidation`; normalize `registrationUrl` via `normalizeRegistrationUrl(registrationUrl).url ?? undefined` and pass `registrationUrl` + trimmed `registrationNote` to `createQuizAction`.
3. **`src/components/EditQuizDialog.tsx`**:
   - Extend `EditableQuizMetadata` with `registrationUrl?: string | null` and `registrationNote?: string | null`.
   - Initialize `registrationUrl` (`quiz.registrationUrl ?? ""`) and `registrationNote` (`quiz.registrationNote ?? ""`) inside `EditQuizDialogContent`.
   - Validate via `validateQuizFields` from `@/lib/quizValidation` on submit; normalize `registrationUrl: normalizeRegistrationUrl(registrationUrl).url` (`string | null`) and `registrationNote: registrationNote.trim() || null` and pass both to `onSave`.

### 5.7 Detail View & Action Toolbar (`QuizDetailClient.tsx` & `ActionToolbar.tsx`)

1. **`src/components/QuizDetailClient.tsx`**:
   - Track `registrationUrl` and `registrationNote` in `quizDetails` state (initialized from `quiz`, updated from `res.quiz` on save).
   - Pass `registrationUrl={quizDetails.registrationUrl || undefined}` and `registrationNote={quizDetails.registrationNote || undefined}` to `ActionToolbar` (and `quizDetails` to `EditQuizDialog`).
2. **`src/components/ActionToolbar.tsx`**:
   - Accept optional `registrationUrl?: string` and `registrationNote?: string`.
   - Compute:
     - `const safeRegistrationUrl = getSafeExternalUrl(registrationUrl);`
     - `const trimmedNote = registrationNote?.trim() || "";`
     - `const hasEmail = Boolean(organizerEmail?.trim());`
     - `const showEmailAction = emailRegistration && (hasEmail || (!safeRegistrationUrl && !trimmedNote));`
       _(Preserves existing behavior when `organizerEmail` is set or no channels are set, while suppressing an empty `mailto:?subject=...` button when the quiz specifies a link or non-email instructions without an organizer email.)_
   - Header subtitle inside `Ploeg Inschrijving` card:
     - `isRegistered`: `"Reeds officieel ingeschreven"`
     - `isLocked`: `"Inschrijving afgesloten"`
     - `safeRegistrationUrl && showEmailAction`: `"Kies een inschrijfmethode"`
     - `safeRegistrationUrl`: `"Schrijf in via externe link"`
     - `showEmailAction`: `"Stuur mail naar organisatie"`
     - `trimmedNote`: `"Volg inschrijfinstructies"`
     - Fallback: `"Status bijhouden voor het team"`
   - Inside `!isLocked` actions:
     - **External Link Button** (when `safeRegistrationUrl`):
       `<a href={safeRegistrationUrl} target="_blank" rel="noopener noreferrer">` displaying `"Schrijf Ploeg In (Open Link)"` (or `"Open Inschrijflink Opnieuw"` when `isRegistered`) + hint pill (`getRegistrationChannelHint(safeRegistrationUrl)` such as `Google Formulier`, `Facebook`, or domain).
     - **Email Button & Copy Helper** (when `showEmailAction`): existing `mailtoUrl` button and `Kopieer mailtekst` button.
     - **Instructions Callout** (when `trimmedNote`): compact info box labeled `"Inschrijfinstructies"` displaying `trimmedNote`.
     - **Confirm / Cancel Button**:
       - When `!isRegistered`: label is `"Ingeschreven? Bevestig registratie"` (channel-agnostic across email, link, instructions, or fallback).
       - When `isRegistered`: `"Inschrijving heropenen / annuleren"`.

---

## 6. Error Handling & Edge Cases

- **Unsafe URLs:** `javascript:alert(1)`, `data:text/html,...`, or `ftp://...` are rejected by `normalizeRegistrationUrl` during validation/service persistence and ignored by `getSafeExternalUrl` at render time.
- **Bare Domains & Ports:** User or AI entries like `forms.gle/abc123`, `www.facebook.com/events/123`, or `quiz.be:8080/signup` normalize cleanly to `https://...` (`www.facebook.com` resolves to `"Facebook"`).
- **Malformed Hostnames:** Single-label hosts (`localhost`) or empty-label hosts (`foo.`, `.foo`, `a..b`) are rejected.
- **Clearing Channels on Edit:** Clearing `registrationUrl` or `registrationNote` in `EditQuizDialog` sends `null`, clearing the column in PostgreSQL rather than leaving stale values.
- **Multiple Channels Together:** A flyer with both `organizerEmail` and `registrationUrl` (plus optional `registrationNote`) preserves and displays all populated channels side by side in `ActionToolbar`.
- **Capability Disabled (`emailRegistration = false`):** `mailto:` and `"Kopieer mailtekst"` stay hidden per `ADR 0002`, while `registrationUrl` and `registrationNote` remain visible as core registration info.

---

## 7. Review Focus & Testing Strategy

Every test runs in Vitest (`environment: "node"`) and targets real observable behavior, domain invariants, or security boundaries:

1. **URL & Validation Helpers (`tests/lib/registrationChannels.test.ts`, `tests/ui/formValidation.test.ts`):**
   - `normalizeRegistrationUrl` accepts `https://`, `http://`, auto-prepends `https://` for bare domains (`forms.gle/xyz`) and `host:port/path` (`quiz.be:8080/signup`), rejects `javascript:` / `data:` / `ftp:` / whitespace & control chars / embedded credentials (`user:pass@`) / missing or malformed dot-labels (`localhost`, `foo.`, `a..b`) / >500 chars, and returns `null` for empty inputs.
   - `getSafeExternalUrl` returns `null` for unsafe/malformed URLs and normalized string for valid URLs.
   - `getRegistrationChannelHint` identifies `Google Formulier` (`forms.gle`, `docs.google.com/forms`), `Facebook` (`facebook.com`, `www.facebook.com`, `fb.me`), stripped hostnames, and falls back to `"Externe link"` on malformed input.
   - `validateQuizFields` (imported from `@/lib/quizValidation`) validates `registrationUrl` and rejects `registrationNote` > 300 chars.
2. **Vision Parsing (`tests/services/visionService.test.ts`):**
   - Extracts trimmed `registrationUrl` and `registrationNote` from valid AI JSON payloads and omits empty, whitespace-only, null, or non-string JSON values cleanly.
3. **Server Actions (`tests/actions/createQuizAction.test.ts`, `tests/actions/editQuizDetailsAction.test.ts`):**
   - New `tests/actions/createQuizAction.test.ts`: `createQuizAction` persists normalized `registrationUrl` (e.g., `forms.gle/abc` → `https://forms.gle/abc`) and trimmed `registrationNote`, and rejects unsafe URLs / overlong notes.
   - `tests/actions/editQuizDetailsAction.test.ts`: `updateQuizDetailsAction` updates `registrationUrl` and `registrationNote`, clears them when passed `""` or `null`, preserves them when omitted (`undefined`), rejects unsafe URLs (before normalization), and respects `isQuizLockedForUser`.
4. **UI Component Tests (`tests/components/EditQuizDialog.test.tsx`, `tests/components/QuizEntryFormAdaptive.test.tsx`, `tests/components/QuizDetailEditTrigger.test.tsx`, `tests/components/ActionToolbarAdaptive.test.tsx`, `tests/ui/actionToolbarRegistration.test.tsx`):**
   - `EditQuizDialog` pre-populates `registrationUrl` (`#quiz-registration-url-input`) and `registrationNote` (`#quiz-registration-note-input`).
   - `QuizEntryFormAdaptive` verifies `#quiz-registration-url-input` and `#quiz-registration-note-input` render in `QuizEntryForm`.
   - `QuizDetailEditTrigger` verifies `QuizDetailClient` wires `registrationUrl` and `registrationNote` to `ActionToolbar` and `EditQuizDialog`.
   - `ActionToolbar` renders external link + platform hint when `registrationUrl` is set, suppresses empty `mailto:` when `organizerEmail` is absent and `registrationUrl`/`registrationNote` is present, shows `registrationNote` instructions, refuses unsafe `javascript:` URLs via `getSafeExternalUrl`, hides registration channels cleanly behind the lock banner with `"Inschrijving afgesloten"` when `isLocked={true}`, and keeps `emailRegistration: false` adaptive behavior intact.
5. **Full Verification Gate:**
   - `npm run check:all` (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) + `npm run db:migrate:status`.

---

## 8. Documentation Updates (Upon Implementation)

- `docs/roadmap.md`: Link `#A.5` to this spec/plan while in progress; archive upon release and add `#A.6` (Client-Side QR Code Decoding for Flyers) if desired.
- `docs/database/schema.md`: Add `registrationNote` to `Quiz` ERD and specification.
- `docs/api/openapi.yaml`: Add `registrationNote` to `VisionExtractionResponse`.
- `CHANGELOG.md`: Document release notes upon shipping.
