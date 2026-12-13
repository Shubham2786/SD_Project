# Requirements & System Design Syllabus Traceability Matrix

| Syllabus / Prompt Topic | Implementation Target | Status | Verification Method |
| --- | --- | --- | --- |
| Modular Monolith Architecture | `apps/api/src/modules/*` | Planned (Phase 1–6) | Module boundary & lint checks |
| Client-Server & Separation of Concerns | `apps/web`, `apps/mobile` -> `apps/api` | Planned (Phase 1–2) | E2E + API contract tests |
| Distributed Deployment & Horizontal Scaling | `infrastructure/nginx/`, `docker-compose.yml` replicas | Planned (Phase 7) | Multi-replica concurrency & WS tests |
| Event-Driven Design & Transactional Outbox | `OutboxEvent` + `apps/worker` publisher | Planned (Phase 3/6) | Crash-before-publish recovery test |
| REST & WebSockets (Socket.IO + Redis Adapter) | `/api/v1/*` + `TrackingGateway` | Planned (Phase 1/4/7) | Supertest + Socket.IO multi-replica test |
| UML & Architecture Diagrams | `docs/architecture/*`, `docs/database/ERD.md`, `PROJECT_GUIDE.md` | In Progress (Phase 0) | Doc verification script |
| Concurrency Control, Locks & Deadlock Prevention | Global lock order + `SELECT FOR UPDATE` + retries | Planned (Phase 3/5) | 12 mandatory concurrency tests |
| Idempotency & Race Conditions | `IdempotencyRecord`, `ProcessedEvent`, `version` guards | Planned (Phase 3/6) | Concurrent SOS & duplicate job tests |
| Database Indexing & Transactions | `packages/database/prisma/migrations/*` | Planned (Phase 1–5) | `EXPLAIN ANALYZE` + integration tests |
| Caching & Geospatial Lookup | Redis GEO + Cache-aside (`Tracking`, `Dispatch`) | Planned (Phase 4) | Integration + Redis outage test |
| Asynchronous Processing & Backpressure | BullMQ (`apps/worker`) + isolated queues | Planned (Phase 6) | Worker crash & load tests |
| Observability & Performance Profiling | Pino, Prometheus, Grafana, OpenTelemetry, k6 | Planned (Phase 8) | k6 benchmarks in `docs/benchmarks/` |
| Security, RBAC & Privacy Minimization | Argon2id, JWT, rotating refresh, hashed tracking tokens | Planned (Phase 2/4) | Auth & IDOR security integration tests |
| HCI (Norman's Cycle, Shneiderman's Rules, A11y) | `apps/web` (shadcn/ui) & `apps/mobile` (Expo) | Planned (Phase 2–5) | Playwright E2E + manual UX checklist |
| Design Patterns (Strategy, State, Factory, Adapter, etc.) | `packages/domain`, `apps/api/src/modules/*` | Planned (Phase 3–6) | Unit tests + `docs/patterns/*.md` |
| Conceptual / Future Only | CDN/Edge delivery, Kafka, Kubernetes, Wearable IoT | Documented Only | Explicitly separated in `PROJECT_GUIDE.md` Ch. 15 & 17 |

