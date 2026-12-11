# Flexible Quiz Registration Channels (`#A.5`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: NEVER run `git commit` without explicit user consent.

**Goal:** Enable capturing, editing, AI-extracting, and displaying flexible quiz registration channels (`organizerEmail`, `registrationUrl`, and `registrationNote`) across quiz creation, collaborative editing, and the quiz detail action toolbar, while deferring QR decoding to `#A.6`.

**Architecture:** Extract pure URL normalization/channel-hint helpers (`src/lib/registrationChannels.ts`) and pure field validation (`src/lib/quizValidation.ts`) with zero Prisma/server imports so client forms, Server Actions, and domain services share a single validation contract (`ADR 0001`). Extend `Quiz` with a nullable `registrationNote` column via a versioned Prisma migration (`ADR 0009`), extend AI Vision extraction prompts/parsing and OpenAPI docs, wire `registrationUrl` + `registrationNote` through `QuizMetadataFields` (`QuizEntryForm` & `EditQuizDialog`) and `QuizDetailClient` (`quizDetails` single source of truth, `ADR 0003`), and render safe multi-channel controls in `ActionToolbar` while keeping `emailRegistration` capability scoped strictly to `mailto:` (`ADR 0002`).

**Tech Stack:** Next.js 16 (App Router, React 19, Server Actions), TypeScript 6, Prisma 6 + PostgreSQL, Tailwind CSS v4, Vitest 5 (`environment: "node"`).

**Spec:** [`docs/superpowers/specs/2026-12-11-flexible-registration-channels-design.md`](../specs/2026-12-11-flexible-registration-channels-design.md)

## Global Constraints

- Zero new runtime npm dependencies (`package.json` runtime dependencies unchanged).
- Strict `http:` / `https:` URL allowlist at input validation, service persistence, and UI render time (`getSafeExternalUrl`), rejecting `javascript:`, `data:`, `vbscript:`, `mailto:`, `ftp:`, whitespace/control chars (`/[\s\u0000-\u001f\u007f]/`), embedded credentials (`user:pass@`), malformed dot-labels (`localhost`, `foo.`, `a..b`), and normalized URLs > 500 chars.
- `registrationNote` trimmed and capped at 300 chars.
- Client components (`"use client"`) must never import `src/services/quizService.ts` for validation (pure validation lives in `src/lib/quizValidation.ts`).
- `emailRegistration` capability gates only `mailto:` and `"Kopieer mailtekst"`; `registrationUrl` and `registrationNote` are core `Quiz` metadata and render regardless of `emailRegistration`.
- All Vitest tests run in `environment: "node"` using pure unit tests, DB-backed action tests, and `renderToStaticMarkup` (never `jsdom` or source-scraping regexes).
- Every exported symbol in `src/` must be used in production code so `npm run knip` and `npm run knip:prod` stay green.
- Never run `git commit` unless explicitly requested by the user.

## Review Focus

1. **Bare `host:port/path` & `www.facebook.com` normalization:** `forms.gle:8080/abc` must normalize to `https://forms.gle:8080/abc` (not be misclassified as an unsupported protocol), and `https://www.facebook.com/events/123` must resolve its hint to `"Facebook"` (not `"facebook.com"`).
2. **Control-character & credential phishing URLs:** Strings like `"java\nscript:alert(1)"`, `"java\u0001script:alert(1)"`, or `"https://google.com@evil.com"` must be rejected by `normalizeRegistrationUrl` and blocked by `getSafeExternalUrl`.
3. **Validate-before-normalize order on `updateQuizDetailsAction`:** Passing `"javascript:alert(1)"` to `updateQuizDetailsAction` must return `{ success: false, error }` rather than silently normalizing to `null`, while omitting `registrationUrl`/`registrationNote` (`undefined`) must preserve existing DB values.
4. **LLM non-string / whitespace JSON fields in `visionService`:** Receiving `{ registrationUrl: "   ", registrationNote: 123 }` from Gemini/OpenAI must ignore those invalid fields cleanly without throwing away valid `title`/`date`/`time` fields.
5. **Empty `mailto:` suppression vs fallback & locked-state `ActionToolbar`:** When `emailRegistration` is `true`, `organizerEmail` is absent, and `registrationUrl` or `registrationNote` IS present, `ActionToolbar` must suppress the unaddressed `mailto:` button; when all three are absent, it keeps `"Ingeschreven? Bevestig registratie"` (channel-agnostic across all paths); when `isLocked={true}`, channels stay hidden behind `"Status vergrendeld na starttijd"` with header subtitle `"Inschrijving afgesloten"`.

---

### Task 1: Pure URL Normalization, Channel Hint & Quiz Validation Helpers

**Files:**

- Create: `src/lib/registrationChannels.ts`
- Create: `src/lib/quizValidation.ts`
- Modify: `src/services/quizService.ts:61-97`
- Modify: `src/actions/quizActions.ts:3-9,28-33,120-125`
- Create: `tests/lib/registrationChannels.test.ts`
- Modify: `tests/ui/formValidation.test.ts`

**Interfaces:**

- Produces in `src/lib/registrationChannels.ts`:
  - `normalizeRegistrationUrl(raw?: string | null): { url: string | null; error?: string }`
  - `getSafeExternalUrl(raw?: string | null): string | null`
  - `getRegistrationChannelHint(url: string): string`
- Produces in `src/lib/quizValidation.ts`:
  - `QuizValidationResult`: `{ isValid: boolean; errors: Record<string, string> }`
  - `validateQuizFields(data: { title?: string; location?: string; organizerEmail?: string | null; registrationUrl?: string | null; registrationNote?: string | null; entryFee?: string | null }): QuizValidationResult`

- [x] **Step 1: Write failing unit tests for URL helpers and extended `validateQuizFields`**

Create `tests/lib/registrationChannels.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  normalizeRegistrationUrl,
  getSafeExternalUrl,
  getRegistrationChannelHint,
} from "../../src/lib/registrationChannels";

describe("registrationChannels helpers", () => {
  it("normalizes empty values to null", () => {
    expect(normalizeRegistrationUrl(undefined)).toEqual({ url: null });
    expect(normalizeRegistrationUrl(null)).toEqual({ url: null });
    expect(normalizeRegistrationUrl("   ")).toEqual({ url: null });
  });

  it("accepts http/https URLs and auto-prepends https:// for bare domains and host:port", () => {
    expect(normalizeRegistrationUrl("https://forms.gle/abc123")).toEqual({
      url: "https://forms.gle/abc123",
    });
    expect(normalizeRegistrationUrl("http://quiz.be/inschrijven")).toEqual({
      url: "http://quiz.be/inschrijven",
    });
    expect(normalizeRegistrationUrl("  forms.gle/xyz  ")).toEqual({
      url: "https://forms.gle/xyz",
    });
    expect(normalizeRegistrationUrl("quiz.be:8080/signup")).toEqual({
      url: "https://quiz.be:8080/signup",
    });
  });

  it("rejects unsafe schemes, whitespace/control chars, embedded credentials, malformed hosts, and >500 chars", () => {
    const unsafeInputs = [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "ftp://files.quiz.be/form",
      "mailto:info@quiz.be",
      "java\nscript:alert(1)",
      "java\u0001script:alert(1)",
      "https://evil .be",
      "https://google.com@evil.com/login",
      ["https://user", "pass@evil.com"].join(":"),
      "localhost",
      "https://foo.",
      "https://.foo",
      "https://a..b",
      `https://quiz.be/${"a".repeat(500)}`,
    ];

    for (const input of unsafeInputs) {
      const res = normalizeRegistrationUrl(input);
      expect(res.url).toBeNull();
      expect(res.error).toBeDefined();
      expect(getSafeExternalUrl(input)).toBeNull();
    }
  });

  it("returns normalized safe URL from getSafeExternalUrl for valid URLs", () => {
    expect(getSafeExternalUrl("forms.gle/team")).toBe("https://forms.gle/team");
  });

  it("derives channel hints including www.facebook.com and malformed fallback", () => {
    expect(getRegistrationChannelHint("https://forms.gle/abc")).toBe("Google Formulier");
    expect(getRegistrationChannelHint("https://docs.google.com/forms/d/e/123/viewform")).toBe(
      "Google Formulier"
    );
    expect(getRegistrationChannelHint("https://www.facebook.com/events/123")).toBe("Facebook");
    expect(getRegistrationChannelHint("https://m.facebook.com/quiz")).toBe("Facebook");
    expect(getRegistrationChannelHint("https://fb.me/quiz")).toBe("Facebook");
    expect(getRegistrationChannelHint("https://www.devagant.be/inschrijven")).toBe("devagant.be");
    expect(getRegistrationChannelHint("not-a-url")).toBe("Externe link");
  });
});
```

Update `tests/ui/formValidation.test.ts` to import `validateQuizFields` from `../../src/lib/quizValidation` and add tests for `registrationUrl` (accepts valid/bare domain, rejects `javascript:alert(1)` and >500 chars) and `registrationNote` (accepts <= 300 chars, rejects > 300 chars).

- [x] **Step 2: Run the new/updated unit tests to verify they fail**

Run: `npx vitest run tests/lib/registrationChannels.test.ts tests/ui/formValidation.test.ts`
Expected: FAIL (modules `src/lib/registrationChannels` and `src/lib/quizValidation` do not exist yet).

- [x] **Step 3: Implement `src/lib/registrationChannels.ts` and `src/lib/quizValidation.ts`, and update callers**

1. Create `src/lib/registrationChannels.ts` implementing `normalizeRegistrationUrl`, `getSafeExternalUrl`, and `getRegistrationChannelHint` per Spec §5.2 (including `/[\s\u0000-\u001f\u007f]/` check, scheme vs `:port` detection, `parsed.username || parsed.password` rejection, dot-label check, 500-char ceiling on normalized URL, `www.` stripping before Facebook matching, and `try/catch` fallback `"Externe link"`).
2. Create `src/lib/quizValidation.ts` moving `QuizValidationResult` and `validateQuizFields` from `src/services/quizService.ts` and adding `registrationUrl` validation (via `normalizeRegistrationUrl`) and `registrationNote` (`> 300` trimmed chars error `"Inschrijfinstructies mogen maximaal 300 tekens bevatten"`).
3. Remove `QuizValidationResult` and `validateQuizFields` from `src/services/quizService.ts`.
4. Update `src/actions/quizActions.ts` to import `validateQuizFields` from `@/lib/quizValidation`.

- [x] **Step 4: Run tests and typecheck to verify Task 1 passes**

Run: `npx vitest run tests/lib/registrationChannels.test.ts tests/ui/formValidation.test.ts && npm run typecheck`
Expected: PASS (all tests green, zero TS errors).

---

### Task 2: Prisma Migration (`Quiz.registrationNote`), Service Layer & Server Actions

**Files:**

- Modify: `prisma/schema.prisma:65-89`
- Create: `prisma/migrations/<timestamp>_add_quiz_registration_note/migration.sql`
- Modify: `src/services/quizService.ts`
- Modify: `src/actions/quizActions.ts`
- Create: `tests/actions/createQuizAction.test.ts`
- Modify: `tests/actions/editQuizDetailsAction.test.ts`

**Interfaces:**

- Consumes: `normalizeRegistrationUrl` (`src/lib/registrationChannels.ts`), `validateQuizFields` (`src/lib/quizValidation.ts`).
- Produces:
  - `Quiz.registrationNote: string | null` on Prisma `Quiz` model.
  - `CreateQuizInput` (`src/services/quizService.ts`): adds `registrationNote?: string`.
  - `UpdateQuizDetailsInput` (`src/services/quizService.ts`): adds `registrationNote?: string | null`.
  - `UpdateQuizMetadataInput` (`src/actions/quizActions.ts`): adds optional `registrationUrl?: string | null` and `registrationNote?: string | null`.
  - `UpdateQuizDetailsActionResult` (`src/actions/quizActions.ts`): adds `registrationUrl: string | null` and `registrationNote: string | null` on `quiz` in the `{ success: true }` branch.

- [x] **Step 1: Add `registrationNote String?` to `prisma/schema.prisma` and create versioned migration**

Edit `prisma/schema.prisma` right below `registrationUrl String?` to add `registrationNote String?`.

Run:

```bash
npx prisma migrate dev --name add_quiz_registration_note
DATABASE_URL="postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test" npx prisma migrate deploy
```

Expected: Migration SQL generated under `prisma/migrations/`, Prisma client regenerated with `registrationNote: string | null`, and test DB schema migrated.

- [x] **Step 2: Write failing action tests in `tests/actions/createQuizAction.test.ts` and `tests/actions/editQuizDetailsAction.test.ts`**

Create `tests/actions/createQuizAction.test.ts` (mocking `next/cache` `revalidatePath`, spying on `auth.getSessionMember`, resetting rate limits or using fresh test member per test, cleaning up created quizzes/members in `afterEach`):

- Test 1: `createQuizAction` persists normalized `registrationUrl` (`"forms.gle/abc123"` → `"https://forms.gle/abc123"`) and trimmed `registrationNote` (`"  Via WhatsApp 0470...  "` → `"Via WhatsApp 0470..."`) into PostgreSQL.
- Test 2: `createQuizAction` rejects `"javascript:alert(1)"` and overlong `registrationNote` (`"A".repeat(301)`) without creating a quiz row.

Extend `tests/actions/editQuizDetailsAction.test.ts`:

- Update `futureQuiz` fixture or add tests verifying:
  - `updateQuizDetailsAction` updates `registrationUrl` (normalizing `"forms.gle/updated"` → `"https://forms.gle/updated"`) and `registrationNote`, and returns both on `res.quiz`.
  - Passing `registrationUrl: ""` and `registrationNote: "   "` clears both to `null` in DB.
  - Omitting `registrationUrl` and `registrationNote` (`undefined`) preserves existing non-null DB values.
  - Passing `registrationUrl: "javascript:alert(1)"` returns `{ success: false, error: "Inschrijflink moet beginnen met http:// of https://" }` without overwriting the existing `registrationUrl`.

- [x] **Step 3: Run action tests to verify they fail**

Run: `npx vitest run tests/actions/createQuizAction.test.ts tests/actions/editQuizDetailsAction.test.ts`
Expected: FAIL (`registrationNote` not yet persisted/returned, `registrationUrl` not normalized/validated).

- [x] **Step 4: Update `src/services/quizService.ts` and `src/actions/quizActions.ts`**

1. In `src/services/quizService.ts`:
   - Import `normalizeRegistrationUrl` from `@/lib/registrationChannels`.
   - Add `registrationNote?: string` to `CreateQuizInput` and `registrationNote?: string | null` to `UpdateQuizDetailsInput`.
   - In `createQuiz`: normalize `data.registrationUrl` via `normalizeRegistrationUrl(data.registrationUrl)` (throw `new Error(urlCheck.error)` if `urlCheck.error`), trim `data.registrationNote` (throw if > 300 chars), and persist both.
   - In `updateQuizDetails`: when `data.registrationUrl !== undefined`, normalize via `normalizeRegistrationUrl` (throw on `.error`) and persist `urlCheck.url`; when `data.registrationNote !== undefined`, trim to `string | null` (throw if > 300 chars) and persist.
2. In `src/actions/quizActions.ts`:
   - Import `normalizeRegistrationUrl` from `@/lib/registrationChannels`.
   - In `createQuizAction`: pass `registrationUrl` and `registrationNote` to `validateQuizFields`; pass normalized `registrationUrl` (`?? undefined`) and trimmed `registrationNote` (`|| undefined`) to `createQuiz`.
   - Extend `UpdateQuizMetadataInput` and `UpdateQuizDetailsActionResult` with `registrationUrl?: string | null` / `registrationNote?: string | null` (input) and `registrationUrl: string | null` / `registrationNote: string | null` (result `quiz`).
   - In `updateQuizDetailsAction`: run `validateQuizFields` on raw inputs _before_ normalizing `registrationUrl` (`!== undefined`) and `registrationNote` (`!== undefined`), pass defined fields to `updateQuizDetails`, and return `registrationUrl: updated.registrationUrl` and `registrationNote: updated.registrationNote`.

- [x] **Step 5: Run action & quota tests to verify Task 2 passes**

Run: `npx vitest run tests/actions/createQuizAction.test.ts tests/actions/editQuizDetailsAction.test.ts tests/integration/antiAbuseQuotas.test.ts`
Expected: PASS.

---

### Task 3: AI Vision Extraction & OpenAPI Contract Sync

**Files:**

- Modify: `src/services/visionService.ts:1-68,131,194`
- Modify: `docs/api/openapi.yaml:326-355`
- Modify: `tests/services/visionService.test.ts`

**Interfaces:**

- Produces in `src/services/visionService.ts`:
  - `VisionExtractionResult["data"]` adds `registrationNote?: string`.
  - `parseVisionExtractionResponse(rawInput: string): VisionExtractionResult` extracts trimmed `registrationUrl` and `registrationNote` with string-type guards.

- [x] **Step 1: Write failing tests in `tests/services/visionService.test.ts`**

Add tests to `tests/services/visionService.test.ts`:

- Extracts trimmed `registrationUrl` (`"https://forms.gle/abc"`) and `registrationNote` (`"Inschrijven via WhatsApp op 0470 12 34 56"`) from valid JSON output.
- Ignores `null`, whitespace-only (`"   "`), and non-string (`123`, `{}`) values for `registrationUrl` and `registrationNote` without failing extraction of `title`/`date`/`time`/`location`/`maxTeamSize`.

- [x] **Step 2: Run vision tests to verify they fail**

Run: `npx vitest run tests/services/visionService.test.ts`
Expected: FAIL (`registrationNote` missing from `result.data`, whitespace not trimmed/omitted).

- [x] **Step 3: Update `src/services/visionService.ts` and `docs/api/openapi.yaml`**

1. In `src/services/visionService.ts`:
   - Add `registrationNote?: string` to `VisionExtractionResult["data"]`.
   - In `parseVisionExtractionResponse`, parse `registrationUrl` and `registrationNote` with `typeof x === "string" ? x.trim() || undefined : undefined`.
   - Update both Gemini (`line 131`) and OpenAI (`line 194`) JSON extraction prompts to include `registrationUrl` (website, Google Form, or Facebook signup link, or `null`) and `registrationNote` (non-URL signup instructions such as phone, WhatsApp, Facebook DM, or in-person registration, or `null` — without duplicating email/URL).
2. In `docs/api/openapi.yaml`:
   - Add `registrationNote` (`type: string`, `nullable: true`, example `"Via WhatsApp naar 0470 12 34 56 of aan de toog"`) under `VisionExtractionResponse.properties.data.properties`.

- [x] **Step 4: Run vision and OpenAPI sync tests**

Run: `npx vitest run tests/services/visionService.test.ts tests/api/openapi-sync.test.ts`
Expected: PASS.

---

### Task 4: Shared Form Fields, Entry Form & Edit Dialog

**Files:**

- Modify: `src/components/QuizMetadataFields.tsx`
- Modify: `src/components/QuizEntryForm.tsx`
- Modify: `src/components/EditQuizDialog.tsx`
- Modify: `tests/components/EditQuizDialog.test.tsx`
- Modify: `tests/components/QuizEntryFormAdaptive.test.tsx`

**Interfaces:**

- Consumes: `validateQuizFields` (`src/lib/quizValidation.ts`), `normalizeRegistrationUrl` (`src/lib/registrationChannels.ts`).
- Produces:
  - `QuizMetadataFieldsProps` adds `registrationUrl: string`, `onRegistrationUrlChange: (value: string) => void`, `registrationNote: string`, `onRegistrationNoteChange: (value: string) => void`.
  - `EditableQuizMetadata` (`src/components/EditQuizDialog.tsx`) adds `registrationUrl?: string | null` and `registrationNote?: string | null`.

- [x] **Step 1: Write failing component tests in `tests/components/EditQuizDialog.test.tsx` and `tests/components/QuizEntryFormAdaptive.test.tsx`**

1. In `tests/components/EditQuizDialog.test.tsx`:
   - Extend `sampleQuiz` with `registrationUrl: "https://forms.gle/herfst"`, `registrationNote: "Of via WhatsApp bij Marc"` and assert both inputs (`id="quiz-registration-url-input"` and `id="quiz-registration-note-input"`) render with their pre-populated values.
   - Assert null `registrationUrl` / `registrationNote` render cleanly as empty values (`""`) without errors.
2. In `tests/components/QuizEntryFormAdaptive.test.tsx`:
   - Assert `quiz-registration-url-input` and `quiz-registration-note-input` render in `QuizEntryForm`.

- [x] **Step 2: Run component tests to verify they fail**

Run: `npx vitest run tests/components/EditQuizDialog.test.tsx tests/components/QuizEntryFormAdaptive.test.tsx`
Expected: FAIL (inputs `quiz-registration-url-input` and `quiz-registration-note-input` do not exist yet).

- [x] **Step 3: Update `QuizMetadataFields.tsx`, `QuizEntryForm.tsx`, and `EditQuizDialog.tsx`**

1. In `src/components/QuizMetadataFields.tsx`:
   - Add `registrationUrl`, `onRegistrationUrlChange`, `registrationNote`, and `onRegistrationNoteChange` props.
   - Render `#quiz-registration-url-input` (`type="text"`, `inputMode="url"`, `maxLength={500}`, placeholder `"https://forms.gle/... of facebook.com/..."`, label `"Inschrijflink (Website / Form / Facebook)"`) and `#quiz-registration-note-input` (`type="text"`, `maxLength={300}`, placeholder `"bv. WhatsApp 04xx..., Facebook DM, of aan de toog"`, label `"Andere inschrijfmanier / instructies"`).
2. In `src/components/QuizEntryForm.tsx`:
   - Add `registrationNote` state (`""`), populate from `handleExtraction` (`if (result.data.registrationNote) setRegistrationNote(result.data.registrationNote)`), pass both to `<QuizMetadataFields>`.
   - Compute `formattedEntryFee = formatStructuredEntryFee(entryFeeAmount, entryFeeUnit)` before validation (prior to `setLoading(true)`), replace inline email regex in `handleSubmit` with `validateQuizFields({ title, location, organizerEmail, registrationUrl, registrationNote, entryFee: formattedEntryFee })` from `@/lib/quizValidation`, normalize `registrationUrl` via `normalizeRegistrationUrl(registrationUrl).url ?? undefined`, and pass trimmed `registrationNote` (`|| undefined`) to `createQuizAction`.
3. In `src/components/EditQuizDialog.tsx`:
   - Extend `EditableQuizMetadata` with `registrationUrl?: string | null` and `registrationNote?: string | null`.
   - Initialize `registrationUrl` (`quiz.registrationUrl ?? ""`) and `registrationNote` (`quiz.registrationNote ?? ""`) in `EditQuizDialogContent`.
   - Replace inline email regex in `handleSubmit` with `validateQuizFields` from `@/lib/quizValidation`; pass `registrationUrl: normalizeRegistrationUrl(registrationUrl).url` and `registrationNote: registrationNote.trim() || null` to `onSave`.

- [x] **Step 4: Run component tests and typecheck**

Run: `npx vitest run tests/components/EditQuizDialog.test.tsx tests/components/QuizEntryFormAdaptive.test.tsx && npm run typecheck`
Expected: PASS.

---

### Task 5: Multi-Channel `ActionToolbar` & `QuizDetailClient` Wiring

**Files:**

- Modify: `src/components/ActionToolbar.tsx`
- Modify: `src/components/QuizDetailClient.tsx`
- Modify: `tests/components/ActionToolbarAdaptive.test.tsx`
- Modify: `tests/ui/actionToolbarRegistration.test.tsx`
- Modify: `tests/components/QuizDetailEditTrigger.test.tsx`

**Interfaces:**

- Consumes: `getSafeExternalUrl`, `getRegistrationChannelHint` (`src/lib/registrationChannels.ts`).
- Produces:
  - `ActionToolbarProps` adds optional `registrationUrl?: string` and `registrationNote?: string`.

- [x] **Step 1: Write failing tests in `ActionToolbarAdaptive.test.tsx`, `actionToolbarRegistration.test.tsx`, and `QuizDetailEditTrigger.test.tsx`**

1. In `tests/components/ActionToolbarAdaptive.test.tsx`:
   - Verify when `emailRegistration: false` and `registrationUrl: "https://forms.gle/test"` + `registrationNote: "Via toog"` are passed, `ActionToolbar` STILL renders the external link (`href="https://forms.gle/test"`, `"Google Formulier"`, `"Schrijf Ploeg In (Open Link)"`) and `"Via toog"`, while hiding mail controls.
   - Verify unsafe `registrationUrl: "javascript:alert(1)"` does NOT render `<a` with `javascript:` or `"Schrijf Ploeg In (Open Link)"`.
2. In `tests/ui/actionToolbarRegistration.test.tsx`:
   - Verify when `emailRegistration: true`, `organizerEmail` is absent, and `registrationUrl: "https://www.facebook.com/events/99"` is passed: `"Schrijf Ploeg In (Open Link)"` + `"Facebook"` render, `"Schrijf Ploeg In (Open Mail)"` and `"Kopieer mailtekst"` are suppressed, and confirmation button says `"Ingeschreven? Bevestig registratie"` (not `"Mail verzonden? Bevestig registratie"`).
   - Verify when `emailRegistration: true`, `organizerEmail` and `registrationUrl` are absent, and `registrationNote: "Inschrijven aan de toog"` is passed: `"Inschrijfinstructies"` + `"Inschrijven aan de toog"` render, `"Schrijf Ploeg In (Open Mail)"` is suppressed, and confirmation button says `"Ingeschreven? Bevestig registratie"`.
   - Verify when both `organizerEmail` and `registrationUrl` + `registrationNote` are set, all three render cleanly side by side and header subtitle says `"Kies een inschrijfmethode"`.
   - Verify when `isLocked={true}`, links/notes stay hidden behind `"Status vergrendeld na starttijd"` and header subtitle says `"Inschrijving afgesloten"`.
3. In `tests/components/QuizDetailEditTrigger.test.tsx`:
   - Add test confirming `QuizDetailClient` passes `registrationUrl` and `registrationNote` from `quiz` through to `ActionToolbar` (rendered `"Schrijf Ploeg In (Open Link)"` + `"Google Formulier"` + `"Of aan de toog"`).

- [x] **Step 2: Run toolbar & detail tests to verify they fail**

Run: `npx vitest run tests/components/ActionToolbarAdaptive.test.tsx tests/ui/actionToolbarRegistration.test.tsx tests/components/QuizDetailEditTrigger.test.tsx`
Expected: FAIL.

- [x] **Step 3: Implement `ActionToolbar.tsx` and wire `QuizDetailClient.tsx`**

1. In `src/components/ActionToolbar.tsx`:
   - Import `ExternalLink` (from `lucide-react`) and `getSafeExternalUrl`, `getRegistrationChannelHint` from `@/lib/registrationChannels`.
   - Add `registrationUrl?: string` and `registrationNote?: string` to `ActionToolbarProps`.
   - Compute `safeRegistrationUrl`, `trimmedNote`, `hasEmail`, `showEmailAction = emailRegistration && (hasEmail || (!safeRegistrationUrl && !trimmedNote))`, and header subtitle per Spec §5.7.
   - Inside `!isLocked`, render the safe external link `<a href={safeRegistrationUrl} target="_blank" rel="noopener noreferrer">` (when `safeRegistrationUrl`), the `mailto:` + copy actions (when `showEmailAction`), the `"Inschrijfinstructies"` info box (when `trimmedNote`), and the confirm/cancel button (`"Ingeschreven? Bevestig registratie"`).
2. In `src/components/QuizDetailClient.tsx`:
   - Add `registrationUrl: (quiz.registrationUrl ?? null) as string | null` and `registrationNote: (quiz.registrationNote ?? null) as string | null` to `quizDetails` state.
   - Pass `registrationUrl={quizDetails.registrationUrl || undefined}` and `registrationNote={quizDetails.registrationNote || undefined}` to `ActionToolbar`.

- [x] **Step 4: Run toolbar, detail, and lockdown UI tests**

Run: `npx vitest run tests/components/ActionToolbarAdaptive.test.tsx tests/ui/actionToolbarRegistration.test.tsx tests/components/QuizDetailEditTrigger.test.tsx tests/components/QuizStartLockdownUI.test.tsx`
Expected: PASS.

---

### Task 6: Documentation Sync & Full Verification Gate

**Files:**

- Modify: `docs/database/schema.md`
- Modify: `docs/roadmap.md`

- [x] **Step 1: Update schema and roadmap documentation**

1. In `docs/database/schema.md`: add `string registrationNote "nullable"` to the `Quiz` Mermaid ERD and list `registrationNote` (`String?`) under section `3.2 Quiz`.
2. In `docs/roadmap.md`: link `#A.5` to `docs/superpowers/specs/2026-12-11-flexible-registration-channels-design.md` and `docs/superpowers/plans/2026-12-11-flexible-registration-channels.md` while in progress (and run the `documenting-feature-release` checklist at final release closeout).

- [x] **Step 2: Format and run the full verification gate**

Run:

```bash
npm run format:write && npm run check:all && npm run db:migrate:status
```

Expected: All checks (`typecheck`, `test`, `lint`, `format:check`, `audit:check`, `scan:secrets`, `knip`, `knip:prod`) exit 0, and `prisma migrate status` reports database schema up to date.
