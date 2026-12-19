# External Feedback Backend Setup (PocketBase on Dokploy)

This guide covers provisioning and operating the standalone **PocketBase** maintenance service that stores user feedback, diagnostic screenshots, and maintainer Resend email alerts outside **be-quiz** ([ADR 0016](../adr/0016-external-pocketbase-feedback-backend.md)).

- **Architectural Rationale & Invariants:** [ADR 0016: Externalize User Feedback Persistence and Alerts to Self-Hosted PocketBase](../adr/0016-external-pocketbase-feedback-backend.md)
- **Primary Hosting & Backup Strategy:** [DEPLOYMENT.md](../../DEPLOYMENT.md), [ADR 0010](../adr/0010-dokploy-docker-primary-hosting.md), and [ADR 0014](../adr/0014-automated-dokploy-s3-backups.md)

---

## 1. Architecture & Security Boundary

- **Strict Isolation from `be-quiz`:** PocketBase runs as an independent Dokploy Compose service (for example, `https://feedback.marcbogaerts.be`) with its own embedded SQLite database and persistent volume—never inside `be-quiz`'s PostgreSQL database or Docker stack.
- **Zero Maintenance Secrets in `be-quiz`:** `RESEND_API_KEY`, maintainer email addresses, and PocketBase superuser credentials live exclusively in PocketBase. `be-quiz` only holds `ENABLE_FEEDBACK`, `POCKETBASE_FEEDBACK_URL`, and the write-only `POCKETBASE_FEEDBACK_TOKEN`.
- **Append-Only Server-to-Server Intake:** `FeedbackWidget.tsx` submits to `submitFeedbackAction` in `be-quiz`, which enforces `ADR 0013` rate limits (`feedback_member`, `feedback_ip`) and magic-byte image validation (`detectImageMimeType`) before forwarding multipart requests with `X-Feedback-Token` to PocketBase's `POST /api/collections/feedback/records` endpoint.
- **Maintainer-Only Triage (`/_/`):** `List/Search`, `View`, `Update`, and `Delete` API rules on the `feedback` collection are locked to PocketBase superusers (`null`). Regular `be-quiz` Team Admins have zero access to feedback reports, browser metadata, or screenshots.

---

## 2. Provisioning PocketBase `v0.43.1` on Dokploy

The live setup is verified on **PocketBase `v0.43.1`** (`adrianmusante/pocketbase:0.43.1` Docker image).

### 2.1 Primary Compose Stack (`adrianmusante/pocketbase:0.43.1`)

Create a separate **Compose** service in Dokploy (outside `be-quiz`) using a **pinned** version tag (never `:latest`):

```yaml
services:
  pocketbase:
    image: adrianmusante/pocketbase:0.43.1
    restart: unless-stopped
    expose:
      - "8090"
    environment:
      POCKETBASE_FEEDBACK_TOKEN: ${POCKETBASE_FEEDBACK_TOKEN}
      RESEND_API_KEY: ${RESEND_API_KEY}
      FEEDBACK_NOTIFY_TO: ${FEEDBACK_NOTIFY_TO}
      POCKETBASE_ENCRYPTION_KEY: ${POCKETBASE_ENCRYPTION_KEY:-}
      # Set to true only on initial boot if bootstrapping via env vars, then set to false:
      POCKETBASE_ADMIN_UPSERT: ${POCKETBASE_ADMIN_UPSERT:-false}
      POCKETBASE_ADMIN_EMAIL: ${POCKETBASE_ADMIN_EMAIL:-}
      POCKETBASE_ADMIN_PASSWORD: ${POCKETBASE_ADMIN_PASSWORD:-}
    volumes:
      - pocketbase-data:/pocketbase
      - ../files/feedback.pb.js:/pocketbase/hooks/feedback.pb.js
    networks:
      - dokploy-network

volumes:
  pocketbase-data:

networks:
  dokploy-network:
    external: true
```

> **Official Binary / Dockerfile Alternative (`ganigeorgiev.com`):** If you prefer building directly from PocketBase's official `v0.43.1` release archive (`ganigeorgiev.com` / GitHub Releases), run the binary with `--http=0.0.0.0:8080`, persist `/pb/pb_data`, and mount the hook to `/pb/pb_hooks/feedback.pb.js` (adjusting the Dokploy domain port to `8080` and `--dir /pb/pb_data` in CLI commands).

### 2.2 Dokploy File Mount for `feedback.pb.js`

Instead of building a custom Docker image just to embed the hook script:

1. In Dokploy, open your PocketBase Compose service and go to **Advanced → Volumes → Add Volume → File Mount**.
2. Set **File Path** to `feedback.pb.js` and paste the complete hook script from [Section 4](#4-verified-pocketbase-hook-feedbackpbjs).
3. Reference it under `volumes:` in `docker-compose.yml` as:
   ```yaml
   - ../files/feedback.pb.js:/pocketbase/hooks/feedback.pb.js
   ```

### 2.3 Environment Variables & Superuser Initialization

In the PocketBase Compose **Environment** tab, configure:

```env
POCKETBASE_FEEDBACK_TOKEN="your-random-intake-token"
RESEND_API_KEY="your-resend-api-key"
FEEDBACK_NOTIFY_TO="maintainer@example.com"
# Optional 32-character key if encrypting PocketBase settings at rest:
# POCKETBASE_ENCRYPTION_KEY="your-32-char-encryption-key"
POCKETBASE_ADMIN_UPSERT="false"
```

- **Superuser Creation (Choose One):**
  - **Bootstrap Env Once:** Set `POCKETBASE_ADMIN_UPSERT="true"`, `POCKETBASE_ADMIN_EMAIL`, and `POCKETBASE_ADMIN_PASSWORD` for the initial deploy only, then immediately set `POCKETBASE_ADMIN_UPSERT="false"` and clear the bootstrap password after the superuser is created.
  - **CLI Upsert (Recommended):** Create or update the superuser directly inside the running container:
    ```bash
    docker exec -it <pocketbase-container> \
      pocketbase superuser upsert --dir /pocketbase/data maintainer@example.com 'your-strong-password'
    ```

### 2.4 Domain, HTTPS & Proxy IP Headers

1. In Dokploy **Domains**, map your subdomain (e.g., `feedback.marcbogaerts.be`) to service `pocketbase` on port **`8090`** with **HTTPS / Let's Encrypt** enabled.
2. Sign in to the PocketBase Admin UI (`https://feedback.marcbogaerts.be/_/`).
3. Open **Settings → Application → User IP proxy headers** and configure:
   - `X-Real-IP`
   - `X-Forwarded-For`

   This ensures PocketBase logs the real client/caller IP behind Dokploy's Traefik reverse proxy.

---

## 3. `feedback` Collection Schema & API Rules

In the PocketBase Admin UI (`/_/`), create a **Base** collection named `feedback` with the following fields and strict API rules.

### 3.1 Collection Fields

| Field Name   | Type     | Constraints & Settings                                                                                                          |
| :----------- | :------- | :------------------------------------------------------------------------------------------------------------------------------ |
| `category`   | Select   | Values: `BUG`, `IDEA`, `QUESTION` · Max select: `1` · **Nonempty** (`required`)                                                 |
| `message`    | Text     | Max length: `2000` · **Nonempty** (`required`)                                                                                  |
| `pageUrl`    | Text     | Max length: `500`                                                                                                               |
| `userAgent`  | Text     | Max length: `500`                                                                                                               |
| `memberName` | Text     | Max length: `100`                                                                                                               |
| `appOrigin`  | Text     | Max length: `255`                                                                                                               |
| `screenshot` | File     | Max files: `1` · Max size: `5242880` bytes (5 MB) · MIME types: `image/jpeg`, `image/png`, `image/webp` · **`protected: true`** |
| `isResolved` | Bool     | Default: `false`                                                                                                                |
| `created`    | Autodate | On create                                                                                                                       |
| `updated`    | Autodate | On update & create                                                                                                              |

> **Security Note (`protected: true`):** Marking `screenshot` as **Protected** guarantees attached viewport captures are never served without an authenticated superuser file token.

### 3.2 Append-Only API Rules

Configure the `feedback` collection's **API Rules** so external callers can never list, inspect, modify, or delete records:

| Operation   | Rule Setting | Effective Access                                                                         |
| :---------- | :----------- | :--------------------------------------------------------------------------------------- |
| List/Search | `null`       | Locked — Superusers only (`/_/` UI)                                                      |
| View        | `null`       | Locked — Superusers only (`/_/` UI)                                                      |
| Create      | `""`         | Unlocked API rule, guarded synchronously by `onRecordCreateRequest` (`X-Feedback-Token`) |
| Update      | `null`       | Locked — Superusers only (`/_/` UI, e.g. toggling `isResolved`)                          |
| Delete      | `null`       | Locked — Superusers only (`/_/` UI)                                                      |

---

## 4. Verified PocketBase Hook (`feedback.pb.js`)

PocketBase `v0.43.1` executes each JSVM hook callback in an isolated context—all helper functions (`escapeHtml`, etc.) **must be defined inside the callback** that invokes them rather than at the file's top level.

Save the following script into the Dokploy File Mount (`feedback.pb.js` → `/pocketbase/hooks/feedback.pb.js`):

```javascript
/// <reference path="../pb_data/types.d.ts" />

onRecordCreateRequest((e) => {
  const info = e.requestInfo();

  if (!info.hasSuperuserAuth()) {
    const expectedToken = $os.getenv("POCKETBASE_FEEDBACK_TOKEN");
    const providedToken = info.headers["x_feedback_token"] || "";

    if (!expectedToken || providedToken !== expectedToken) {
      throw new ForbiddenError("Invalid feedback token");
    }
  }

  return e.next();
}, "feedback");

onRecordAfterCreateSuccess((e) => {
  e.next();

  const escapeHtml = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const resendApiKey = $os.getenv("RESEND_API_KEY");
  const notifyTo = $os.getenv("FEEDBACK_NOTIFY_TO");
  if (!resendApiKey || !notifyTo) {
    $app
      .logger()
      .warn("feedback.pb.js: RESEND_API_KEY or FEEDBACK_NOTIFY_TO missing; skipping email.");
    return;
  }

  const record = e.record;
  const category = record.getString("category") || "BUG";
  const message = record.getString("message");
  const pageUrl = record.getString("pageUrl") || "/";
  const userAgent = record.getString("userAgent") || "Onbekend";
  const memberName = record.getString("memberName") || "Bezoeker (niet aangemeld)";
  const appOrigin = record.getString("appOrigin") || "be-quiz";
  const screenshotName = record.getString("screenshot");

  const attachments = [];
  if (screenshotName) {
    let fsys = null;
    let reader = null;
    try {
      fsys = $app.newFilesystem();
      const fileKey = record.baseFilesPath() + "/" + screenshotName;
      reader = fsys.getReader(fileKey);
      const bytes = toBytes(reader);
      attachments.push({
        filename: screenshotName,
        content: Buffer.from(bytes).toString("base64"),
      });
    } catch (err) {
      $app
        .logger()
        .error("feedback.pb.js: failed reading screenshot attachment", "error", String(err));
    } finally {
      if (reader) {
        try {
          reader.close();
        } catch {}
      }
      if (fsys) {
        try {
          fsys.close();
        } catch {}
      }
    }
  }

  const subject = `[be-quiz][${category}] Feedback van ${memberName}`;
  const html = [
    `<h2>Nieuwe ${escapeHtml(category)}-melding (${escapeHtml(appOrigin)})</h2>`,
    `<p><strong>Auteur:</strong> ${escapeHtml(memberName)}</p>`,
    `<p><strong>Pagina:</strong> ${escapeHtml(pageUrl)}</p>`,
    `<p><strong>Record ID:</strong> ${escapeHtml(record.id)}</p>`,
    `<p><strong>Bericht:</strong></p>`,
    `<pre style="white-space:pre-wrap;font-family:sans-serif;">${escapeHtml(message)}</pre>`,
    `<p style="color:#64748b;font-size:12px;"><strong>User-Agent:</strong> ${escapeHtml(userAgent)}</p>`,
  ].join("\n");

  const payload = {
    from: "be-quiz Feedback <alerts@notify.marcbogaerts.be>",
    to: [notifyTo],
    subject,
    html,
  };
  if (attachments.length > 0) {
    payload.attachments = attachments;
  }

  try {
    const res = $http.send({
      url: "https://api.resend.com/emails",
      method: "POST",
      headers: {
        Authorization: "Bearer " + resendApiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      timeout: 15,
    });

    if (res.statusCode < 200 || res.statusCode >= 300) {
      $app
        .logger()
        .error(
          "feedback.pb.js: Resend API returned non-2xx status",
          "status",
          res.statusCode,
          "body",
          res.raw
        );
    }
  } catch (err) {
    $app.logger().error("feedback.pb.js: Resend request failed", "error", String(err));
  }
}, "feedback");
```

> **Note on `$http.send` Timeout & Header Casing (`v0.43.1`):** PocketBase `v0.43.1` normalizes HTTP header keys in `e.requestInfo().headers` to lowercase with underscores (`"x_feedback_token"`), and `$http.send` expects `timeout` in **seconds** (`15`).

---

## 5. Automated Backups (`ADR 0014`)

Protect PocketBase SQLite data, uploaded screenshots, and hook configuration using both layers:

1. **PocketBase SQLite-Safe Snapshots (**Settings → Backups**):**
   - Enable automated daily `.zip` backups inside PocketBase (`30 3 * * *`, keep last `14` or `30`) so SQLite WAL state is safely checkpointed into `/pocketbase/data/backups`.
2. **Dokploy Volume Backup (`backblaze-b2-be-quiz`):**
   - In Dokploy, attach a daily **Volume Backup** on `pocketbase-data` targeting the `backblaze-b2-be-quiz` S3 destination (`45 3 * * *`, keep latest `14`).
   - Verify Dokploy notifications (`Settings → Notifications` with `volumeBackup` enabled) alert on any backup failure.

---

## 6. Connecting `be-quiz`

In your `be-quiz` Dokploy Compose **Environment** tab (or local `.env`), enable the capability and point it to the PocketBase instance:

```env
ENABLE_FEEDBACK="true"
POCKETBASE_FEEDBACK_URL="https://feedback.marcbogaerts.be"
POCKETBASE_FEEDBACK_TOKEN="your-random-intake-token"
```

Redeploy `be-quiz` (or restart the `app` service). When `ENABLE_FEEDBACK="false"` or either PocketBase variable is empty, `getCapabilities().feedback` evaluates to `false`: `FeedbackWidget` is omitted from the UI and `submitFeedbackAction` rejects calls cleanly.

---

## 7. One-Time Provisioning Verification

Run these checks once after deploying PocketBase and before enabling `be-quiz` in production:

```bash
# 1. Verify unauthenticated reads are blocked (expect HTTP 403)
curl -i https://feedback.marcbogaerts.be/api/collections/feedback/records

# 2. Verify tokenless submissions are rejected by feedback.pb.js (expect HTTP 403: "Invalid feedback token.")
curl -i -X POST https://feedback.marcbogaerts.be/api/collections/feedback/records \
  -F "category=BUG" \
  -F "message=Tokenless smoke check" \
  -F "pageUrl=/quizzes"

# 3. Verify valid token submissions succeed (expect HTTP 200 + Resend email delivery)
# Set PB_TOKEN in your shell first, then run:
curl -i -X POST https://feedback.marcbogaerts.be/api/collections/feedback/records \
  -H "X-Feedback-Token: ${PB_TOKEN}" \
  -F "category=BUG" \
  -F "message=Provisioning smoke check" \
  -F "pageUrl=/quizzes" \
  -F "memberName=Marc" \
  -F "appOrigin=https://be-quiz.marcbogaerts.be"
```

Confirm:

1. Check `1` returns `403`.
2. Check `2` returns `403` with `"Invalid feedback token."` (PocketBase appends a trailing period when serializing `ForbiddenError("Invalid feedback token")` from `feedback.pb.js`).
3. Check `3` returns `200`, the record appears in PocketBase `/_/`, and the Resend alert email arrives from `alerts@notify.marcbogaerts.be`.
4. Submit a test report with a screenshot through `FeedbackWidget` in `be-quiz`, verify the screenshot renders in the PocketBase `/_/` UI and email attachment, and verify direct unauthenticated access to `/api/files/feedback/<recordId>/<filename>` returns `403` / `404` (`protected: true`).
