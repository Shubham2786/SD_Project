# Smart Ambulance & Emergency Response System — Complete Engineering & Learning Guide

> **Academic Simulation Notice**: This repository is an academic System Design simulation. It is **not** a certified medical device or real emergency dispatch system. All patient profiles, ambulances, hospitals, and external notifications (SMS/Push/Routing) use synthetic data and safe mock adapters by default.

---

## Chapter 1 — Project Introduction

### 1.1 Problem Statement
Emergency coordination spans multiple concurrent actors—patients/bystanders, ambulance crews, dispatchers, hospital staff, and family members. Naive CRUD implementations fail catastrophically under contention: two emergencies double-book the same ambulance, two crews reserve the last ICU bed, a crashed API drops a 30-second driver timeout, or stale GPS packets overwrite newer locations.

### 1.2 Objectives
Demonstrate production-grade System Design principles inside a maintainable TypeScript monorepo:
- End-to-end lifecycle: `Manual SOS -> Emergency Registration -> Ambulance Allocation -> Driver Acceptance -> Live Tracking -> Patient Pickup -> Hospital Recommendation -> Hospital Reservation & Acknowledgment -> Transport -> Handover -> Trip Closure`.
- Concurrency safety enforced at both application and PostgreSQL storage layers.
- Durable asynchronous processing via Transactional Outbox + BullMQ.
- Clean object-oriented design patterns and SOLID boundaries.

### 1.3 User Roles & Scope
Full role matrix and functional/non-functional requirements are specified in [SRS.md](./docs/requirements/SRS.md). Hard exclusions: no IoT/wearable vitals ingestion, no AI clinical diagnosis, and no Kafka/Kubernetes/MongoDB/microservices in the initial implementation.

---

## Chapter 2 — Technology Stack

| Layer | Technology | Why Selected | Alternatives Considered |
| --- | --- | --- | --- |
| Language | TypeScript (`strict: true`) + SQL | Shared end-to-end DTOs/domain logic + storage-level SQL constraints | Java/Go (adds multi-language friction) |
| Monorepo | pnpm + Turborepo | Fast workspace linking and task graph | Nx, npm workspaces |
| Backend API | NestJS + Socket.IO + Pino + Swagger | Modular monolith DI, guards, interceptors, WS gateways | Express alone, Next.js API routes |
| Worker | Node/NestJS standalone + BullMQ | Delayed expiry timers + bulkhead queues | Kafka (overkill), DB polling alone |
| Database | PostgreSQL 16 + Prisma + SQL constraints | Partial unique indexes, `CHECK`, `FOR UPDATE`, `SKIP LOCKED` | MongoDB, MySQL |
| Cache/Realtime | Redis 7 (`redis-cache` + `redis-queue`) | `GEOADD`/`GEOSEARCH`, Socket.IO Redis adapter, `noeviction` queue isolation | In-memory Maps (breaks replicas) |
| Web / Mobile | Next.js App Router + Tailwind + Leaflet / Expo Router | Single web + single role-aware mobile client with zero business logic duplication | Separate Vite SPA |
| Observability | Prometheus, Grafana, Pino correlation IDs | Structured telemetry & non-PII metrics | Console logging |

---

## Chapter 3 — High-Level Architecture

See [HLD.md](./docs/architecture/HLD.md) and [LLD.md](./docs/architecture/LLD.md) for full container and module diagrams.

```mermaid
flowchart LR
    Clients["Web (Next.js) & Mobile (Expo)"] -->|HTTPS / WSS| Nginx["Nginx Load Balancer"]
    Nginx --> API["apps/api Replicas (NestJS Modular Monolith)"]
    API -->|ACID + Outbox| PG[("PostgreSQL 16")]
    API -->|GEO / PubSub / WS Adapter| RedisCache[("Redis Cache")]
    Worker["apps/worker Replicas"] -->|SKIP LOCKED| PG
    Worker -->|BullMQ Jobs| RedisQueue[("Redis Queue (noeviction)")]
    Worker -->|Pub/Sub Fanout| RedisCache
```

---

## Chapter 4 — Repository Structure

- `apps/api`: NestJS modular monolith (`auth`, `users`, `authorization`, `patients`, `emergencies`, `dispatch`, `ambulances`, `tracking`, `hospitals`, `hospital-reservations`, `trips`, `notifications`, `audit`, `outbox`, `integrations`, `configuration`, `health`, `metrics`, `simulation`).
- `apps/worker`: Standalone BullMQ worker + Outbox publisher + recovery scanner.
- `apps/web`: Next.js App Router portals (`/login`, `/sos`, `/dispatcher`, `/hospital`, `/admin`, `/track/[token]`, `/simulation`).
- `apps/mobile`: Unified Expo Router app (`/login`, `/patient`, `/crew`).
- `packages/*`: `types`, `validation`, `contracts`, `config`, `domain`, `database`.
- `infrastructure/`: Dockerfiles, Nginx config, Prometheus config.
- `tests/`: Concurrency suite (`tests/concurrency`), Playwright E2E (`tests/e2e`), k6 load script (`tests/load`).
- `docs/`: Specifications, ADRs (`docs/adr/`), pattern walkthroughs (`docs/patterns/`), learning guides (`docs/learning/`).

---

## Chapter 5 — File-by-File Explanation

For the curated human index see [FILE_INDEX.md](./docs/learning/FILE_INDEX.md); for the auto-extracted file inventory (116+ tracked files with line counts and exported symbols) see [GENERATED_INVENTORY.md](./docs/learning/GENERATED_INVENTORY.md); for the recommended study sequence see [READING_ORDER.md](./docs/learning/READING_ORDER.md).

---

## Chapter 6 — Design Patterns

Every implemented pattern has a dedicated walkthrough in `docs/patterns/`:
- **Strategy**: [STRATEGY.md](./docs/patterns/STRATEGY.md) (`LowestEtaAmbulanceStrategy`, `NearestEligibleAmbulanceStrategy`, `CapabilityAwareAllocationStrategy`, `LowestEtaHospitalStrategy`, `CapacityAwareHospitalStrategy`)
- **State Machine**: [STATE.md](./docs/patterns/STATE.md) (`EmergencyStateMachine`, `AmbulanceStateMachine`, `ASSIGNMENT_TRANSITIONS`, `HOSPITAL_RESERVATION_TRANSITIONS`, `NOTIFICATION_TRANSITIONS`)
- **Specification & Chain of Responsibility**: [SPECIFICATION.md](./docs/patterns/SPECIFICATION.md) (`EligibilityChain`, `IsAmbulanceAvailableSpec`, `HasFreshLocationSpec`, etc.)
- **Factory**: [FACTORY.md](./docs/patterns/FACTORY.md) (`NotificationAdapterFactory`)
- **Adapter**: [ADAPTER.md](./docs/patterns/ADAPTER.md) (`OsrmRoutingAdapter`, `MockRoutingAdapter`, `MockNotificationAdapter`)
- **Proxy (Circuit Breaker)**: [additional-implemented-patterns.md](./docs/patterns/additional-implemented-patterns.md) (`ResilientRoutingProxy`)
- **Command & Facade**: [COMMAND.md](./docs/patterns/COMMAND.md) (`EmergenciesService`, `DispatchService`, `TripsService`)
- **Observer / Distributed PubSub**: [OBSERVER.md](./docs/patterns/OBSERVER.md) (`OutboxPublisher` -> Redis Pub/Sub -> `TrackingGateway`)
- **Transactional Outbox & Idempotent Consumer**: [TRANSACTIONAL_OUTBOX.md](./docs/patterns/TRANSACTIONAL_OUTBOX.md)
- **Unit of Work & Persistence Boundary**: [REPOSITORY.md](./docs/patterns/REPOSITORY.md) (`executeInTransaction`, `lockRowsInOrder`)

---

## Chapter 7 — Software Engineering Principles

See [DESIGN_PRINCIPLES.md](./docs/learning/DESIGN_PRINCIPLES.md) and [ANTI_PATTERNS.md](./docs/learning/ANTI_PATTERNS.md) for concrete SRP, OCP, LSP, ISP, DIP, KISS, and YAGNI examples from the repository.

---

## Chapter 8 — End-to-End Workflows

Detailed step-by-step code traces for SOS intake, allocation, driver acceptance, hospital matching, reservation, and atomic trip completion are documented in [CODE_WALKTHROUGH.md](./docs/learning/CODE_WALKTHROUGH.md).

```mermaid
sequenceDiagram
    participant P as Patient
    participant API as apps/api
    participant PG as PostgreSQL
    participant W as apps/worker
    participant C as Ambulance Crew
    P->>API: POST /emergencies (idempotencyKey)
    API->>PG: TX: Emergency + IdempotencyRecord + Audit + Outbox(EmergencyCreated)
    W->>PG: Claim Outbox (SKIP LOCKED)
    W->>PG: Stage 2 Atomic Reserve Ambulance (expiresAt = +30s)
    C->>API: POST /assignments/:id/accept (expectedVersion)
    API->>PG: TX: Lock Emergency->Ambulance->Assignment, Create Trip
```

---

## Chapter 9 — Database Design

See [ERD.md](./docs/database/ERD.md), [TRANSACTIONS.md](./docs/database/TRANSACTIONS.md), [schema.prisma](./packages/database/prisma/schema.prisma), and [constraints.sql](./packages/database/prisma/constraints.sql). PostgreSQL is the sole authoritative store; Redis GEO and caches are ephemeral hints only.

---

## Chapter 10 — Concurrency and Deadlocks

See [CONCURRENCY.md](./docs/architecture/CONCURRENCY.md) and [CONCURRENCY_CONCEPTS.md](./docs/learning/CONCURRENCY_CONCEPTS.md) (including clearly labeled unsafe vs safe allocation comparisons, global lock order `Emergency -> Ambulance -> Assignment/Trip -> HospitalCapacity -> HospitalReservation`, and bounded `40P01`/`40001` full-transaction retries).

---

## Chapter 11 — Distributed Systems

See [DISTRIBUTED_SYSTEMS.md](./docs/learning/DISTRIBUTED_SYSTEMS.md), [FAILURE_RECOVERY.md](./docs/architecture/FAILURE_RECOVERY.md), [docker-compose.scaling.yml](./docker-compose.scaling.yml), and [nginx.conf](./infrastructure/nginx/nginx.conf).

---

## Chapter 12 — Security

See [SECURITY.md](./docs/architecture/SECURITY.md) and [auth-policy.spec.ts](./apps/api/test/auth-policy.spec.ts): Argon2id password hashing, 15m JWTs, SHA-256 rotating refresh tokens with reuse detection, HttpOnly cookies + CSRF on web, SecureStore on mobile, resource-level IDOR checks, and SHA-256 hashed opaque family tracking tokens.

---

## Chapter 13 — Testing

- **Unit Tests**:
  - `packages/domain/test/domain.spec.ts` (9 tests: state machines, aging, eligibility chains, ranking strategies)
  - `apps/api/test/health.spec.ts`, `integrations.spec.ts`, `auth-policy.spec.ts` (6 tests)
  - `apps/worker/test/queues.spec.ts` (1 test)
- **Concurrency & Integration Suite** (12 mandatory real PostgreSQL + Redis scenarios): [tests/concurrency/concurrency.spec.ts](./tests/concurrency/concurrency.spec.ts) (run with `RUN_INTEGRATION_TESTS=true`).
- **E2E & Load Tests**: [tests/e2e/workflow.spec.ts](./tests/e2e/workflow.spec.ts) (Playwright) and [tests/load/sos-and-gps.k6.js](./tests/load/sos-and-gps.k6.js) (k6).

---

## Chapter 14 — Performance Engineering

Real measured benchmarks (baseline vs optimized vs horizontal scaling, plus 100-packet GPS/Socket.IO latency) are recorded in [BASELINE_AND_OPTIMIZATION.md](./docs/benchmarks/BASELINE_AND_OPTIMIZATION.md):
- **GPS + Socket.IO**: `100/100` delivered, HTTP `p95 = 24 ms`, Socket.IO end-to-end delivery `p95 = 25 ms` (within `< 1,000 ms` target).
- **SOS API (50 VUs, 40s)**: Baseline `p95 = 1.42 s` (`23.75 req/s`) -> Optimized `p95 = 872.72 ms` (`30.85 req/s`, `0.00%` errors) -> Nginx 2-API + 2-Worker `p50 = 293.15 ms` (`0.00%` errors, `0` invariant violations).
- Prometheus instrumentation is live at `GET /api/v1/metrics` via [metrics.module.ts](./apps/api/src/modules/metrics/metrics.module.ts).

---

## Chapter 15 — System Design Syllabus Mapping

See [TRACEABILITY.md](./docs/requirements/TRACEABILITY.md) mapping every implemented topic and explicitly separating future/conceptual topics (CDN/Edge, Kafka, Kubernetes, Wearable IoT).

---

## Chapter 16 — Interview and Viva Preparation

See [VIVA_QUESTIONS.md](./docs/learning/VIVA_QUESTIONS.md) and all 15 Architecture Decision Records in [docs/adr/](./docs/adr/).

---

## Chapter 17 — Future Improvements & Current Limitations

- **UI/UX Design System & UML/HCI Alignment**: See [UI_UX_DESIGN_SYSTEM.md](./docs/UI_UX_DESIGN_SYSTEM.md), [ARCHITECTURE_ALIGNMENT.md](./docs/ARCHITECTURE_ALIGNMENT.md), [REQUIREMENTS_TRACEABILITY.md](./docs/REQUIREMENTS_TRACEABILITY.md), and [CHANGE_SUMMARY.md](./docs/CHANGE_SUMMARY.md).
- **Current Limitations**: See [KNOWN_LIMITATIONS.md](./docs/KNOWN_LIMITATIONS.md) (`apps/mobile` typechecked via `tsc --noEmit` without a live Android/iOS emulator; `p95 < 500ms` under 50-VU SOS bursts requires dedicated DB/host hardware beyond a single laptop (`872.72ms` achieved); mock external adapters are active by default).
- **Future Evolution**: PostgreSQL read replicas for dispatcher analytics, CDC (Debezium) outbox tailing, Kafka event streaming if extracting independent microservices, Kubernetes orchestration, and authorized FHIR/HL7 hospital bed integrations.

