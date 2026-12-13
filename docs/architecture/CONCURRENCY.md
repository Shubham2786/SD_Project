# Concurrency Control & Deadlock Prevention Specification

## 1. Mandatory PostgreSQL Constraints & Partial Unique Indexes

1. **One active assignment per ambulance**:
   `CREATE UNIQUE INDEX uq_active_assignment_per_ambulance ON ambulance_assignments (ambulance_id) WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE');`
2. **One active assignment per emergency**:
   `CREATE UNIQUE INDEX uq_active_assignment_per_emergency ON ambulance_assignments (emergency_id) WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE');`
3. **One active crew assignment per crew member**:
   `CREATE UNIQUE INDEX uq_active_crew_per_user ON crew_assignments (user_id) WHERE ended_at IS NULL;`
4. **One active hospital reservation per emergency** (outside controlled replacement):
   `CREATE UNIQUE INDEX uq_active_hospital_res_per_emergency ON hospital_reservations (emergency_id) WHERE status IN ('PENDING_ACKNOWLEDGMENT', 'CONFIRMED');`
5. **Idempotency key uniqueness**:
   `UNIQUE (actor_id, operation, idempotency_key)` on `idempotency_records`.
6. **Nonnegative & bounded hospital capacity**:
   `CHECK (total_capacity >= 0 AND occupied_capacity >= 0 AND reserved_capacity >= 0 AND unavailable_capacity >= 0 AND occupied_capacity + reserved_capacity + unavailable_capacity <= total_capacity)`.

## 2. Strict Global Lock Acquisition Order

All multi-row/multi-table locking transactions acquire `FOR UPDATE` row locks in this strict order, and sort multiple IDs ascending within each table:

1. `emergencies` (`ORDER BY id ASC`)
2. `ambulances` (`ORDER BY id ASC`)
3. `ambulance_assignments` / `trips` (`ORDER BY id ASC`)
4. `hospital_capacities` (`ORDER BY id ASC`)
5. `hospital_reservations` (`ORDER BY id ASC`)
6. Append-only inserts: `emergency_state_history`, `handovers`, `audit_events`, `outbox_events`

## 3. Atomic Conditional Update Pattern

Candidate allocation never relies on a prior `SELECT` or Redis lock:
```sql
UPDATE ambulances
SET status = 'RESERVED', version = version + 1, updated_at = NOW()
WHERE id = $1
  AND status = 'AVAILABLE'
RETURNING id, version;
```
Combined inside a single transaction that first locks the `Emergency`, verifies state (`QUEUED` and not cancelled), executes the conditional ambulance update, inserts `AmbulanceAssignment`, updates `Emergency` to `AMBULANCE_RESERVED`, writes `AuditEvent`, and inserts `OutboxEvent`.

## 4. Transaction Timeouts & Retry Policy

- Session timeouts inside critical transactions: `SET LOCAL lock_timeout = '3000ms'`, `SET LOCAL statement_timeout = '5000ms'`.
- On PostgreSQL SQLSTATE `40P01` (deadlock detected) or `40001` (serialization failure): retry the **entire** transaction up to 4 attempts using exponential backoff (`25ms * 2^attempt`) + random jitter (`0..25ms`).
- Zero external HTTP calls (OSRM, Twilio, Expo) or BullMQ waits inside transactions.

