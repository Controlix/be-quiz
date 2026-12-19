# Infrastructure Overview & Production Topology

High-level schematic of the production providers, DNS records, hosting stack, and backup store for **be-quiz**.

- For database pooling, dual-mode upload storage, ingress/rate-limiting layers, and outbound API egress, see [Backing Services, Storage & Egress](./backing-services.md).
- For container build, deploy, and backup procedures, see [DEPLOYMENT.md](../../DEPLOYMENT.md), [Deployment Overview](../deployment/overview.md), and [External PocketBase Feedback Setup](../deployment/pocketbase-feedback.md).
- For software component boundaries, see [Architecture Overview](../architecture/overview.md).

```text
                             ╭─────────────────────────────────────────────╮
                             │         OVHcloud (Registrar & DNS)          │
                             │  Domain: marcbogaerts.be                    │
                             │  Records ─▶ Hostinger VPS & Resend:         │
                             │   • be-quiz.marcbogaerts.be                 │
                             │   • feedback.marcbogaerts.be (PocketBase)   │
                             │   • dokploy.marcbogaerts.be                 │
                             │   • notify.marcbogaerts.be (DKIM/SPF)       │
                             ╰──────────────────────┬──────────────────────╯
                                                    │ HTTPS
                                                    ▼
                        ╭───────────────────────────────────────────────────────╮
                        │           Hostinger VPS (Paris, France)               │
                        │                                                       │
                        │  Traefik (Let's Encrypt TLS)                          │
                        │   ├─ dokploy.marcbogaerts.be ──▶ Dokploy UI           │
                        │   ├─ feedback.marcbogaerts.be ─▶ PocketBase (:8090)   │
                        │   └─ be-quiz.marcbogaerts.be (+ ratelimit)            │
                        │          │ HTTP :3000                                 │
                        │          ▼                                            │
╭───────────────────╮   │  Dokploy (Compose: be-quiz-8c0dsm)                    │
│      GitHub       │   │   ├─ app ─────────▶ [uploads_data] (flyers only)      │
│ Controlix/be-quiz │──▶│   ├─ migrate         │ HTTPS POST (ENABLE_FEEDBACK)   │
│ (main, manual)    │   │   └─ postgres ────▶ [postgres_data]                   │
╰─────────┬─────────╯   │                      ▼                                │
          │             │  Dokploy (Standalone: PocketBase v0.43.1, ADR 0016)   │
          │             │   └─ pocketbase ──▶ [pocketbase-data] (SQLite + shots)│
          │             ╰──────┬───────────────────────────────┬────────────────╯
          │                    │ HTTPS (TLS)                   │ S3 (TLS)
          │ CI (lcov.info      │ failure alerts (Dokploy)      │ daily: 03:00 DB (30)
          │ + SONAR_TOKEN)     │ + feedback alerts (PocketBase)│ · 03:15 uploads (14)
          ▼                    ▼                               │ · PocketBase backups
╭───────────────────╮  ╭─────────────────────────────────╮     ▼
│  SonarQube Cloud  │  │      Resend (Alert Email)       │  ╭────────────────────────────────╮
│ Controlix_be-quiz │  │ Sender: @notify.marcbogaerts.be │  │    Backblaze B2 (S3 Store)     │
│ org: controlix    │  │ api.resend.com                  │  │ Bucket:   be-quiz-backups-mb   │
│ sonarcloud.io     │  ╰─────────────────────────────────╯  │ Region:   eu-central           │
╰───────────────────╯                                       │ Endpoint: s3.eu-central-003    │
                                                            │           .backblazeb2.com     │
                                                            ╰────────────────────────────────╯
```

## Provider & Binding Summary

| Layer                   | Provider        | Active Binding / Location                                                                                                                  |
| :---------------------- | :-------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **Domain & DNS**        | OVHcloud        | `marcbogaerts.be` (`be-quiz.marcbogaerts.be`, `feedback.marcbogaerts.be`, `dokploy.marcbogaerts.be`, `notify.marcbogaerts.be`)             |
| **Source**              | GitHub          | `Controlix/be-quiz` (`main`, manual deploy trigger; Actions CI runs `check:all` + `docker-smoke`)                                          |
| **Code Quality & SAST** | SonarQube Cloud | `Controlix_be-quiz` (`controlix` org, `sonarcloud.io` — GitHub Actions CI-only scan via `SONAR_TOKEN`, Quality Gate + `lcov.info`)         |
| **Hosting & Runtime**   | Hostinger VPS   | Paris, France — Dokploy + Traefik + `be-quiz-8c0dsm` stack + isolated PocketBase `v0.43.1` service (`ADR 0016`)                            |
| **S3 Object Store**     | Backblaze B2    | `be-quiz-backups-mb` (`eu-central` / `s3.eu-central-003.backblazeb2.com`, Dokploy destination `backblaze-b2-be-quiz`)                      |
| **Email Alerts**        | Resend          | `notify.marcbogaerts.be` (`alerts@notify.marcbogaerts.be` — Dokploy backup failure alerts & PocketBase `feedback.pb.js` maintainer alerts) |
