# Architecture & UML Alignment Specification

**Last Updated**: 2026-12-13  
**Reference Diagrams**: `Smart_Ambulance_UML_Diagrams.pdf` (Pages 1–17)

---

## 1. Intentional Deviations & Precedence Resolutions

| Area | Conceptual UML Diagram (`Smart_Ambulance_UML_Diagrams.pdf`) | Implemented Production Architecture | Rationale / Precedence |
| --- | --- | --- | --- |
| **Web & Mobile Frameworks** | Flutter mobile + standalone React SPA (P12, P13, P17) | Next.js 15 App Router (`apps/web`) + React Native / Expo (`apps/mobile`) | Master Prompt §4 finalized stack |
| **Maps & Routing** | Google Maps API (P13, P17) | Leaflet + OpenStreetMap + `ResilientRoutingProxy` (`OSRM` / `Mock`) | Open-source zero-billing routing with circuit breaker |
| **GPS Stale Threshold** | `staleAfter: 30 s` (P2) | `GPS_STALE_THRESHOLD_SECONDS = 15` (`packages/config`) | Master Prompt §16 stricter freshness threshold (`5s` interval / `15s` stale) |
| **Emergency State Granularity** | 12 states including `PATIENT_NOT_FOUND` & `UNFULFILLED` (P3, P9) | 15 canonical `EmergencyStatus` values + audited flags `patientNotFoundReported` & dispatcher `CLOSE_PATIENT_NOT_FOUND` / `CLOSE_UNFULFILLED` transitions to `CANCELLED` | Preserves backward compatibility with existing Prisma schema, partial indexes, and API contracts while fulfilling complete SRS/UML flows |
| **Durable Reliability** | Implicit event calls | Transactional `OutboxEvent` + BullMQ isolated queues + `ProcessedEvent` idempotency + PostgreSQL partial unique indexes & global lock order | Prevents double booking and lost events under concurrent load or worker/API crashes |

---

## 2. Implementation-Aligned State Machine (UML P9)

```mermaid
stateDiagram-v2
    [*] --> RECEIVED: Manual SOS / Dispatcher Call SOS
    RECEIVED --> QUEUED: Validated + Flagged Duplicate
    QUEUED --> AMBULANCE_RESERVED: Two-Stage Atomic Reservation (30s Window)
    AMBULANCE_RESERVED --> DRIVER_ACCEPTED: Crew Accepts within 30s
    AMBULANCE_RESERVED --> QUEUED: Rejected / Timeout / Override
    DRIVER_ACCEPTED --> EN_ROUTE_TO_PATIENT
    DRIVER_ACCEPTED --> QUEUED: Breakdown / Dispatcher Reassign
    EN_ROUTE_TO_PATIENT --> ARRIVED_AT_PICKUP
    ARRIVED_AT_PICKUP --> PATIENT_PICKED_UP
    ARRIVED_AT_PICKUP --> QUEUED: Breakdown Recovery (Dispatcher/System)
    ARRIVED_AT_PICKUP --> CANCELLED: Dispatcher Close (Patient Not Found / Override)
    PATIENT_PICKED_UP --> HOSPITAL_SELECTION_PENDING: Observations Recorded
    HOSPITAL_SELECTION_PENDING --> HOSPITAL_RESERVED: Atomic Bed Hold (60s Ack Window)
    HOSPITAL_RESERVED --> HOSPITAL_CONFIRMED: Hospital Staff Accept
    HOSPITAL_RESERVED --> HOSPITAL_SELECTION_PENDING: Reject / Timeout (Escalated) / Reroute
    HOSPITAL_CONFIRMED --> EN_ROUTE_TO_HOSPITAL
    HOSPITAL_CONFIRMED --> HOSPITAL_SELECTION_PENDING: Reroute Change Hospital
    EN_ROUTE_TO_HOSPITAL --> ARRIVED_AT_HOSPITAL
    ARRIVED_AT_HOSPITAL --> HANDOVER_PENDING
    HANDOVER_PENDING --> COMPLETED: Atomic Closure + Bed Consumed + Tokens Revoked
    RECEIVED --> CANCELLED: Patient / Dispatcher Cancel (Revokes Tokens)
    QUEUED --> CANCELLED: Patient / Dispatcher / Unfulfilled Close
    AMBULANCE_RESERVED --> CANCELLED: Patient / Dispatcher Cancel
    DRIVER_ACCEPTED --> CANCELLED: Dispatcher Approved Cancel
    EN_ROUTE_TO_PATIENT --> CANCELLED: Dispatcher Approved Cancel
```

---

## 3. End-to-End Sequence Alignment (UML P6–P7 + Outbox)

```mermaid
sequenceDiagram
    autonumber
    participant C as Caller (Web/Mobile)
    participant API as NestJS API
    participant PG as PostgreSQL (Source of Truth)
    participant W as BullMQ Worker + OutboxPublisher
    participant D as Crew Console
    participant H as Hospital Portal
    participant F as Family Link (/track/:token)

    C->>C: 5s Accidental-Press Countdown (Cancelable)
    C->>API: POST /api/v1/emergencies (Idempotency-Key)
    API->>PG: TX: Idempotency + Duplicate Flag + Emergency + Audit + Outbox(EmergencyCreated)
    PG-->>API: Commit (201)
    W->>PG: FOR UPDATE SKIP LOCKED Outbox Poll
    W->>PG: Conditional UPDATE ambulance WHERE status='AVAILABLE' + ExpiresAt (+30s)
    D->>API: POST /assignments/:id/accept (version check)
    API->>PG: TX: Emergency=DRIVER_ACCEPTED + Create/Rebind Trip + Audit + Outbox
    loop Every 5s
        D->>API: POST /ambulances/:id/location (Monotonic seq, Offline Buffer Flush)
        API-->>C: Socket.IO emergency:{id} snapshot/update
        F->>API: GET /public/tracking/:token (Minimal PII-free view)
    end
    D->>API: arrive-pickup -> pickup -> observations -> reserve hospital (+60s)
    H->>API: POST /hospital-reservations/:id/accept -> HOSPITAL_CONFIRMED
    D->>API: arrive-hospital -> handover -> complete
    API->>PG: TX: Trip=COMPLETED + Occupied++ Reserved-- + Revoke All TrackingTokens
```

---

## 4. Container & Deployment View (UML P11–P13, P17)

```mermaid
flowchart LR
    Web["Next.js Web App (:3000)\nCaller / Crew / Dispatcher / Hospital / Admin / Family"]
    Mobile["Expo React Native App\nPatient & Crew Roles + Offline GPS Queue"]
    Nginx["Nginx Reverse Proxy\nREST + WebSocket Sticky/Adapter"]
    API["NestJS Modular Monolith API (:4000)\n18 Domain Modules + Swagger"]
    Worker["BullMQ Worker\nOutbox Poller + Recovery Scanner"]
    PG[("PostgreSQL 16\nPartial Unique Indexes + Global Lock Order")]
    RC[("Redis Cache\nGEO + Pub/Sub + Auth Cache")]
    RQ[("Redis Queue\nnoeviction BullMQ Queues")]

    Web --> Nginx
    Mobile --> Nginx
    Nginx --> API
    API --> PG
    API --> RC
    API --> Worker
    Worker --> PG
    Worker --> RC
    Worker --> RQ
```
