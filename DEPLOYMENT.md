# Deployment Guide: KwisVrienden on Vercel

This guide outlines the step-by-step procedure to deploy and configure this application on **Vercel** with a managed PostgreSQL database and Vercel Blob storage.

For detailed compute models (including Docker standalone containers), see [docs/deployment/overview.md](docs/deployment/overview.md).  
For backing services, database pooling, and dual-mode storage, see [docs/infrastructure/overview.md](docs/infrastructure/overview.md).  
For the software service boundaries, see [docs/architecture/overview.md](docs/architecture/overview.md).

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

### Core Variables by Deployment Platform

| Variable                | Vercel | Docker / Dokploy | Description                                                                                                                 |
| :---------------------- | :----- | :--------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | Yes    | Auto-built       | PostgreSQL connection string (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` build this in `docker-compose.prod.yml`). |
| `BLOB_READ_WRITE_TOKEN` | Yes    | **Omit**         | Enables Vercel Blob uploads. Omit on Docker/Dokploy so uploads persist to `/app/public/uploads` on disk.                    |
| `APP_URL`               | Yes    | Yes              | Canonical public URL (e.g. `https://quiz.example.com`), needed for invite links, `.ics` URLs, and share text.               |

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

## Routine Operations & Maintenance

### Update Database Schema

When you modify `prisma/schema.prisma`, generate a versioned SQL migration locally and commit `prisma/migrations/` alongside `prisma/schema.prisma`:

```bash
# Author a new migration against your local PostgreSQL database:
npm run db:migrate -- --name describe_your_change
```

On **Vercel Production** (`VERCEL_ENV=production`), `npm run build` automatically runs `npx prisma migrate deploy` before `next build` (Vercel **Preview** builds skip `prisma migrate deploy` when sharing the Production database). To apply pending migrations manually from a workstation using a direct PostgreSQL URL:

```bash
DATABASE_URL="your-direct-production-url" npx prisma migrate deploy
```

### Inspect Database Data

To view or edit database records with a browser UI:

```bash
DATABASE_URL="your-production-url" npx prisma studio
```

### Pull Remote Environment Variables Locally

To pull production environment variables to a local `.env.local` file:

```bash
npx vercel env pull .env.local --environment=production
```

### Storage Garbage Collection & Orphan Pruning

The application automatically collects orphaned uploads in the background when assets are uploaded (throttled to once every 24 hours, safely deleting only unreferenced files older than 24 hours; see ADR 0007).

To manually inspect or prune storage on demand:

```bash
# Preview unreferenced candidates in dry-run mode (safe, no deletion):
npm run prune-uploads -- --dry-run

# Run cleanup with 24-hour retention safety window:
npm run prune-uploads

# Force immediate pruning (developer/testing use only, bypasses 24h retention):
npm run prune-uploads -- --force
```
