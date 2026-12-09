# Infrastructure Overview & Production Topology

High-level schematic of the production providers, DNS records, hosting stack, and backup store for **be-quiz**.

- For database pooling, dual-mode upload storage, ingress/rate-limiting layers, and outbound API egress, see [Backing Services, Storage & Egress](./backing-services.md).
- For container build, deploy, and backup procedures, see [DEPLOYMENT.md](../../DEPLOYMENT.md) and [Deployment Overview](../deployment/overview.md).
- For software component boundaries, see [Architecture Overview](../architecture/overview.md).

```text
                             ╭─────────────────────────────────────────────╮
                             │         OVHcloud (Registrar & DNS)          │
                             │  Domain: marcbogaerts.be                    │
                             │  Records ─▶ Hostinger VPS & Resend:         │
                             │   • be-quiz.marcbogaerts.be                 │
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
                        │   └─ be-quiz.marcbogaerts.be (+ ratelimit)            │
                        │          │ HTTP :3000                                 │
                        │          ▼                                            │
╭───────────────────╮   │  Dokploy (Compose: be-quiz-8c0dsm)                    │
│      GitHub       │   │   ├─ app ─────────▶ [uploads_data]                    │
│ Controlix/be-quiz │──▶│   ├─ migrate                                          │
│ (main, manual)    │   │   └─ postgres ────▶ [postgres_data]                   │
╰───────────────────╯   ╰──────┬───────────────────────────┬────────────────────╯
                               │ HTTPS (TLS)               │ S3 (TLS)
                               │ failure alerts            │ daily: 03:00 DB (30)
                               │ (DB + Volume)             │ · 03:15 uploads (14)
                               ▼                           ▼
           ╭────────────────────────────────╮  ╭────────────────────────────────╮
           │      Resend (Alert Email)      │  │     Backblaze B2 (S3 Store)    │
           │  Sender: @notify.marcbogaerts.be  │  │  Bucket:   be-quiz-backups-mb│
           │  api.resend.com                │  │  Region:   eu-central          │
           ╰────────────────────────────────╯  │  Endpoint: s3.eu-central-003   │
                                               │            .backblazeb2.com    │
                                               ╰────────────────────────────────╯
```

## Provider & Binding Summary

| Layer                 | Provider      | Active Binding / Location                                                                                                |
| :-------------------- | :------------ | :----------------------------------------------------------------------------------------------------------------------- |
| **Domain & DNS**      | OVHcloud      | `marcbogaerts.be` (`be-quiz.marcbogaerts.be`, `dokploy.marcbogaerts.be`, `notify.marcbogaerts.be`)                       |
| **Source**            | GitHub        | `Controlix/be-quiz` (`main`, manual deploy trigger)                                                                      |
| **Hosting & Runtime** | Hostinger VPS | Paris, France — Dokploy + Traefik + `be-quiz-8c0dsm` stack                                                               |
| **S3 Object Store**   | Backblaze B2  | `be-quiz-backups-mb` (`eu-central` / `s3.eu-central-003.backblazeb2.com`, Dokploy destination `backblaze-b2-be-quiz`)    |
| **Backup Alerts**     | Resend        | `notify.marcbogaerts.be` (`alerts@notify.marcbogaerts.be`, Dokploy `Resend Backup Alerts` for DB & Volume backup events) |
