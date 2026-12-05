# Deployment Guide: Be-Quiz on Vercel (Archived)

> **Status: Archived / Legacy Hosting Guide**  
> **Dokploy / Docker Compose (`docker-compose.prod.yml`)** is now the preferred primary production deployment strategy. See root [DEPLOYMENT.md](../../DEPLOYMENT.md) for active production deployment instructions, [docs/deployment/overview.md](../overview.md) for compute models, and [docs/deployment/migration-vercel-to-dokploy.md](../migration-vercel-to-dokploy.md) for migrating existing Vercel data and Blob assets to Dokploy.  
> _(Vercel Preview deployments remain active for pull request previews alongside Dokploy production; use `[vercel skip]` in commit messages for docs/Docker-only changes.)_

This guide preserves the step-by-step procedure to deploy and configure this application on **Vercel** with a managed PostgreSQL database and Vercel Blob storage.

---

## Architecture Overview

- **Frontend & Backend**: Next.js (App Router, Server Actions, Server Components) hosted on Vercel Serverless.
- **Database**: Managed PostgreSQL (Prisma Postgres or Neon) managed via Prisma ORM.
- **Asset Storage**: Vercel Blob for storing flyer images and feedback screenshots.

---

## Prerequisites

1. A **[GitHub](https://github.com)** account.
2. A **[Vercel](https://vercel.com)** account (connected to GitHub).
3. Local environment: Node.js (v20+ recommended), npm, and Git.

---

## Step 1: Push Code to GitHub

1. Create a new empty repository on GitHub (e.g., `be-quiz`) without initializing a README, `.gitignore`, or license.
2. In your local terminal, add the remote and push the `main` branch:
   ```bash
   git remote add origin git@github.com:YOUR_GITHUB_USERNAME/be-quiz.git
   git branch -M main
   git push -u origin main
   ```

---

## Step 2: Import into Vercel

1. Navigate to **[vercel.com/new](https://vercel.com/new)**.
2. Under **Import Git Repository**, find your repository and click **Import**.
3. Leave all default project settings (Next.js is detected automatically).
4. If prompted with optional integrations, you can proceed directly or click **Deploy**.

---

## Step 3: Add PostgreSQL Database

1. In your Vercel project dashboard, navigate to the **Storage** tab.
2. Click **Create Database** (or **Connect Database**).
3. Select **Prisma Postgres** (or **Postgres / Neon**).
4. When configuring the integration:
   - **Project**: Select `be-quiz`.
   - **Custom Prefix**: Enter `DATABASE` (so it creates `DATABASE_URL`).
   - Complete the setup.

---

## Step 4: Add Image Storage (Vercel Blob)

1. In the same **Storage** tab, click **Create Storage**.
2. Select **Blob**.
3. In the configuration dialog:
   - **Access**: Select **Public** _(required for flyer and screenshot images)_.
   - **Read-write token**: **Check** the box next to _"Add a read-write token env var to this connection"_.
4. Click **Create**. This automatically injects `BLOB_READ_WRITE_TOKEN`.

---

## Step 5: Initialize the Database (Apply Migrations & Seed Admin)

Vercel provides the database, but the tables must be created and the initial administrator seeded:

1. Obtain your direct (non-pooled) PostgreSQL connection URL from Vercel:
   - Go to **Settings** → **Environment Variables**, or open your database in the **Storage** tab.
   - Copy the `DATABASE_URL` string (e.g. `postgres://...` or `DATABASE_POSTGRES_URL`; Prisma migrations require a direct/session-compatible PostgreSQL URL supporting advisory locks).
2. Apply the checked-in SQL migrations from your local terminal:
   ```bash
   DATABASE_URL="your-direct-connection-string-here" npx prisma migrate deploy
   ```
   _(If baselining a pre-existing database previously created with `db push`, verify zero drift and run `npx prisma migrate resolve --applied 0_init` once.)_
3. Run the initial seed script to create the initial admin user (**Marc**):
   ```bash
   DATABASE_URL="your-direct-connection-string-here" npx tsx prisma/seed.ts
   ```

---

## Step 6: Configure Environment Variables

In your Vercel project dashboard, go to **Settings** → **Environment Variables** and verify/add the following:

### Core Variables

| Variable                | Required | Description                                                                                                   |
| :---------------------- | :------- | :------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`          | Yes      | Pooled PostgreSQL connection string for serverless runtime queries.                                           |
| `BLOB_READ_WRITE_TOKEN` | Yes      | Enables Vercel Blob uploads for flyers and feedback screenshots.                                              |
| `APP_URL`               | Yes      | Canonical public URL (e.g. `https://quiz.example.com`), needed for invite links, `.ics` URLs, and share text. |

### Optional Modular Capabilities (Default: `false` when unset)

The core application functions with zero external API dependencies. Set a flag to `"true"` and supply its required keys (if any) to enable it:

| Capability Flag                 | Extra Key(s) Required                                                                      | Purpose                                                                                                                           |
| :------------------------------ | :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `ENABLE_AI_VISION`              | `GEMINI_API_KEY` **or** `OPENAI_API_KEY`                                                   | AI flyer vision scanning & data extraction.                                                                                       |
| `ENABLE_SHARED_GOOGLE_CALENDAR` | `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Syncs registered quizzes to a shared team Google Calendar (see [Step 7](#step-7-optional-configure-shared-team-google-calendar)). |
| `ENABLE_ICAL_EXPORT`            | _(none)_                                                                                   | Personal `.ics` calendar downloads & "Add to Google Calendar" links.                                                              |
| `ENABLE_WHATSAPP_SHARE`         | _(none)_                                                                                   | 1-tap WhatsApp lineup and RSVP sharing buttons.                                                                                   |
| `ENABLE_EMAIL_REGISTRATION`     | _(none)_                                                                                   | Pre-filled email registration mailto actions.                                                                                     |

---

## Step 7: (Optional) Configure Shared Team Google Calendar

To automatically sync registered quizzes to your team's shared Google Calendar:

1. **Google Cloud Console:**
   - Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable the **Google Calendar API**.
   - Navigate to **IAM & Admin > Service Accounts** and create a Service Account (e.g., `be-quiz-sync@<project-id>.iam.gserviceaccount.com`).
   - Under the service account's **Keys** tab, select **Add Key > Create new key > JSON** and download the file.
2. **Share Google Calendar:**
   - Open [Google Calendar](https://calendar.google.com/), hover over your team's calendar, click `⋮` > **Settings and sharing**.
   - Under **Share with specific people or groups**, add the Service Account email.
   - Set Permission to: **"Make changes to events"** (_"Wijzigingen aanbrengen in afspraken"_).
   - Copy the **Calendar ID** (under _Integrate calendar_, e.g., `xyz...@group.calendar.google.com`).
3. **Add Vercel Environment Variables:**
   - `ENABLE_SHARED_GOOGLE_CALENDAR`: `"true"`
   - `GOOGLE_CALENDAR_ID`: Your calendar ID from step 2.
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`: The `client_email` from your downloaded JSON.
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`: The `private_key` from your downloaded JSON. Paste either directly as multiline PEM into the Vercel Dashboard secret field or with escaped `\n` characters (the app automatically normalizes line endings).

---

## Step 8: Trigger a Production Redeploy

Whenever environment variables or storage connections are added:

### Via Vercel Dashboard:

- Go to the **Deployments** tab.
- Click the three dots `...` on the latest deployment and click **Redeploy**.

### Via Vercel CLI (Terminal):

```bash
npx vercel deploy --prod
```

---

## Vercel Build & Preview Behavior

- On **Vercel Production** (`VERCEL_ENV=production`), `npm run build` automatically runs `npx prisma migrate deploy` before `next build`.
- On **Vercel Preview** (`VERCEL_ENV=preview`), `npm run build` skips `npx prisma migrate deploy` so PR previews do not mutate a shared Production database.
- Commits containing `[vercel skip]`, `[skip deploy]`, `[skip ci]`, or `[ci skip]` skip Vercel builds via `vercel.json` `ignoreCommand`.
- To pull Vercel environment variables locally:
  ```bash
  npx vercel env pull .env.local --environment=production
  ```
