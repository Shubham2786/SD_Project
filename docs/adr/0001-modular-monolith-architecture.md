# ADR-0001: Modular Monolith Architecture

## Status
Accepted

## Context
We are building an academic System Design platform coordinating SOS intake, dispatch, live tracking, hospital capacity reservations, and handover across multiple user roles, while demonstrating horizontal scalability and clean boundaries.

## Problem
How should we structure the backend so it enforces strict domain boundaries, supports atomic multi-entity transactions (e.g., emergency + ambulance + assignment + audit + outbox), and scales horizontally without the operational overhead of distributed microservices?

## Alternatives Considered
1. **Microservices from Day 1**: Independent services per domain with distributed Sagas and Kafka.
2. **Unstructured Monolith**: Single NestJS module with shared services accessing any table directly.
3. **Modular Monolith (`apps/api` + `apps/worker`)**: Independently organized NestJS domain modules sharing one PostgreSQL database, paired with a separate BullMQ worker process.

## Selected Approach
Modular Monolith (`apps/api` for synchronous HTTP/WS + `apps/worker` for background jobs and outbox publishing).

## Reasons
- Multi-entity invariants (preventing ambulance double-booking and hospital overbooking) require ACID transactions across `Emergency`, `Ambulance`, `Assignment`, `HospitalCapacity`, `AuditEvent`, and `OutboxEvent`.
- A modular monolith preserves strict module boundaries (`Emergencies`, `Dispatch`, `Hospitals`, etc.) so modules can later be extracted into services if throughput demands it.

## Benefits & Drawbacks
- **Benefits**: Single-transaction ACID guarantees, simpler local debugging/testing, zero distributed transaction overhead, fast iteration.
- **Drawbacks**: Shared database schema and single deployable API artifact require discipline to avoid circular imports.

## Consequences & Implementation References
- Pure domain rules live in `packages/domain`; NestJS modules reside in `apps/api/src/modules/*`.
- Controllers never mutate unrelated tables directly.

## Reconsideration Conditions
Reconsider extracting high-throughput services (e.g., `Tracking` GPS ingestion) if CPU/memory profiling or team scaling demonstrates clear contention that cannot be solved via horizontal API/worker replicas and read replicas.

