# Feedback & Roadmap Refinements: Quiz Deletion, Member Lifecycle & Native Web Share

- **Date:** 2026-12-24
- **Participants:** Maintainer & Agent
- **Topic:** Roadmap triage & refinements for `#C.4`, `#C.2`, `#C.3`, and `#A.4`

---

## 1. Summary of Feedback & Decisions

### 1.1 #C.4 Hard Delete with Participation Safeguards

- **Current Problem:** Erroneous or test quizzes clutter the app, but accidental deletion of real quiz records must be prevented.
- **Decision:** Admin-only hard delete action with confirmation modal.
- **Safeguards / Invariants:**
  1. Deletion is **strictly prohibited** if the quiz is planned (upcoming) and our team was officially enrolled (`registeredAt !== null`).
  2. Deletion is **strictly prohibited** if the quiz has already taken place and our team participated (past date with confirmed attendance / ratings).
  3. Deletion is **permitted** only for mistakenly created entries, test quizzes, or uncommitted quizzes where our team never enrolled or attended.
- **Priority:** Promoted to **Tier 1 (Rank 2)**.

### 1.2 #C.2 Member Lifecycle & Deactivation (Soft-Delete)

- **Current Problem:** Departing members could leave foreign key references that break if deleted, or may want to rejoin later.
- **Decision:** Admin-controlled reversible deactivation ("a must"):
  1. Preserves 100% of relational history (past lineups, quiz records, ratings).
  2. Inactivity is indicated via a UI badge or label driven by an `isActive` boolean/status flag, keeping the member's true database name untouched.
  3. Ensures members sharing the same name are not confused or conflated.
  4. Immediately revokes active sessions and blocks PIN authentication and interactive actions (RSVPing, commenting, lineup slots).
  5. Fully reversible: admins can reactivate members at any time.
- **Priority:** Promoted to **Tier 1 (Rank 1)**.

### 1.3 #C.3 Member Contact Details & Privacy-Safe Editing $\to$ Retired

- **Decision:** Completely retired from the roadmap.
- **Architectural Rationale:** Strict privacy by design and zero personal data storage. The application intentionally avoids storing personal contact details (email addresses, phone numbers, GDPR overhead) in the database. Team communication is handled out-of-band via WhatsApp.
- **Disposition:** Archived to `docs/superpowers/feedback/archive-retired-items.md`.

### 1.4 #A.4 Unified Native Web Share (`navigator.share`)

- **Feedback:** Replace hardcoded WhatsApp deep links with generic device sharing (`navigator.share`) so the operating system's native share sheet can let the user pick WhatsApp, Signal, Messages, Mail, etc., with progressive desktop fallback.
- **Scope:**
  1. **Member Invites & PIN Resets (`/admin/members`):** 1-tap "Deel Link" alongside the existing Copy button.
  2. **Quiz Detail & Lineup (`ActionToolbar.tsx`):** Transforms the "Deel via WhatsApp" action into a universal "Deel Quiz" sheet.
- **Priority:** Promoted to **Tier 1 (Rank 3 - Lowest in Tier 1)**.
