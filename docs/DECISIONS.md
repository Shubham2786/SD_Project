# Architectural & Engineering Decisions Log

Quick index of key decisions recorded alongside formal ADRs in `docs/adr/`.

| ID | Decision | Status | Summary |
| --- | --- | --- | --- |
| DEC-001 | Specification Baseline | Accepted | Reference PDFs absent from workspace; Master Project Initiation Prompt + Additional Requirements serve as authoritative spec. |
| DEC-002 | Modular Monolith (`apps/api` + `apps/worker`) | Accepted | Single NestJS API codebase with strict domain module boundaries + separate BullMQ/Outbox worker process for horizontal scalability without premature microservices complexity. |
| DEC-003 | PostgreSQL Authoritative Truth + Redis Hints | Accepted | All state transitions, locks, capacity accounting, and idempotency records live in PostgreSQL; Redis handles GEO candidate hints, Pub/Sub, cache-aside, and BullMQ queues. |
| DEC-004 | Strict Global Lock Ordering | Accepted | `Emergency -> Ambulance -> AmbulanceAssignment/Trip -> HospitalCapacity -> HospitalReservation` (ascending PK order within type) to eliminate cross-transaction deadlocks. |
| DEC-005 | Transactional Outbox + Idempotent Consumers | Accepted | Every critical transition writes `AuditEvent` and `OutboxEvent` in the same DB transaction; workers use `ProcessedEvent` + guarded state transitions for at-least-once safety. |
| DEC-006 | Centralized State Machine Tables | Accepted | Typed transition maps in `packages/domain` enforce valid source states, actors, preconditions, versions, and audit metadata on every mutation. |
| DEC-007 | Mock External Integrations by Default | Accepted | OSRM, Twilio SMS, Expo Push, and phone fallback run via adapter interfaces with safe deterministic mocks enabled by default. |

