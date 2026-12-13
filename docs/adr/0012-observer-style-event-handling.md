# ADR-0012: Observer-Style Domain Event Handling

## Status
Accepted

## Context
State changes (`EmergencyCreated`, `AmbulanceReserved`, `HospitalConfirmed`, `EmergencyCompleted`) trigger multiple downstream reactions: Socket.IO broadcasts, notifications, simulation metrics, and recovery timers.

## Problem
Coupling every side effect synchronously inside `EmergenciesService` creates fat services and tight coupling, while an in-memory `EventEmitter` alone loses events on crashes.

## Alternatives Considered
1. **In-memory `EventEmitter2` only**: Lost on process crash, invisible across replicas.
2. **Direct synchronous calls**: Violates SRP and blocks HTTP response on slow notifications.
3. **Transactional Outbox + Distributed Observer/PubSub**: Persist domain event in PostgreSQL -> worker publishes to BullMQ queues & Redis Pub/Sub -> idempotent subscribers react.

## Selected Approach
Transactional Outbox backed by BullMQ and Redis Pub/Sub for distributed observer semantics.

## Reasons
- Preserves durability (Outbox), horizontal broadcast (Redis Pub/Sub), and decoupling (independent subscribers).

## Benefits & Drawbacks
- **Benefits**: Crash-safe, multi-replica compatible, clean module decoupling.
- **Drawbacks**: Subscribers must be idempotent due to at-least-once delivery.

## Consequences & Implementation References
- `apps/api/src/modules/outbox/`, `apps/worker/src/subscribers/`, `apps/api/src/modules/tracking/tracking.gateway.ts`.

## Reconsideration Conditions
Only if moving to an external event bus (ADR-0005).

