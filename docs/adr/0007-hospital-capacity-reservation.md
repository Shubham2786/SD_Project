# ADR-0007: Hospital Capacity Reservation & Accounting

## Status
Accepted

## Context
Multiple ambulances may simultaneously recommend and attempt to reserve the last ICU/trauma bed at a partner hospital, while hospital staff concurrently update capacity counts.

## Problem
Treating a hospital recommendation as a confirmed reservation or overwriting capacity counts without accounting for `reserved` and `occupied` beds causes overbooking or negative capacity.

## Alternatives Considered
1. **Simple integer `available_beds` decrement**: Loses distinction between occupied, reserved, and unavailable beds; staff updates can erase reservations.
2. **Explicit Bucket Accounting + Separate Reservation State Machine**: `HospitalCapacity` tracks `total`, `occupied`, `reserved`, `unavailable`; `HospitalReservation` tracks `PENDING_ACKNOWLEDGMENT -> CONFIRMED -> CONSUMED | RELEASED | EXPIRED | REJECTED`.

## Selected Approach
Separate `HospitalCapacity` bucket model with PostgreSQL `CHECK` constraints + `HospitalReservation` lifecycle.

## Reasons
- Prevents staff capacity updates from clobbering active ambulance reservations; flags reconciliation conflicts when reported total drops below committed beds.
- Guarantees capacity cannot go negative and is released exactly once on rejection/expiry or converted to `occupied` exactly once on handover.

## Benefits & Drawbacks
- **Benefits**: Zero overbooking, clear audit trail, safe hospital rerouting.
- **Drawbacks**: Requires careful transaction ordering (`Emergency` -> `HospitalCapacity` -> `HospitalReservation`).

## Consequences & Implementation References
- `apps/api/src/modules/hospital-capacity/` and `hospital-reservations/`.

## Reconsideration Conditions
Integrate live HL7/FHIR hospital bed feeds via an Adapter if real partner hospitals are onboarded in future work.

