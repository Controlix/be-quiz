# Cleanup Vercel Decommission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove all Vercel-specific settings, dependencies, configurations, dual-mode fallback logic, and documentation, standardizing exclusively on Dokploy standalone container deployment.

**Architecture:** Purge `@vercel/blob` dependency and its `package.json` overrides. Simplify `src/lib/storage.ts` and `src/lib/storagePruner.ts` to operate purely on local persistent disk (`/app/public/uploads`), removing `BLOB_READ_WRITE_TOKEN` checks and blob pagination. Delete `vercel.json` and `.vercel` from `.gitignore`, simplify `package.json#scripts.build` to `next build`, document the exclusive Dokploy architecture via ADR 0017, and synchronize all architectural, deployment, infrastructure, API, and project documentation.

**Tech Stack:** Next.js 16 (App Router standalone), Node.js 24 (`fs/promises`, `path`, `crypto`), Docker Compose (Dokploy), Vitest.

**Spec:** Decommission Vercel completely in favor of Dokploy as the single production and staging environment.

## Global Constraints

- Never execute `git commit` without explicit consent from the user.
- All domain transformations and storage logic must remain pure TypeScript tested in Vitest under Node.js (`environment: "node"`).
- Zero allowable dependencies or references to `@vercel/blob`, `@vercel/oidc`, or `BLOB_READ_WRITE_TOKEN` in application runtime code.
- `audit-ci.json` `allowlist: []` must remain strictly empty.
- Every quality gate in `npm run check:all` (typecheck, vitest coverage, lint, format:check, audit:check, scan:secrets, knip, knip:prod) must pass cleanly.

## Review Focus

1. **Storage upload path safety & fallback:** When saving flyers in `src/lib/storage.ts`, ensure unrecognized MIME types safely default to `.jpg` extension, directory creation is recursive (`recursive: true`), and `domainEvents.emit` is invoked with valid `/uploads/...` URL.
2. **Storage pruner return contract:** Ensure `PruneSummary.mode` resolves to `"local"`, and that `scripts/prune-uploads.ts`, `tests/unit/pruneCli.test.ts`, and `tests/unit/storagePrunerSubscriber.test.ts` maintain 100% type and interface alignment.
3. **Backwards-compatible key extraction:** Ensure `extractStorageKey` in `src/lib/storagePruner.ts` continues to safely extract storage keys from relative `/uploads/...` paths as well as historical full URL patterns without requiring `@vercel/blob`.
4. **Build script simplification:** Ensure `npm run build` runs `next build` cleanly without legacy `process.env.VERCEL_ENV` conditionals.
5. **No dangling references or dead code:** Ensure Knip (`npm run knip` and `npm run knip:prod`) reports zero unused dependencies, exports, or unreferenced files following the removal of `@vercel/blob` and `vercel.json`.

---

### Task 1: Purge `@vercel/blob` Dependency, Overrides, and Simplify Build Script

**Files:**

- Modify: `package.json:11,44-55`
- Modify: `package-lock.json`

**Interfaces:**

- Consumes: Standard npm package management.
- Produces: Clean dependency tree free of `@vercel/blob` and `@vercel/oidc` overrides; simplified `"build": "next build"`.

- [x] **Step 1: Uninstall `@vercel/blob`**

Run: `npm rm @vercel/blob`
Expected: `@vercel/blob` removed from `dependencies` and `package-lock.json`.

- [x] **Step 2: Clean `package.json` overrides and build script**

In `package.json`:

- Remove `"@vercel/blob"` entry inside `"overrides"`:
  ```json
  "@vercel/blob": {
    "@vercel/oidc": "^4.0.6"
  },
  ```
- Change `"build"` script from:
  `"node -e \"if (process.env.VERCEL_ENV !== 'preview') { require('node:child_process').execSync('npx prisma migrate deploy', { stdio: 'inherit' }); }\" && next build"`
  to:
  `"next build"`

- [x] **Step 3: Run `npm install` to synchronize lockfile**

Run: `npm install`
Expected: Lockfile cleanly synchronized; zero audit vulnerabilities.

- [x] **Step 4: Verify package integrity with audit check**

Run: `npm run audit:check`
Expected: PASS (0 vulnerabilities).

- [x] **Step 5: Verify build script execution**

Run: `npm run build`
Expected: Next.js standalone build succeeds cleanly.

---

### Task 2: Refactor `src/lib/storage.ts` to Single-Engine Local Storage

**Files:**

- Modify: `src/lib/storage.ts`
- Create: `tests/unit/storage.test.ts`

**Interfaces:**

- Consumes: Node.js `fs/promises`, `path`, `crypto`, `domainEvents` from `@/lib/events`.
- Produces: `saveUploadedFlyer(fileBuffer: Buffer, mimeType: string): Promise<string>`.

- [x] **Step 1: Write unit tests in `tests/unit/storage.test.ts`**

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import path from "path";
import { domainEvents } from "@/lib/events";
import { saveUploadedFlyer } from "@/lib/storage";

describe("Storage Service (Local Volume)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    domainEvents.clear();
    vi.spyOn(fs, "mkdir").mockResolvedValue(undefined);
    vi.spyOn(fs, "writeFile").mockResolvedValue(undefined);
  });

  afterEach(() => {
    domainEvents.clear();
  });

  it("saves image to public/uploads directory and returns /uploads/... url", async () => {
    const buffer = Buffer.from("image-content");
    const url = await saveUploadedFlyer(buffer, "image/png");

    expect(url).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);
    expect(fs.mkdir).toHaveBeenCalledWith(path.join(process.cwd(), "public", "uploads"), {
      recursive: true,
    });
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/public\/uploads\/[a-f0-9-]+\.png$/),
      buffer
    );
  });

  it("defaults unrecognized mime types to .jpg", async () => {
    const buffer = Buffer.from("image-content");
    const url = await saveUploadedFlyer(buffer, "application/octet-stream");

    expect(url).toMatch(/^\/uploads\/[a-f0-9-]+\.jpg$/);
  });

  it("emits asset.uploaded domain event upon saving", async () => {
    const emitted: any[] = [];
    domainEvents.subscribe("asset.uploaded", (event) => {
      emitted.push(event);
    });

    const buffer = Buffer.from("image-content");
    const url = await saveUploadedFlyer(buffer, "image/webp");

    expect(emitted).toHaveLength(1);
    expect(emitted[0].url).toBe(url);
    expect(emitted[0].category).toBe("flyer");
    expect(emitted[0].occurredAt).toBeInstanceOf(Date);
  });
});
```

- [x] **Step 2: Run test to observe failure**

Run: `npx vitest run tests/unit/storage.test.ts`
Expected: Might fail if `@vercel/blob` import resolution is missing or still referenced.

- [x] **Step 3: Implement pure local volume storage in `src/lib/storage.ts`**

Remove `import { put } from "@vercel/blob";` and remove `process.env.BLOB_READ_WRITE_TOKEN` check. Keep pure local disk writing and event dispatching:

```typescript
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { domainEvents } from "@/lib/events";

const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

export async function saveUploadedFlyer(fileBuffer: Buffer, mimeType: string): Promise<string> {
  const allowedMimes: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
  };

  const extension = allowedMimes[mimeType] || ".jpg";
  const filename = `${crypto.randomUUID()}${extension}`;

  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const filePath = path.join(UPLOADS_DIR, filename);
  await fs.writeFile(filePath, fileBuffer);
  const flyerUrl = `/uploads/${filename}`;

  domainEvents.emit({
    type: "asset.uploaded",
    url: flyerUrl,
    category: "flyer",
    occurredAt: new Date(),
  });

  return flyerUrl;
}
```

- [x] **Step 4: Run unit tests to verify they pass**

Run: `npx vitest run tests/unit/storage.test.ts tests/unit/storageUploadEvents.test.ts`
Expected: PASS (all tests green).

---

### Task 3: Refactor `src/lib/storagePruner.ts` and Clean Unit Tests

**Files:**

- Modify: `src/lib/storagePruner.ts`
- Modify: `tests/unit/storagePruner.test.ts`

**Interfaces:**

- Consumes: Node.js `fs/promises`, `path`, `prisma` from `@/lib/db`.
- Produces: `pruneOrphanedUploads(options?: PruneOptions): Promise<PruneSummary>` where `mode: "local"`.

- [x] **Step 1: Update `tests/unit/storagePruner.test.ts`**

- Remove `import * as vercelBlob from "@vercel/blob";` and `vi.mock("@vercel/blob", ...)`.
- Remove `delete process.env.BLOB_READ_WRITE_TOKEN;` setup.
- Remove `describe("pruneOrphanedUploads (Blob Mode)", ...)` test block.
- Keep tests for `extractStorageKey`, `getReferencedStorageKeys`, and `pruneOrphanedUploads (Local Mode)`.

- [x] **Step 2: Run test to observe failure**

Run: `npx vitest run tests/unit/storagePruner.test.ts`
Expected: FAIL if `@vercel/blob` is imported in `src/lib/storagePruner.ts`.

- [x] **Step 3: Refactor `src/lib/storagePruner.ts`**

- Remove `import { list, del } from "@vercel/blob";`.
- Update `PruneSummary.mode` type to `"local"`.
- Remove `pruneBlobUploads` function.
- In `pruneOrphanedUploads`, remove `isBlobMode` check and always scan `rootUploadsDir`:

  ```typescript
  const rootUploadsDir = path.join(process.cwd(), "public", "uploads");
  await scanLocalDirectory(rootUploadsDir, "uploads", ctx);

  return {
    ...ctx.counters,
    durationMs: Date.now() - startTime,
    mode: "local",
  };
  ```

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/storagePruner.test.ts tests/unit/pruneCli.test.ts tests/unit/storagePrunerSubscriber.test.ts`
Expected: PASS (all tests green).

---

### Task 4: Remove Vercel Configuration Files, Clean `.gitignore`, and Verify Static Gates

**Files:**

- Delete: `vercel.json`
- Modify: `.gitignore`

**Interfaces:**

- Consumes: Repository filesystem and Git configuration.
- Produces: Project free of legacy Vercel configuration files; all static gates pass.

- [x] **Step 1: Delete `vercel.json`**

Run: `rm -f vercel.json`
Expected: `vercel.json` deleted.

- [x] **Step 2: Remove `.vercel` from `.gitignore`**

In `.gitignore`, remove the `.vercel` line.

- [x] **Step 3: Run full verification suite**

Run: `npm run check:all`
Expected: PASS across all checks (typecheck, test:coverage, lint, format:check, audit:check, scan:secrets, knip, knip:prod).

---

### Task 5: Author ADR 0017 and Update Documentation Across `docs/`, `DEPLOYMENT.md`, and `README.md`

**Files:**

- Create: `docs/adr/0017-decommission-vercel-exclusive-dokploy.md`
- Move: `docs/deployment/migration-vercel-to-dokploy.md` $\rightarrow$ `docs/deployment/archive/migration-vercel-to-dokploy.md`
- Modify: `docs/architecture/overview.md`
- Modify: `docs/deployment/overview.md`
- Modify: `docs/infrastructure/backing-services.md`
- Modify: `docs/integrations.md`
- Modify: `docs/api/openapi.yaml`
- Modify: `DEPLOYMENT.md`
- Modify: `README.md`
- Modify: `.gitleaksignore` (update path for archived migration doc if needed)

**Interfaces:**

- Consumes: Pragmatic MADR format from `docs/adr/template.md`.
- Produces: Fully synchronized architectural documentation reflecting Dokploy as the single production and deployment platform with zero Vercel references.

- [x] **Step 1: Create ADR 0017 in `docs/adr/0017-decommission-vercel-exclusive-dokploy.md`**

Document:

- Status: Accepted
- Date: 2026-12-19
- Deciders: Marc, Core Engineering Team
- Context: Retirement of Vercel serverless platform and preview builds; consolidation on self-hosted Dokploy Docker Compose (`docker-compose.prod.yml`). Supersedes Vercel PR preview aspect of ADR 0010 and amends ADR 0007.
- Decision: Decommission Vercel, remove `@vercel/blob`, remove dual-mode storage in favor of persistent local volume `/app/public/uploads`, simplify build scripts.
- Consequences & Invariants: Dokploy is the sole deployment target.

- [x] **Step 2: Archive migration guide**

Move `docs/deployment/migration-vercel-to-dokploy.md` to `docs/deployment/archive/migration-vercel-to-dokploy.md` and add an archival notice at the top. Update line reference in `.gitleaksignore` if necessary.

- [x] **Step 3: Update `docs/architecture/overview.md` and `docs/deployment/overview.md`**

In `docs/architecture/overview.md`:

- Update architecture diagram: replace Vercel Blob with persistent local volume disk (`/app/public/uploads`).
- Remove mentions of Vercel Serverless in runtime boundaries and background promise execution.
  In `docs/deployment/overview.md`:
- Remove "Model B: Vercel Serverless PaaS (Archived / PR Previews)" section.
- Simplify deployment summary table: Model A (Docker / Dokploy) is the sole production compute model.
- Remove notes about Vercel preview builds skipping migrations in `npm run build`.

- [x] **Step 4: Update `docs/infrastructure/backing-services.md`**

- Update storage diagram and section 2: remove Vercel Blob (`@vercel/blob`) and `BLOB_READ_WRITE_TOKEN`.
- Document local persistent volume disk (`public/uploads/`) as the authoritative storage layer.
- Remove Vercel Blob from outbound egress table in section 4.

- [x] **Step 5: Update `docs/integrations.md`, `docs/api/openapi.yaml`, `DEPLOYMENT.md`, and `README.md`**

- `docs/integrations.md`: Replace "Cloud Object Storage (Vercel Blob)" with "Persistent Volume Storage (`public/uploads`)".
- `docs/api/openapi.yaml`: Update lines 32, 203, and 277 to remove references to Vercel Blob and `BLOB_READ_WRITE_TOKEN`.
- `DEPLOYMENT.md`: Remove Vercel columns from environment variables table; remove `BLOB_READ_WRITE_TOKEN` guidance.
- `README.md`: Update storage description to persistent local volume disk.

- [x] **Step 6: Format and verify all static gates**

Run: `npm run format:write && npm run check:all`
Expected: PASS on all format, lint, typecheck, coverage, and knip checks.
