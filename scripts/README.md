# Utility & Maintenance Scripts

Operational, reporting, and local development scripts for **be-quiz**.

---

## Reporting & Cost Audits

### `changelog-costs.ts` (`npm run stats:costs`)

Aggregates local OpenCode session API-equivalent costs across `CHANGELOG.md` releases using Git `v*` tag timestamps (`(prevTagTime, tagTime]`).

- **Print to stdout:**
  ```bash
  npm run stats:costs
  ```
- **Update the local snapshot file (`temp/` is git-ignored):**
  ```bash
  npm run stats:costs -- --out temp/changelog-costs.md
  ```
- **Flags:** `--out <path>` or `--out=<path>` (via `scripts/lib/cliOutput.ts`).
- **Notes:** Requires `opencode` and `git` locally. Run after creating/pushing a `vX.Y.Z` release tag so the new version window is bounded cleanly.

### `release-stats.ts` (`npm run stats:releases`)

Tracks production vs. test lines of code and test-file counts across `v*` Git tags.

- **Print Markdown table & ASCII chart:**
  ```bash
  npm run stats:releases
  ```
- **Write Markdown report to `temp/`:**
  ```bash
  npm run stats:releases -- --out temp/release-stats.md
  ```
- **Output JSON:**
  ```bash
  npm run stats:releases -- --json
  ```

---

## Storage, Container & Dev Utilities

| Script               | Command                              | Purpose                                                                                                                                          |
| :------------------- | :----------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `prune-uploads.ts`   | `npm run prune-uploads`              | Prunes unreferenced flyer files in `public/uploads/`. Supports `-- --dry-run` (preview) and `-- --force` (bypass 24h TTL).                       |
| `docker-smoke.sh`    | `./scripts/docker-smoke.sh`          | Builds and smoke-tests `docker-compose.prod.yml` (`migrate`, `app` healthcheck, `GET /auth/login`, `UID 1001` runtime `/uploads/` serving).      |
| `docker-measure.sh`  | `./scripts/docker-measure.sh`        | Measures cold/warm build durations, exact image sizes, layer counts, and unpacked `/app/node_modules` breakdowns for `migrator` and `runner`.    |
| `stop-dev.sh`        | `npm stop`                           | Stops local `next dev` processes and listeners on `PORT` (default `3000`).                                                                       |
| `download-flyers.sh` | `./scripts/download-flyers.sh [dir]` | Copies uploaded flyers from the Dokploy `uploads_data` volume via SSH (`DOKPLOY_HOST`, `DOKPLOY_SSH_USER`, `DOKPLOY_SSH_KEY`, `DOKPLOY_VOLUME`). |
