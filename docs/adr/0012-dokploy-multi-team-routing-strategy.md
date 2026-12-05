# ADR 0012: Multi-Team URL Routing & Isolation on Dokploy

**Date:** 2026-12-05  
**Status:** Proposed (Exploration)  
**Deciders:** Marc

---

## Context & Problem Statement

Following the migration of primary production hosting to Dokploy / Docker Compose ([ADR 0010](0010-dokploy-docker-primary-hosting.md)) and the retirement of the `be-quiz` Vercel project, the question arises of how to host a second independent quiz team on the same Dokploy VPS.

Specifically, we evaluated what URL and reverse-proxy topology is possible on Dokploy:

1. Giving each team its own **subdomain** (e.g., `be-quiz.marcbogaerts.be` and `team-2.be-quiz.marcbogaerts.be`).
2. Serving multiple teams under **subpaths on a single domain** (e.g., `be-quiz.marcbogaerts.be/team-2`), either via reverse-proxy rewriting (Traefik / Nginx) or Next.js `basePath`.
3. Hosting all teams inside a single multi-tenant container.

### Relationship to Existing ADRs (Supersession Analysis)

- **Does NOT supersede [ADR 0010](0010-dokploy-docker-primary-hosting.md):** `ADR 0010` (`Accepted`) establishes Dokploy / Docker Compose as the primary hosting platform and remains in full effect. Because this ADR is an exploratory `Proposed` record focusing specifically on **URL routing topologies** for multi-team Dokploy deployments, it extends `ADR 0010` rather than replacing it.
- **Succeeds the retired exploration in [ADR 0006](0006-multi-team-deployment-strategy.md):** `ADR 0006` (`Multi-Team Deployment Strategy`) remained `Proposed` and assumed Vercel + Vercel Blob; it was already marked `Superseded by ADR 0010`. This ADR captures the equivalent multi-team exploration for the Dokploy/Docker architecture referenced in [VPS Deployment Architectures](../deployment/vps-architectures.md).

## Decision Drivers

- **Strict Cross-Team Isolation:** Teams must not share databases, uploaded flyers/screenshots, capability flags, or browser session cookies.
- **Zero or Minimal Code Complexity:** Avoid invasive multi-tenant database rewrites or brittle proxy hacks.
- **Next.js App Router Compatibility:** Respect how Next.js `output: "standalone"`, client bundles (`/_next/static/*`), RSC payloads, Server Actions, and route redirects actually resolve URLs.
- **Operational Simplicity on Dokploy:** Leverage `docker-compose.prod.yml` and Dokploy's built-in Traefik reverse proxy with automated Let's Encrypt HTTPS.

## Considered Options

1. **Option 1: Subdomain per Team + Isolated Dokploy Compose Stack (Proposed / Preferred)**
   - Deploy a separate Dokploy Compose service per team pointing to the same repository and `docker-compose.prod.yml`, mapped to its own subdomain (e.g., `team-2.be-quiz.marcbogaerts.be` or `team2-quiz.marcbogaerts.be`) via Dokploy's Traefik **Domains** tab.
   - Because `docker-compose.prod.yml` has no hardcoded `container_name` or host `ports` bindings (`expose: ["3000"]` only), each Compose stack gets isolated `postgres_data` and `uploads_data` volumes and an isolated `be_quiz_net` network.
   - Session cookies (`session_token` in `src/actions/authActions.ts` and `src/app/auth/join/route.ts`) omit the `Domain` attribute, making them host-only cookies that never collide even between `be-quiz.marcbogaerts.be` and `team-2.be-quiz.marcbogaerts.be`.
   - _Pros:_
     - **Zero code changes:** Works immediately with the current single-tenant codebase and `Dockerfile`.
     - **Complete isolation:** Separate PostgreSQL databases, `/app/public/uploads` volumes, `APP_URL` values, capability flags, and host-scoped session cookies.
     - **Lightweight footprint:** ~450 MB RAM and ~1.2 GB disk for 2 teams (per [VPS Deployment Architectures](../deployment/vps-architectures.md), Architecture A).
     - **Automated HTTPS:** Dokploy's Traefik issues and renews Let's Encrypt certificates per subdomain out of the box.
   - _Cons:_
     - Requires one DNS record per subdomain (or a wildcard `*.be-quiz.marcbogaerts.be` record) and separate domain bookmarks per team.

2. **Option 2: Same-Domain Subpath via Reverse-Proxy Path/Header Rewriting Only (Traefik / Nginx) (Not Viable)**
   - Run unmodified `be-quiz` containers and place Nginx (or Traefik path stripping) in front to rewrite `/team-2/...` → `/...`, `Location` redirects, and `Set-Cookie` paths (`proxy_cookie_path`).
   - _Pros:_
     - Single hostname without modifying Next.js build configuration (if it worked cleanly).
   - _Cons:_
     - **Root-relative assets & `fetch` escape the subpath:** Unmodified Next.js emits `/_next/static/*`, `/uploads/*` (`src/lib/storage.ts`, `src/lib/feedbackStorage.ts`), `fetch("/api/quizzes/extract")` (`src/components/FlyerUploader.tsx`), and `/api/quizzes/[id]/calendar.ics` (`src/components/ActionToolbar.tsx`), all of which browsers resolve against `/` (hitting Team 1 or 404ing).
     - **RSC & Server Action navigation bypasses `Location` rewriting:** Client router transitions and RSC flight payloads do not rely solely on standard HTTP `302` `Location` headers.
     - **Forwarded headers carry origin only:** `src/lib/requestUrl.ts` (`getRequestOrigin`, `getAppOriginFromHeaders`) derives protocol + host without any path prefix, so redirects in `src/proxy.ts`, `src/app/auth/join/route.ts`, and `src/app/auth/logout/route.ts` always jump back to `/auth/login` or `/quizzes`.
     - **Body rewriting (`sub_filter`) is brittle:** Rewriting `"/"` across compressed HTML, compiled JS chunks, and dynamic template strings risks corrupting application scripts.
     - **Root cookie leakage:** Even with `proxy_cookie_path`, if Team 1 remains mounted at `/` (`Path=/`), browsers still send Team 1's `session_token` cookie on `/team-2` requests.

3. **Option 3: Same-Domain Subpath via Build-Time Next.js `basePath` + Isolated Compose Stacks (Viable Fallback)**
   - Configure Next.js `basePath` in `next.config.ts` via a Docker build argument (e.g., `BASE_PATH=/team-1`, `BASE_PATH=/team-2`) and route each prefix in Dokploy's Traefik without stripping the prefix.
   - _Pros:_
     - Preserves full database/volume isolation while exposing both teams under one domain (`be-quiz.marcbogaerts.be/team-1`, `be-quiz.marcbogaerts.be/team-2`).
     - Uses Dokploy's built-in Traefik (no extra Nginx container required).
   - _Cons:_
     - **Build-time coupling:** Per Next.js documentation (`basePath.md`), `basePath` is inlined into client JS bundles at `next build` time and cannot be changed at runtime.
     - **Code changes required before adoption:** Must prefix non-`<Link>` URLs (`FlyerUploader.tsx` `fetch`, `ActionToolbar.tsx` `.ics` links, `storage.ts`/`feedbackStorage.ts` `/uploads/` paths, `proxy.ts`/`join`/`logout` redirects), update the Compose healthcheck path, scope `session_token` cookie `path` to `basePath` in `authActions.ts`/`join/route.ts`/`logout/route.ts`, and avoid mounting any team at `/` on the same host.

4. **Option 4: Single Multi-Tenant Application Container (`/[teamSlug]/...` or Host-Routed) (Rejected at Current Scale)**
   - Consolidate all teams into one Next.js container and one PostgreSQL database, adding a `Team`/`Tenant` entity and `teamId` scoping across all Prisma queries, route handlers, upload directories, and auth sessions (Architecture C in [VPS Deployment Architectures](../deployment/vps-architectures.md)).
   - _Pros:_
     - Minimal container count (3 containers total).
   - _Cons:_
     - Requires a massive cross-cutting refactor across schema, services, auth, and UI.
     - High blast radius for cross-team data leaks if any query omits a tenant filter.

## Decision Outcome

**Status:** **Proposed (Not Finalized — Preference: Option 1)**

We propose **Option 1 (Subdomain per Team + Isolated Dokploy Compose Stack)** as the recommended path for multi-team expansion on Dokploy because it satisfies strict database, upload, and session cookie isolation with **zero code changes** and minimal VPS overhead.

If single-domain subpaths (`/team-1`, `/team-2`) become a strict UX requirement in the future, **Option 3 (Build-Time `basePath`)** should be revisited in a dedicated spec before implementation; **Option 2 (Nginx/Traefik path-stripping without `basePath`)** is explicitly ruled out.

## Consequences

- **Positive (if Option 1 is adopted):**
  - Core application code remains single-tenant and free of `basePath` or `teamId` complexity.
  - Each team has full database sovereignty, independent backups, independent `/app/public/uploads` volumes, and independent capability flags (`ENABLE_SHARED_GOOGLE_CALENDAR`, `ENABLE_AI_VISION`, etc.).
  - Browser session cookies are automatically isolated by hostname with no cookie `path` workarounds.
- **Negative / Trade-offs:**
  - Each team requires a subdomain DNS entry and separate Dokploy Compose service configuration.
  - Administrators logging into multiple teams authenticate separately per subdomain.
- **Provisional Invariants (Pending Acceptance):**
  - Multi-team deployments on Dokploy must isolate persistence (`postgres_data`, `uploads_data`) and browser sessions per team rather than relying on reverse-proxy path stripping against root-built Next.js containers.

## Validation & Confirmation

Because this ADR is currently `Proposed`, no secondary Dokploy stack has been provisioned yet. When adopted:

- **Option 1 validation:** Provision a second Dokploy Compose service using `docker-compose.prod.yml` mapped to `team-2.be-quiz.marcbogaerts.be`, run `npx tsx prisma/seed.ts` against its Postgres database, log into both subdomains simultaneously in the same browser, and verify independent sessions, quizzes, and `/uploads/...` assets.
- **Option 3 validation (if chosen instead):** Verify `BASE_PATH` build-arg builds, scoped `Set-Cookie` `Path`, flyer upload/display, `.ics` download, and unauthenticated redirect behavior under `/team-2` before shipping.
