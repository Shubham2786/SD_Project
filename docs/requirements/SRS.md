# Software Requirements Specification (SRS)

**Project**: Smart Ambulance & Emergency Response System  
**Version**: 1.0 (Phase 0 Baseline)  
**Source Precedence**: Master Project Initiation Prompt (reference PDFs not present in workspace)

## 1. Purpose & Scope

This academic System Design simulation coordinates patients/bystanders, ambulance crews (drivers/paramedics), dispatchers, hospital staff, system administrators, and authorized family members across the end-to-end emergency workflow:

`Manual SOS -> Emergency Registration -> Ambulance Allocation -> Driver Acceptance -> Live Tracking -> Patient Pickup -> Hospital Recommendation -> Hospital Reservation & Acknowledgment -> Transport -> Handover -> Trip Closure`

**Explicit Exclusions**:
- Not a certified medical device or real emergency service; uses synthetic data and mocked external notifications by default.
- No wearable monitoring, IoT vitals ingestion, anomaly detection, or AI/automated clinical diagnosis.
- No Kafka, Kubernetes, MongoDB, Firebase, or microservices in the initial release.

## 2. User Roles & Capabilities

| Role | Code | Core Responsibilities |
| --- | --- | --- |
| Patient / Bystander | `PATIENT` | Register/login, submit idempotent SOS (auto/manual location), track ambulance, request cancellation, share expiring family link, view own history. |
| Driver / Paramedic | `CREW` | Crew login, manage availability (when no active assignment), accept/reject 30s offers, mark pickup arrival/pickup, record basic observations & facility needs, select hospital, mark hospital arrival/handover, report breakdown. |
| Dispatcher | `DISPATCHER` | Monitor active/waiting/escalated emergencies, view ambulance freshness, create phone-call emergencies, manually allocate/override with reason, resolve duplicates & cancellation requests, handle hospital/breakdown escalations, inspect audit logs. |
| Hospital Staff | `HOSPITAL_STAFF` | View incoming cases for own hospital, update capacity buckets, accept/reject reservations, view authorized handoff info & ETA, acknowledge handover. |
| System Admin | `ADMIN` | Manage users/roles, ambulances, hospitals, facilities, operational config, and system health/audit metadata (without unrestricted clinical payload access). |
| Family Member | `FAMILY` (Token) | Read-only access to expiring opaque tracking URL showing limited trip progress and ambulance location. |

## 3. Functional Requirements (FR)

- **FR-01 Durable & Idempotent SOS**: Persist emergency with `(callerId, operation, idempotencyKey)` + payload hash. Duplicate payload returns original emergency; differing payload returns `409 Conflict`. Proximity-similar bystander reports are flagged, never silently dropped.
- **FR-02 Emergency Queuing & Priority Aging**: Persist emergencies in PostgreSQL with configurable category priority + deterministic aging to prevent starvation.
- **FR-03 Two-Stage Ambulance Allocation**: Stage 1 candidate discovery (Redis GEO or Postgres fallback + eligibility filters); Stage 2 Strategy-based ETA/distance ranking + atomic PostgreSQL reservation.
- **FR-04 Guarded Driver Acceptance & Expiry**: 30s configurable window persisted in PostgreSQL (`expiresAt`) with `generation` counter; acceptance and BullMQ timeout expiry are mutually exclusive; recovery scanner catches missed jobs.
- **FR-05 State-Dependent Cancellation & Override**: Pre-acceptance auto-cancels & releases reservation; pre-pickup creates cancellation request for human resolution; post-pickup disallows patient cancel and escalates. Dispatcher override requires explicit reason, version check, and immutable audit.
- **FR-06 GPS Tracking & Freshness**: Accept updates with `trackingSessionId` + monotonic `sequenceNumber` (5s nominal interval, 15s stale threshold). Latest state in Redis; sampled history in Postgres.
- **FR-07 Authenticated Real-Time Socket.IO**: Server-authorized scoped rooms (`emergency:{id}`, `ambulance:{id}`, `hospital:{id}`, `dispatcher:{scope}`), snapshot reconciliation on reconnect, Redis adapter for horizontal scaling.
- **FR-08 Hospital Matching & Capacity Reservation**: Structured facility filtering + Strategy ranking with partner-reported disclaimer. Separate `HospitalCapacity` (`total`, `occupied`, `reserved`, `unavailable`) and `HospitalReservation` (`PENDING_ACKNOWLEDGMENT`, `CONFIRMED`, etc.). No negative or over-committed capacity.
- **FR-09 Explicit Arrival, Handover & Trip Closure**: Explicit crew/hospital transitions; atomic idempotent completion updates Trip, Emergency, Assignment, Reservation, Ambulance, TrackingTokens, Audit, and Outbox.
- **FR-10 Notifications & Outbox**: Transactional outbox + BullMQ isolated queues + idempotent consumers + mocked Twilio/Expo/InApp/Phone adapters without sensitive patient details in previews.
- **FR-11 Dev Simulation Playground**: Configurable scenario runner for concurrency, outage, and race-condition experiments with live invariant verification (disabled in non-dev environments).

## 4. Non-Functional Requirements (NFR)

- **NFR-01 Concurrency Safety**: Zero double ambulance allocations, zero negative/overbooked hospital beds, strict global lock ordering, bounded deadlock retries.
- **NFR-02 Performance Targets (Prototype Acceptance)**: 1,000 concurrent WS clients, 500 ambulances (~100 GPS/sec), SOS p95 < 500ms, allocation p95 < 3s, GPS delivery p95 < 1s, hospital recommendation p95 < 3s.
- **NFR-03 Security & Privacy**: Argon2id hashing, short-lived JWT, rotating refresh tokens with reuse detection, RBAC + resource ownership guards, HttpOnly cookies + CSRF (web), SecureStore (mobile), SHA-256 hashed opaque tracking tokens, redacted logs.
- **NFR-04 Reliability & Fault Tolerance**: Degraded mode on Redis/OSRM/Notification outage while preserving PostgreSQL correctness.
- **NFR-05 Observability**: Pino JSON logs with correlation IDs, `/health/live`, `/health/ready`, Prometheus `/metrics`, Grafana dashboards, OpenTelemetry spans.

