# End-to-End Code Walkthroughs

## 1. Idempotent SOS -> Allocation -> Acceptance
1. **Frontend**: [apps/web/src/app/sos/page.tsx](../../apps/web/src/app/sos/page.tsx) generates a client `idempotencyKey` and sends `POST /api/v1/emergencies`.
2. **Controller**: [emergencies.controller.ts](../../apps/api/src/modules/emergencies/emergencies.controller.ts) validates payload via `createSosSchema`.
3. **Service**: `EmergenciesService.createSos` hashes canonical fields, checks `IdempotencyRecord`, opens `executeInTransaction`, flags nearby bystander duplicates, creates `Emergency` (`RECEIVED -> QUEUED`), `EmergencyStateHistory`, `AuditEvent`, and `OutboxEvent('EmergencyCreated')`.
4. **Worker**: [outbox-publisher.ts](../../apps/worker/src/outbox-publisher.ts) claims `EmergencyCreated` via `SKIP LOCKED` and pushes `allocate-emergency` to BullMQ `dispatch-critical`.
5. **Allocation**: `WorkerDomainProcessor.allocateQueuedEmergency` (or `DispatchService.allocateEmergency`) discovers & ranks candidates, atomically updates `ambulances SET status='RESERVED' WHERE status='AVAILABLE'`, writes `AmbulanceAssignment` (`expiresAt = NOW() + 30s`), and emits `AmbulanceReserved`.
6. **Crew Acceptance**: Crew invokes `POST /assignments/:id/accept` with `expectedVersion`. `DispatchService.acceptAssignment` locks `Emergency -> Ambulance -> AmbulanceAssignment`, verifies `expiresAt > NOW()`, creates `Trip`, and emits `AssignmentAccepted`.

## 2. Hospital Matching -> Capacity Reservation -> Handover Closure
1. Crew records symptoms/facilities (`POST /emergencies/:id/observations`) and requests `GET /emergencies/:id/hospital-recommendations`.
2. `HospitalReservationsService.recommendHospitals` filters via `evaluateHospitalEligibility` and ranks via `CapacityAwareHospitalStrategy`.
3. `POST /emergencies/:id/hospital-reservations` locks `Emergency -> HospitalCapacity -> HospitalReservation`, increments `reservedCapacity` (guarded by PostgreSQL `CHECK`), and creates `PENDING_ACKNOWLEDGMENT` reservation.
4. Hospital staff accepts (`POST /hospital-reservations/:id/accept`), crew arrives and acknowledges handover (`POST /trips/:id/handover`), and crew completes trip (`POST /trips/:id/complete`) which atomically converts `reservedCapacity -> occupiedCapacity`, marks `Trip` & `Emergency` `COMPLETED`, releases ambulance if ready, and revokes tracking tokens.

