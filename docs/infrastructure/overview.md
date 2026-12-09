# Infrastructure Overview & Production Topology

High-level schematic of the production providers, DNS records, hosting stack, and backup store for **be-quiz**.

- For database pooling, dual-mode upload storage, ingress/rate-limiting layers, and outbound API egress, see [Backing Services, Storage & Egress](./backing-services.md).
- For container build, deploy, and backup procedures, see [DEPLOYMENT.md](../../DEPLOYMENT.md) and [Deployment Overview](../deployment/overview.md).
- For software component boundaries, see [Architecture Overview](../architecture/overview.md).

```text
                             ╭─────────────────────────────────────────────╮
                             │         OVHcloud (Registrar & DNS)          │
                             │  Domain: marcbogaerts.be                    │
                             │  Records ─▶ Hostinger VPS:                  │
                             │   • be-quiz.marcbogaerts.be                 │
                             │   • dokploy.marcbogaerts.be                 │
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
╰───────────────────╯   ╰───────────────────────────┬───────────────────────────╯
                                                    │ S3 (TLS)
                                                    │ destination configured;
                                                    │ backup jobs pending (#E.2)
                                                    ▼
                        ╭───────────────────────────────────────────────────────╮
                        │               Backblaze B2 (S3 Store)                 │
                        │  Bucket:   be-quiz-backups-mb                         │
                        │  Region:   eu-central                                 │
                        │  Endpoint: s3.eu-central-003.backblazeb2.com          │
                        ╰───────────────────────────────────────────────────────╯
```

## Provider & Binding Summary

| Layer                 | Provider      | Active Binding / Location                                                                                             |
| :-------------------- | :------------ | :-------------------------------------------------------------------------------------------------------------------- |
| **Domain & DNS**      | OVHcloud      | `marcbogaerts.be` (`be-quiz.marcbogaerts.be`, `dokploy.marcbogaerts.be`)                                              |
| **Source**            | GitHub        | `Controlix/be-quiz` (`main`, manual deploy trigger)                                                                   |
| **Hosting & Runtime** | Hostinger VPS | Paris, France — Dokploy + Traefik + `be-quiz-8c0dsm` stack                                                            |
| **S3 Object Store**   | Backblaze B2  | `be-quiz-backups-mb` (`eu-central` / `s3.eu-central-003.backblazeb2.com`, Dokploy destination `backblaze-b2-be-quiz`) |
