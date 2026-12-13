# ADR-0003: PostgreSQL as Authoritative Source of Truth

## Status
Accepted

## Context
Emergency dispatch and hospital bed reservation require strict relational invariants (no double-booked ambulances, no negative capacity, immutable audit logs, idempotency records).

## Problem
Which primary database engine can enforce strong consistency, row-level locking, partial unique indexes, and complex multi-entity atomic updates?

## Alternatives Considered
1. **MongoDB**: Document store without cross-collection relational partial unique indexes of PostgreSQL's expressiveness.
2. **MySQL**: Relational, but lacks partial unique indexes (`CREATE UNIQUE INDEX ... WHERE ...`).
3. **PostgreSQL 16**: ACID relational database with `SELECT ... FOR UPDATE`, partial unique indexes, `CHECK` constraints, `SKIP LOCKED`, and rich SQL migrations.

## Selected Approach
PostgreSQL 16 managed through Prisma ORM + custom SQL migrations (`packages/database`).

## Reasons
- Partial unique indexes enforce "at most one active assignment per ambulance/emergency" and "at most one active hospital reservation per emergency" at the storage engine level.
- `CHECK` constraints guarantee non-negative and bounded hospital capacities regardless of application bugs.
- `FOR UPDATE SKIP LOCKED` enables safe multi-worker outbox claiming.

## Benefits & Drawbacks
- **Benefits**: Bulletproof concurrency invariants, rich `EXPLAIN ANALYZE` observability, atomic outbox writes.
- **Drawbacks**: Vertical scaling ceiling on a single primary writer (mitigated by keeping high-frequency GPS hot state in Redis and batching history writes).

## Consequences & Implementation References
- Prisma schema in `packages/database/prisma/schema.prisma` + SQL constraints in `packages/database/prisma/migrations/`.

## Reconsideration Conditions
Reconsider sharding or read replicas if write IOPS from telemetry/audit saturates a vertically scaled PostgreSQL primary despite Redis offloading.

