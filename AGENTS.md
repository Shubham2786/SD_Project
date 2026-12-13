# AGENTS.md — Smart Ambulance & Emergency Response System

Persistent engineering instructions, architectural constraints, coding conventions, testing requirements, and critical business invariants for all contributors and AI coding agents working on this repository.

## 1. Project Identity & Scope

- **Name**: Smart Ambulance & Emergency Response System
- **Type**: Academic System Design project (simulation only — **not** a certified medical device or operational emergency dispatch platform).
- **Primary Workflow**:
  `Manual SOS -> Emergency Registration -> Ambulance Allocation -> Driver Acceptance -> Live Tracking -> Patient Pickup -> Hospital Recommendation -> Hospital Reservation & Acknowledgment -> Transport -> Handover -> Trip Closure`
- **Hard Exclusions (Do Not Add)**:
  - No wearable monitoring, IoT vitals ingestion, anomaly detection, or automated clinical diagnosis.
  - No Kafka, Kubernetes, MongoDB, Firebase, or microservices in the initial implementation.
  - Never initiate real emergency calls, real ambulance dispatch, or real SMS messages without explicit user approval. Mock external providers are enabled by default.

## 2. Finalized Technology Stack

- **Language**: TypeScript (strict mode) and SQL (for advanced migrations, constraints, partial unique indexes, and locking). No additional application programming languages.
- **Monorepo**: `pnpm` workspaces + Turborepo (`apps/*`, `packages/*`).
- **Web Frontend (`apps/web`)**: Next.js (App Router), React, Tailwind CSS, shadcn/ui, TanStack Query, Zustand (limited client UI state), React Hook Form + Zod, Leaflet. **Do not** duplicate business logic in Next.js Route Handlers or Server Actions.
- **Mobile Frontend (`apps/mobile`)**: Single React Native + Expo + Expo Router app with role-specific Patient and Ambulance Crew interfaces, TanStack Query, Zustand, `react-native-maps`, `expo-location`, `expo-notifications`, `expo-secure-store`.
- **Backend (`apps/api`)**: NestJS modular monolith, REST (`/api/v1`), Swagger/OpenAPI, Socket.IO (+ `@socket.io/redis-adapter`), `class-validator`, Pino structured JSON logging.
- **Worker (`apps/worker`)**: Independent Node.js/NestJS background worker process consuming BullMQ queues and publishing transactional outbox events.
- **Database (`packages/database`)**: PostgreSQL + Prisma ORM + raw SQL migrations for partial unique indexes, `CHECK` constraints, and row-level locking (`SELECT ... FOR UPDATE`).
- **Cache & Queues**: Redis (GEO, Pub/Sub, cache-aside, Socket.IO adapter) and BullMQ (isolated queue Redis configuration with `noeviction` policy recommended).
- **Security**: Argon2id password hashing, short-lived JWT access tokens, rotating refresh tokens with reuse detection, server-side RBAC + resource-level authorization, opaque hashed tracking tokens.
- **Observability**: Prometheus metrics, Grafana dashboards, OpenTelemetry instrumentation, correlation IDs, structured Pino logs.
- **Testing**: Jest, Supertest, Playwright, k6, plus real PostgreSQL and Redis integration and concurrency tests.

## 3. Architectural Constraints

1. **Modular Monolith**: Organize `apps/api` into focused domain modules (`Auth`, `Users`, `Authorization`, `Patients`, `Emergencies`, `Dispatch`, `Ambulances`, `Tracking`, `Hospitals`, `HospitalCapacity`, `HospitalReservations`, `Trips`, `Notifications`, `Audit`, `Outbox`, `Integrations`, `Configuration`, `Health`, `Metrics`, `Simulation`). Avoid circular dependencies.
2. **Authoritative Source of Truth**: PostgreSQL is the sole authoritative store for emergencies, ambulances, assignments, hospital capacities, hospital reservations, trips, audit records, and outbox events. Redis GEO/cache values are hints only—never allocate solely via a Redis lock.
3. **Stateless API Replicas**: Never store authoritative workflow state in in-memory singletons or process globals.
4. **Transactional Outbox**: Every critical state transition must atomically persist its `AuditEvent` and `OutboxEvent` within the same PostgreSQL transaction.
5. **No Network I/O in DB Transactions**: Never call OSRM, Twilio, Expo, or wait on BullMQ inside a PostgreSQL transaction.

## 4. Global Lock Acquisition Order (Deadlock Prevention)

All multi-entity write transactions MUST acquire row locks in the following strict order (and multiple rows of the same table in ascending primary-key `id` order):

1. `Emergency`
2. `Ambulance`
3. `AmbulanceAssignment` / `Trip`
4. `HospitalCapacity`
5. `HospitalReservation`
6. `Handover` / `Notification` / `AuditEvent` / `OutboxEvent` (append-only inserts)

No transaction may acquire these locks in reverse order. Configure bounded `lock_timeout` and `statement_timeout`, and wrap deadlock/serialization errors (`40P01`, `40001`) in bounded full-transaction retries with exponential backoff and jitter.

## 5. Mandatory Business & Concurrency Invariants

1. An ambulance can have at most **one** active assignment (`RESERVED`, `ACCEPTED`, `EN_ROUTE_TO_PATIENT`, `AT_PICKUP`, `PATIENT_PICKED_UP`, `EN_ROUTE_TO_HOSPITAL`, `AT_HOSPITAL`, `HANDOVER_PENDING`). Enforced by a PostgreSQL partial unique index.
2. An emergency can have at most **one** active ambulance assignment. Enforced by a PostgreSQL partial unique index.
3. An emergency can have at most **one** active hospital reservation (`PENDING_ACKNOWLEDGMENT`, `CONFIRMED`) outside an explicit replacement transaction. Enforced by a PostgreSQL partial unique index.
4. Hospital capacities (`total_capacity`, `occupied_capacity`, `reserved_capacity`, `unavailable_capacity`) can never become negative, and `occupied + reserved + unavailable <= total`. Enforced by PostgreSQL `CHECK` constraints.
5. An expired reservation cannot be accepted; acceptance and timeout expiry are mutually exclusive guarded transitions.
6. A stale timeout job (older `generation` or `reservationId`) cannot release a newer assignment.
7. A `CANCELLED` or `COMPLETED` emergency cannot receive a new assignment or be reopened by delayed events.
8. An ambulance cannot transition to `AVAILABLE` while it has an active assignment or unclosed trip.
9. Every SOS request with the same `(caller_id, operation, idempotency_key)` and identical payload hash returns the original emergency; reusing a key with a different payload returns `409 Conflict`.
10. Every state transition requires explicit server-side state-machine validation, actor authorization, and optimistic `version` check. Never expose generic status-overwrite endpoints.

## 6. Coding & Documentation Conventions

- **TypeScript**: `strict: true`, no implicit `any`, explicit DTOs (`packages/contracts`, `packages/validation`) separating API contracts from Prisma entities.
- **SOLID & Clean Patterns**: Use Strategy for allocation/hospital ranking, State machine tables/classes for lifecycles, Factory/Adapter/Proxy for external integrations, Repository + Unit of Work for persistence boundaries, Specification/Chain of Responsibility for eligibility checks, and Transactional Outbox + Idempotent Consumer for async workflows.
- **Documentation Sync**: Whenever creating or modifying meaningful source files, update `docs/PROGRESS.md`, `docs/learning/FILE_INDEX.md`, relevant `docs/patterns/*.md`, and `PROJECT_GUIDE.md`, and run `pnpm docs:generate` / `pnpm docs:verify`.
- **Verification Gate per Phase**: Formatting/linting -> TypeScript typecheck -> Unit/Integration/Concurrency tests -> Builds -> App startup verification -> Browser E2E verification (for web UI) -> Update `docs/PROGRESS.md`.

