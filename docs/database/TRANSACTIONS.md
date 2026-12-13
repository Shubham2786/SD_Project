# Database Transaction Boundaries & Critical Queries

## 1. Transaction Boundaries

| Use Case | Entities Mutated (In Lock Order) | Lock Strategy | External I/O Inside TX? |
| --- | --- | --- | --- |
| **Create SOS** | `IdempotencyRecord` -> `Emergency` -> `EmergencyStateHistory` -> `AuditEvent` -> `OutboxEvent` | Unique constraint `(actorId, operation, idempotencyKey)` | No |
| **Allocate Ambulance** | `Emergency` (FOR UPDATE) -> `Ambulance` (conditional `UPDATE ... WHERE status='AVAILABLE'`) -> `AmbulanceAssignment` -> `EmergencyStateHistory` -> `AuditEvent` -> `OutboxEvent` | Global lock order + atomic conditional update | No (OSRM ETA computed **before** TX) |
| **Driver Accept** | `Emergency` -> `Ambulance` -> `AmbulanceAssignment` -> `Trip` -> `EmergencyStateHistory` -> `AuditEvent` -> `OutboxEvent` | `FOR UPDATE` verifying `expiresAt > NOW()` & `status = 'RESERVED'` | No |
| **Reservation Expiry / Reject** | `Emergency` -> `Ambulance` -> `AmbulanceAssignment` -> `EmergencyStateHistory` -> `AuditEvent` -> `OutboxEvent` | `FOR UPDATE` verifying `id`, `generation`, `status = 'RESERVED'` | No |
| **Reserve Hospital Capacity** | `Emergency` -> `HospitalCapacity` (FOR UPDATE + `CHECK` constraint) -> `HospitalReservation` -> `EmergencyStateHistory` -> `AuditEvent` -> `OutboxEvent` | Lock `Emergency` then `HospitalCapacity` (`available >= 1`) | No (Hospital ranking runs **before** TX) |
| **Complete Trip & Handover** | `Emergency` -> `Ambulance` -> `AmbulanceAssignment`/`Trip` -> `HospitalCapacity` -> `HospitalReservation` -> `Handover` -> `TrackingToken` (revoke) -> `AuditEvent` -> `OutboxEvent` | Idempotent check (`trip.status === 'COMPLETED'` returns existing) | No |

## 2. Outbox Claim Query Pattern
Workers claim pending outbox rows safely across multiple worker replicas:
```sql
UPDATE outbox_events
SET status = 'CLAIMED',
    claimed_by = $1,
    claim_expires_at = NOW() + INTERVAL '30 seconds',
    attempts = attempts + 1
WHERE id IN (
  SELECT id FROM outbox_events
  WHERE (status = 'PENDING' OR (status = 'CLAIMED' AND claim_expires_at < NOW()))
    AND available_at <= NOW()
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 50
)
RETURNING *;
```

