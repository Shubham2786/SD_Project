# State Machines Specification

All state transitions are server-enforced, version-checked (`expectedVersion`), actor-authorized, audited, and emitted via the transactional outbox.

## 1. Emergency Lifecycle

```mermaid
stateDiagram-v2
    [*] --> RECEIVED: SOS Created
    RECEIVED --> QUEUED: Validated & Queued
    QUEUED --> AMBULANCE_RESERVED: Atomic Allocation
    AMBULANCE_RESERVED --> DRIVER_ACCEPTED: Crew Accepts (within window)
    AMBULANCE_RESERVED --> QUEUED: Driver Rejects / Reservation Expires
    DRIVER_ACCEPTED --> EN_ROUTE_TO_PATIENT: Crew Departs
    EN_ROUTE_TO_PATIENT --> ARRIVED_AT_PICKUP: Crew Marks Arrival
    ARRIVED_AT_PICKUP --> PATIENT_PICKED_UP: Crew Confirms Pickup
    PATIENT_PICKED_UP --> HOSPITAL_SELECTION_PENDING: Observations Recorded
    HOSPITAL_SELECTION_PENDING --> HOSPITAL_RESERVED: Atomic Hospital Reservation
    HOSPITAL_RESERVED --> HOSPITAL_CONFIRMED: Hospital Accepts
    HOSPITAL_RESERVED --> HOSPITAL_SELECTION_PENDING: Hospital Rejects / Expires
    HOSPITAL_CONFIRMED --> EN_ROUTE_TO_HOSPITAL: Transport Begins
    EN_ROUTE_TO_HOSPITAL --> ARRIVED_AT_HOSPITAL: Crew Marks Arrival
    ARRIVED_AT_HOSPITAL --> HANDOVER_PENDING: Handover Initiated
    HANDOVER_PENDING --> COMPLETED: Handover & Trip Closure
    RECEIVED --> CANCELLED: Authorized Cancel
    QUEUED --> CANCELLED: Authorized Cancel
    AMBULANCE_RESERVED --> CANCELLED: Authorized Cancel (Releases Reservation)
    DRIVER_ACCEPTED --> CANCELLED: Dispatcher Resolves Cancel Request
    EN_ROUTE_TO_PATIENT --> CANCELLED: Dispatcher Resolves Cancel Request
```

### Operational Exception Flags (Preserved Alongside Phase)
Rather than destroying the active phase, `Emergency` carries explicit operational flags:
- `escalationRequired: boolean` (`escalationReason`, `escalatedAt`)
- `cancellationRequested: boolean` (`cancellationRequestedAt`, `cancellationReason`)
- `noAmbulanceAvailable: boolean`
- `hospitalAckOverdue: boolean`
- `connectivityLost: boolean`
- `manualCoordinationRequired: boolean`

## 2. Ambulance Operational Lifecycle

```mermaid
stateDiagram-v2
    [*] --> OFFLINE
    OFFLINE --> AVAILABLE: Crew Ready + Fresh GPS + No Active Assignment
    AVAILABLE --> RESERVED: Atomic Allocation
    RESERVED --> ASSIGNED: Driver Accepts
    RESERVED --> AVAILABLE: Rejected / Expired (if crew ready & GPS fresh)
    ASSIGNED --> EN_ROUTE_TO_PATIENT: Crew Departs
    EN_ROUTE_TO_PATIENT --> AT_PICKUP: Arrived at Pickup
    AT_PICKUP --> TRANSPORTING: Patient Picked Up
    TRANSPORTING --> AT_HOSPITAL: Arrived at Hospital
    AT_HOSPITAL --> HANDOVER_PENDING: Handover Initiated
    HANDOVER_PENDING --> AVAILABLE: Trip Completed + Ready Checks Pass
    HANDOVER_PENDING --> OFFLINE: Trip Completed + Crew Off-Duty
    AVAILABLE --> OUT_OF_SERVICE: Breakdown / Maintenance
    ASSIGNED --> OUT_OF_SERVICE: Breakdown Escalation (Preserves Emergency Escalation)
    OUT_OF_SERVICE --> OFFLINE: Repaired
```

## 3. Ambulance Assignment / Reservation Lifecycle
- `RESERVED` -> `ACCEPTED` | `REJECTED` | `EXPIRED` | `CANCELLED` | `OVERRIDDEN`
- `ACCEPTED` -> `ACTIVE` -> `COMPLETED` | `OVERRIDDEN` | `CANCELLED` | `ABORTED_BREAKDOWN`

## 4. Hospital Reservation Lifecycle
- `PENDING_ACKNOWLEDGMENT` -> `CONFIRMED` | `REJECTED` | `EXPIRED` | `RELEASED`
- `CONFIRMED` -> `CONSUMED` (on handover) | `RELEASED` (on authorized reroute/cancellation)

## 5. Notification Delivery Lifecycle
- `PENDING` -> `PROCESSING` -> `SENT` -> `DELIVERED` | `FAILED` | `UNKNOWN` | `EXPIRED` | `PERMANENTLY_FAILED`

