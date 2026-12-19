# BE-Quiz Documentation Index

This directory separates **current** documentation from **historical / archived** records so it is always clear what applies today.

## Current Documentation

| Path                                              | Purpose                                                                                                                                                    |
| :------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`roadmap.md`](./roadmap.md)                      | Active priorities and future backlog only                                                                                                                  |
| [`architecture/`](./architecture/overview.md)     | System boundaries, RSVP state model, and roles/permissions                                                                                                 |
| [`database/schema.md`](./database/schema.md)      | PostgreSQL / Prisma schema and entity relationships                                                                                                        |
| [`api/openapi.yaml`](./api/openapi.yaml)          | OpenAPI 3.1 HTTP route contract (single source of truth)                                                                                                   |
| [`infrastructure/`](./infrastructure/overview.md) | Production provider/DNS topology ([overview](./infrastructure/overview.md)) and [backing services, storage & egress](./infrastructure/backing-services.md) |
| [`deployment/`](./deployment/overview.md)         | Compute models, Dokploy migration runbook, [external PocketBase feedback setup](./deployment/pocketbase-feedback.md), and VPS architectures                |
| [`integrations.md`](./integrations.md)            | External integrations matrix and capability guardrails                                                                                                     |
| [`adr/`](./adr/template.md)                       | Architecture Decision Records (MADR format)                                                                                                                |

_(See root [`DEPLOYMENT.md`](../DEPLOYMENT.md) for the step-by-step Dokploy / Docker Compose production guide and [`CHANGELOG.md`](../CHANGELOG.md) for version release notes.)_

---

## Historical & Archive Conventions

- **Topic Archives (`docs/<topic>/archive/`):** Any `archive/` subfolder beneath a topic folder (for example, [`docs/deployment/archive/`](./deployment/archive/vercel.md)) contains superseded or retired guides kept strictly for historical reference.
- **Superpowers Lifecycle (`docs/superpowers/`):**
  - `specs/`, `plans/`, `reviews/`, `audit/` — design, execution, and cost-tracking artifacts (including [`audit/implementation-costs.md`](./superpowers/audit/implementation-costs.md)).
  - `feedback/inbox/` — dated intake notes pending triage or resolution.
  - `feedback/archive-*.md` — completed milestone and retired roadmap item archives.
