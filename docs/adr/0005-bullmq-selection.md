# ADR-0005: BullMQ Selection for Background Jobs

## Status
Accepted

## Context
We need delayed jobs (30s driver acceptance timeout, hospital acknowledgment deadlines), notification retries with exponential backoff, and periodic recovery scans across worker replicas.

## Problem
How should we schedule and execute asynchronous jobs reliably without introducing heavy distributed broker infrastructure?

## Alternatives Considered
1. **Apache Kafka**: High operational complexity, lacks native per-message arbitrary delay queues (30s expiry timers) without custom timing topics.
2. **PostgreSQL-only polling**: Works for low volume, lacks built-in delayed job scheduling, concurrency limits, and worker heartbeats.
3. **BullMQ (backed by `redis-queue`)**: Mature Node.js/TypeScript job queue with delayed jobs, backoff retries, job deduplication IDs, and separate queue isolation.

## Selected Approach
BullMQ consumed by independent `apps/worker` processes, fed by our PostgreSQL Transactional Outbox.

## Reasons
- Native delayed jobs match 30s driver reservation and hospital deadline timers.
- Separate queues (`dispatch-critical`, `hospital-deadlines`, `notifications`, `maintenance`) provide bulkhead isolation.
- PostgreSQL retains authoritative expiration timestamps and `OutboxEvent` records so Redis job loss is recoverable.

## Benefits & Drawbacks
- **Benefits**: Simple TypeScript integration, observability, retries with backoff, bulkhead queues.
- **Drawbacks**: Relies on Redis availability; hence paired with PostgreSQL Transactional Outbox + periodic recovery scanner.

## Consequences & Implementation References
- `apps/worker/src/queues/*` and `apps/api/src/modules/outbox/`.

## Reconsideration Conditions
Migrate to Kafka or Temporal if event streaming volume exceeds Redis memory bounds or multi-service replay logs across dozens of microservices are needed.

