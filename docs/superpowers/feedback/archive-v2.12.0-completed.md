# Archive: v2.12.0 Completed Flexible Quiz Registration Channels

- **Release Version:** `v2.12.0`
- **Release Date:** 2026-12-11
- **Focus:** Multi-Channel Quiz Registration (`#A.5` — Website, Forms, Facebook & Non-URL Instructions)

---

## Completed Items

### #A.5 Flexible Quiz Registration Channels (Website, Forms, Facebook & Other)

- **Original Backlog Item:** Part 2, Section A, Item 5 (`#A.5`)
- **Status:** Completed in `v2.12.0` _(Client-side QR code decoding deferred to follow-up `#A.6`)_
- **Artifacts:**
  - Spec: [`docs/superpowers/specs/2026-12-11-flexible-registration-channels-design.md`](../specs/2026-12-11-flexible-registration-channels-design.md)
  - Plan: [`docs/superpowers/plans/2026-12-11-flexible-registration-channels.md`](../plans/2026-12-11-flexible-registration-channels.md)
  - Migration: `prisma/migrations/20261211214853_add_quiz_registration_note/migration.sql`
- **Changes Delivered:**
  - **Pure Validation & URL Safety (`src/lib/registrationChannels.ts`, `src/lib/quizValidation.ts`):** Added strict `http:` / `https:` allowlisting, bare-domain and `host:port` normalization, control-character/credential/hostname checks, platform hint extraction (`Google Formulier`, `Facebook`, stripped hostname), and pure `validateQuizFields` shared across client forms, Server Actions, and services.
  - **Schema, Service & Actions (`prisma/schema.prisma`, `src/services/quizService.ts`, `src/actions/quizActions.ts`):** Added `Quiz.registrationNote` (`String?`), enforced validate-before-normalize semantics, and preserved omitted fields while supporting explicit `null` clearing on edit.
  - **AI Vision & OpenAPI (`src/services/visionService.ts`, `docs/api/openapi.yaml`):** Extended Gemini/OpenAI prompts and `parseVisionExtractionResponse` (with string-type guards) for `registrationNote` alongside `registrationUrl`, and synced `VisionExtractionResponse`.
  - **Shared Forms & Detail Toolbar (`QuizMetadataFields.tsx`, `QuizEntryForm.tsx`, `EditQuizDialog.tsx`, `QuizDetailClient.tsx`, `ActionToolbar.tsx`):** Added URL and instruction fields to create/edit flows and surfaced safe multi-channel registration controls on `/quizzes/[id]` without gating URLs/notes behind `ENABLE_EMAIL_REGISTRATION`.
