# Database Entity-Relationship Diagram (ERD)

PostgreSQL 16 is the authoritative relational store managed via Prisma (`packages/database`) + SQL migrations.

```mermaid
erDiagram
    User ||--o{ RefreshSession : "has"
    User ||--o| PatientProfile : "owns"
    User ||--o{ CrewAssignment : "works"
    PatientProfile ||--o{ EmergencyContact : "lists"
    User ||--o{ Emergency : "calls"
    PatientProfile ||--o{ Emergency : "for"

    Ambulance ||--o{ AmbulanceCapability : "supports"
    Ambulance ||--o{ CrewAssignment : "staffed by"
    Ambulance ||--o{ AmbulanceLocation : "samples"
    Ambulance ||--o{ AmbulanceAssignment : "receives"

    Hospital ||--o{ HospitalFacility : "provides"
    Hospital ||--o{ HospitalCapacity : "tracks"
    Hospital ||--o{ HospitalRecommendation : "ranked in"
    Hospital ||--o{ HospitalReservation : "receives"

    Emergency ||--o{ EmergencyStateHistory : "logs"
    Emergency ||--o{ AmbulanceAssignment : "allocates"
    Emergency ||--o{ PatientObservation : "records"
    Emergency ||--o{ HospitalRecommendation : "evaluates"
    Emergency ||--o{ HospitalReservation : "reserves"
    Emergency ||--o| Trip : "executes"
    Emergency ||--o{ TrackingToken : "shares"

    Trip ||--o| Handover : "closes via"
    Notification ||--o{ NotificationAttempt : "delivers via"
```

## Core Tables Coverage (28 Entities)
`User`, `RoleAssignment`, `RefreshSession`, `PatientProfile`, `EmergencyContact`, `Ambulance`, `AmbulanceCapability`, `CrewAssignment`, `AmbulanceLocation`, `Hospital`, `HospitalFacility`, `HospitalCapacity`, `Emergency`, `EmergencyStateHistory`, `AmbulanceAssignment`, `HospitalRecommendation`, `HospitalReservation`, `Trip`, `PatientObservation`, `Handover`, `Notification`, `NotificationAttempt`, `TrackingToken`, `IdempotencyRecord`, `AuditEvent`, `OutboxEvent`, `ProcessedEvent`, `OperationalConfiguration`.

All timestamps are stored in UTC (`timestamptz`). Critical tables (`Emergency`, `Ambulance`, `AmbulanceAssignment`, `HospitalCapacity`, `HospitalReservation`, `Trip`) include integer `version` columns for optimistic concurrency control.

