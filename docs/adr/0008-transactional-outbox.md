# ADR-0008: Transactional Outbox Pattern

## Status
Accepted

## Context
When an emergency is created or an ambulance is reserved, the system must enqueue dispatch/timeout jobs, broadcast Socket.IO updates, and dispatch notifications.

## Problem
Publishing directly to BullMQ or Redis Pub/Sub before DB commit risks phantom events on rollback; publishing after DB commit risks lost events if the process crashes right after commit.

## Alternatives Considered
1. **Direct Redis/BullMQ publish after commit**: Dual-write problem—crashes silently lose timeout timers or notifications.
2. **Two-Phase Commit (2PC)**: Unsupported/impractical between PostgreSQL and Redis.
3. **Transactional Outbox (`outbox_events` table)**: Write event row inside the same PostgreSQL transaction; independent worker claims and publishes with `SKIP LOCKED`.

## Selected Approach
Transactional Outbox in `packages/database` + `apps/worker` outbox publisher + `ProcessedEvent` idempotent consumers.

## Reasons
- Guarantees atomic persistence of state transition + audit + event.
- Supports at-least-once delivery and crash recovery without losing deadlines.

## Benefits & Drawbacks
- **Benefits**: Zero lost acknowledged transitions, clean decoupling of side effects.
- **Drawbacks**: Adds slight async propagation latency (mitigated by short poll/wake interval) and requires idempotent consumers.

## Consequences & Implementation References
- `apps/api/src/modules/outbox/`, `apps/worker/src/outbox-publisher/`.

## Reconsideration Conditions
Replace polling with PostgreSQL logical replication (CDC / Debezium) only if sub-10ms outbox tail latency under very high write throughput is required.

