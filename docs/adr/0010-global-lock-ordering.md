# ADR-0010: Global Lock Ordering

## Status
Accepted

## Context
Concurrent dispatch, driver acceptance, cancellation, dispatcher override, and trip handover lock multiple tables (`Emergency`, `Ambulance`, `AmbulanceAssignment`, `HospitalCapacity`, `HospitalReservation`).

## Problem
If Transaction A locks `Ambulance` then `Emergency` while Transaction B locks `Emergency` then `Ambulance`, PostgreSQL raises deadlocks (`40P01`) under load.

## Alternatives Considered
1. **Unordered locking + rely solely on deadlock retries**: Wastes DB work and spikes tail latency under contention.
2. **Strict Global Lock Acquisition Order + Bounded Deadlock Retry**: Always lock `Emergency -> Ambulance -> Assignment/Trip -> HospitalCapacity -> HospitalReservation` (ascending PK order within each table), with `lock_timeout` and full-TX retries.

## Selected Approach
Strict Global Lock Acquisition Order documented in `CONCURRENCY.md` + bounded full-transaction retry helper in `packages/database`.

## Reasons
- Eliminates circular wait conditions across known multi-entity workflows.
- Bounded retries still protect against unexpected FK/index lock edges.

## Benefits & Drawbacks
- **Benefits**: Predictable lock behavior, minimal aborts under contention.
- **Drawbacks**: Developers must follow lock hierarchy across all repositories (enforced via code review and concurrency test suite).

## Consequences & Implementation References
- `packages/database/src/transaction.ts`, `apps/api/src/modules/dispatch/`, `hospital-reservations/`.

## Reconsideration Conditions
None; global lock ordering is fundamental to multi-row ACID concurrency.

