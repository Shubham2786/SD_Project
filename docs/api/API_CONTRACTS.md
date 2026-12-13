# REST & WebSocket API Contracts (`/api/v1`)

Full interactive OpenAPI schema is served by `apps/api` at `/api/docs` in development.

## 1. Standard Error Response Envelope
```json
{
  "errorCode": "STATE_TRANSITION_CONFLICT",
  "message": "Cannot accept expired reservation",
  "correlationId": "req-7c9f...",
  "retryable": false,
  "details": {}
}
```

## 2. Endpoint Summary

### Auth (`/api/v1/auth`)
- `POST /auth/register` — Register patient account
- `POST /auth/login` — Authenticate (sets HttpOnly cookies for web or returns tokens for mobile)
- `POST /auth/refresh` — Rotate refresh token (reuse detection)
- `POST /auth/logout` — Revoke active session
- `GET /auth/me` — Current authenticated user & role context

### Emergencies & Dispatch (`/api/v1/emergencies`, `/assignments`)
- `POST /emergencies` — Idempotent SOS submission (`Idempotency-Key` header or body `idempotencyKey`)
- `GET /emergencies` — Paginated role-filtered emergency list
- `GET /emergencies/:id` — Authorized emergency detail + active assignment/reservation/trip snapshot
- `GET /emergencies/:id/history` — Paginated state transitions
- `POST /emergencies/:id/cancellation-request` — State-dependent cancel or cancel request (`expectedVersion`)
- `POST /emergencies/:id/assignments` — Dispatcher manual allocation (`expectedVersion`, `ambulanceId`)
- `POST /emergencies/:id/override` — Audited dispatcher override (`expectedVersion`, `reason`, target action)
- `POST /assignments/:id/accept` — Crew accept offer (`expectedVersion`)
- `POST /assignments/:id/reject` — Crew reject offer (`expectedVersion`, `reason`)

### Ambulances & Tracking (`/api/v1/ambulances`, `/tracking-links`, `/public`)
- `GET /ambulances` — Paginated ambulance operational list & GPS freshness
- `POST /ambulances/:id/availability` — Crew availability toggle (`AVAILABLE` / `OFFLINE`, blocked if active trip)
- `POST /ambulances/:id/location` — Monotonic GPS ingestion (`trackingSessionId`, `sequenceNumber`, coords)
- `POST /tracking-links` — Create expiring opaque family tracking link for an authorized emergency
- `DELETE /tracking-links/:id` — Revoke tracking link
- `GET /public/tracking/:token` — Public read-only limited trip progress & ambulance coordinates

### Trips & Hospital Coordination (`/api/v1/trips`, `/hospitals`, `/hospital-reservations`)
- `POST /trips/:id/arrive-pickup`
- `POST /trips/:id/pickup`
- `POST /trips/:id/arrive-hospital`
- `POST /trips/:id/handover`
- `POST /trips/:id/complete`
- `POST /emergencies/:id/observations` — Record structured patient observations & facility needs
- `GET /emergencies/:id/hospital-recommendations` — Ranked shortlist with explanations & partner-reported notice
- `POST /emergencies/:id/hospital-reservations` — Atomic capacity reservation (`hospitalId`, `resourceType`, `expectedVersion`)
- `POST /hospital-reservations/:id/accept` — Hospital staff confirm reservation (`expectedVersion`)
- `POST /hospital-reservations/:id/reject` — Hospital staff reject reservation (`expectedVersion`, `reason`)
- `GET /hospitals` & `PATCH /hospitals/:id/capacity` — Capacity management with reservation reconciliation checks

### Operations, Observability & Dev Simulation
- `GET /notifications` — Authorized user notifications
- `GET /audit` — Paginated audit trail (Dispatcher/Admin)
- `GET /health/live` & `GET /health/ready` — Liveness & Postgres/Redis readiness probes
- `GET /metrics` — Prometheus exposition endpoint
- `POST /simulation/*` — Development-only scenario orchestration endpoints (disabled when `NODE_ENV !== 'development'`)

## 3. Socket.IO Scoped Rooms
- `emergency:{emergencyId}`
- `ambulance:{ambulanceId}`
- `hospital:{hospitalId}`
- `dispatcher:{scope}`
Events include `{ eventId, resourceType, resourceId, version, serverTimestamp, payload }`.

