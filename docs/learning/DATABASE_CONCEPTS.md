# Database Concepts (PostgreSQL + Prisma)

- **Authoritative Source of Truth**: PostgreSQL enforces structural invariants at the storage engine level via [constraints.sql](../../packages/database/prisma/constraints.sql):
  - Partial unique indexes (`WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE')`) allow historical `COMPLETED`/`EXPIRED` rows while guaranteeing at most 1 active assignment per ambulance or emergency.
  - `CHECK (occupied + reserved + unavailable <= total)` prevents negative or over-committed hospital beds even under bugs.
- **Optimistic vs Pessimistic Concurrency**:
  - **Optimistic (`version`)**: Every client mutation sends `expectedVersion`; mismatched versions fail fast with `409 VERSION_CONFLICT`.
  - **Pessimistic (`FOR UPDATE`)**: Multi-row transactions use `lockRowsInOrder()` in strict global hierarchy (`Emergency -> Ambulance -> Assignment/Trip -> HospitalCapacity -> HospitalReservation`) to serialize writers and prevent deadlocks.
- **SKIP LOCKED**: `OutboxPublisher` uses `FOR UPDATE SKIP LOCKED` so multiple worker containers claim disjoint event batches without blocking each other.

