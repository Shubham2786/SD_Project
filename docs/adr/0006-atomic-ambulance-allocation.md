# ADR-0006: Atomic Ambulance Allocation

## Status
Accepted

## Context
100 concurrent SOS requests may compete for the last available ambulance across multiple API and worker replicas.

## Problem
A naive `SELECT ... WHERE status = 'AVAILABLE'` followed by a separate `UPDATE` or a Redis-only lock permits race conditions (double booking) or split-brain failures.

## Alternatives Considered
1. **Redis Distributed Lock (Redlock) alone**: Susceptible to clock drift, GC pauses, and Redis restart state divergence from PostgreSQL.
2. **Optimistic Check Only**: Higher conflict retry rate without atomic row reservation.
3. **Two-Stage Discovery + Atomic PostgreSQL Conditional Update + Partial Unique Index**: Stage 1 ranks eligible candidates outside transactions; Stage 2 atomically reserves in PostgreSQL.

## Selected Approach
Two-stage matching with atomic PostgreSQL conditional `UPDATE ... WHERE status = 'AVAILABLE'` inside a transaction protected by partial unique indexes.

## Reasons
- PostgreSQL serializes concurrent writers on the exact ambulance row.
- Partial unique index `uq_active_assignment_per_ambulance` makes double booking structurally impossible at the database level.
- External OSRM ETA calls happen in Stage 1 before opening the transaction.

## Benefits & Drawbacks
- **Benefits**: Zero double allocations, fast short transactions, graceful candidate fallback on conflict.
- **Drawbacks**: Under extreme contention on 1 ambulance, losing transactions roll back and try the next candidate or queue cleanly.

## Consequences & Implementation References
- `apps/api/src/modules/dispatch/dispatch.service.ts` and `packages/database/prisma/migrations/`.

## Reconsideration Conditions
Reconsider partitioned dispatch queues per geographic zone if single-region allocation throughput becomes a bottleneck.

