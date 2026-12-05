# Archive: Retired & Superseded Roadmap Items

This document records roadmap items that were intentionally **retired or superseded** rather than implemented, keeping `docs/roadmap.md` strictly focused on active priorities.

---

## Retired Items

### #12. Vercel Functions Storage & Serverless Bundle Optimization

- **Retired Date:** 2026-12-05
- **Original Backlog Item:** Part 1, Item 12 (Infrastructure / Storage Optimization)
- **Archived Analysis:** [`docs/deployment/archive/2026-11-15-vercel-functions-storage-analysis-optimization-plan.md`](../deployment/archive/2026-11-15-vercel-functions-storage-analysis-optimization-plan.md)
- **Reason for Retirement:**
  - Immediate quota pressure was resolved on 2026-11-23 via Vercel retention policies and manual deployment cleanup.
  - Following successful rollout and production validation of the Dokploy Compose stack (`v2.9.0`), **Dokploy / Docker** is now the preferred primary production deployment strategy, rendering Vercel Hobby Functions Storage optimization unnecessary.
