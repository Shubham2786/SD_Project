# Implementation Plan — Smart Ambulance & Emergency Response System

**Last Updated**: 2026-12-13  
**Current Phase**: Phase 0 — Analysis and Planning (in progress, transitioning to Phase 1)

## 1. Source Document Audit & Precedence

Checked workspace root `c:\Users\HP\Downloads\COMPUTER\MIT\BTech\SD_Project`:
- Workspace was initially empty.
- The following reference PDFs were **not present** in the workspace:
  - `Group 6 Smart Ambulance Reference.pdf`
  - `System_Design__Final Approved-V4.pdf`
  - `Smart_Health_ERS_SRS_UML (1).pdf`
  - `Smart_Health_ERS_A3-Final (1).pdf`
  - `A1-Smart-Health-ERS (1).pdf`
- **Resolution per Section 2 of Master Prompt**: Proceeding with the Master Project Initiation Prompt + Additional Mandatory Requirements as the complete authoritative specification. Missing sources are recorded in [KNOWN_ISSUES.md](./KNOWN_ISSUES.md).

## 2. Environment & Toolchain Baseline

| Tool | Observed Version | Notes |
| --- | --- | --- |
| Node.js | v22.17.1 | LTS runtime available |
| npm | 10.9.2 | Available |
| Git | 2.49.0.windows.1 | Available |
| Docker CLI | 29.2.1 | Installed; Docker daemon / compose availability to be verified outside sandbox when bringing up Postgres/Redis |
| pnpm | Installed | Verified binary presence; workspace `package.json` required so `pnpm` resolves within repo |

## 3. Phased Delivery Roadmap

### Phase 0 — Analysis and Planning
- [x] Inspect workspace and runtimes
- [x] Create `AGENTS.md` and persistent state trackers (`IMPLEMENTATION_PLAN.md`, `PROGRESS.md`, `DECISIONS.md`, `KNOWN_ISSUES.md`)
- [ ] Complete core specification docs (`SRS.md`, `TRACEABILITY.md`, `HLD.md`, `LLD.md`, `STATE_MACHINES.md`, `CONCURRENCY.md`, `FAILURE_RECOVERY.md`, `SECURITY.md`, `ERD.md`, `TRANSACTIONS.md`, `API_CONTRACTS.md`, initial ADRs)

### Phase 1 — Foundation
- Initialize pnpm + Turborepo monorepo (`apps/web`, `apps/mobile`, `apps/api`, `apps/worker`, `packages/*`)
- Configure shared TypeScript (`strict`), ESLint, Prettier, env validation (`packages/config`)
- Configure `docker-compose.yml` (PostgreSQL 16, Redis cache + Redis queue, Nginx, Prometheus, Grafana)
- Configure Prisma schema + initial SQL migration (partial unique indexes, CHECK constraints)
- Implement `/api/v1/health/live` & `/api/v1/health/ready`, structured Pino logger, correlation ID middleware
- Set up `scripts/docs/generate-file-index.ts` and `pnpm docs:generate` / `pnpm docs:verify`

### Phase 2 — Authentication & Domain Foundation
- Implement `Users`, `Auth` (Argon2id, JWT access, rotating refresh sessions with reuse detection, HttpOnly cookies + CSRF for web, Bearer/SecureStore for mobile), `Authorization` (RBAC + resource ownership policies)
- Implement `Patients`, `Ambulances`, `Hospitals`, `HospitalCapacity`, `Configuration`, `Audit`
- Synthetic seed script (`scripts/seed/`) creating demo accounts (patient, driver/paramedic, dispatcher, hospital staff, admin), ambulances with capabilities, and partner hospitals with facility/capacity buckets
- Basic role-specific UI shells in `apps/web` (Dispatcher, Hospital, Admin, Family tracking) and `apps/mobile` (Patient, Crew)

### Phase 3 — Core SOS & Dispatch
- Implement centralized Emergency, Ambulance, and Assignment state machines
- Implement idempotent SOS endpoint (`IdempotencyRecord` with payload hash conflict detection + bystander proximity duplicate flagging)
- Implement priority-aged emergency queue
- Implement two-stage Ambulance Allocation (Stage 1 Redis GEO / Postgres fallback + Chain of Responsibility / Specification eligibility; Stage 2 Strategy ranking + atomic PostgreSQL reservation with global lock order and bounded deadlock retries)
- Implement Driver accept/reject, 30s acceptance window expiry, and Dispatcher override + cancellation state policies
- Implement real-Postgres concurrency tests (100 SOS vs 1 ambulance, concurrent idempotency, accept vs expiry race, override vs accept race, cancel vs allocation race, forced deadlock retry)

### Phase 4 — Tracking & Real-Time Communication
- Implement GPS ingestion (`trackingSessionId`, monotonic `sequenceNumber`, Redis latest state, sampled Postgres `AmbulanceLocation` history, 5s interval / 15s stale threshold)
- Implement Redis GEO updates and freshness checks
- Implement Socket.IO Gateway with JWT auth, server-verified scoped rooms (`emergency:{id}`, `ambulance:{id}`, `hospital:{id}`, `dispatcher:{scope}`), snapshot reconciliation, and `@socket.io/redis-adapter`
- Implement Leaflet live maps (`apps/web`) and `react-native-maps` (`apps/mobile`) with explicit stale-data warnings
- Implement expiring hashed opaque `TrackingToken` links and public `/public/tracking/:token` + web family tracking page

### Phase 5 — Hospital Coordination & Trip Closure
- Implement structured `PatientObservation` & required facility selection (no AI clinical diagnosis)
- Implement Hospital Eligibility Chain/Specifications + Ranking Strategies (`LowestEtaHospitalStrategy`, `CapacityAwareHospitalStrategy`)
- Implement atomic `HospitalReservation` + `HospitalCapacity` accounting (`reserved`, `occupied`, `unavailable`, `total`, reconciliation conflict escalation)
- Implement Hospital staff accept/reject + acknowledgment deadline expiry + rerouting/escalation
- Implement explicit Crew/Hospital `arrive-pickup`, `pickup`, `arrive-hospital`, `handover`, and idempotent atomic `Trip` completion

### Phase 6 — Reliability & Asynchronous Processing
- Complete `OutboxEvent` polling/claim publisher (`SKIP LOCKED`, abandoned-claim recovery)
- Complete BullMQ queues separated by workload (`dispatch-critical`, `hospital-deadlines`, `notifications`, `maintenance`) with `ProcessedEvent` idempotent consumer guards
- Implement periodic recovery scans for missed reservation/hospital expirations
- Implement Notification adapters (`Mock`, `InApp`, `Sms/Twilio`, `Push/Expo`) via Factory + Proxy (timeout/circuit breaker/redaction)
- Implement failure recovery tests (crash before outbox publish, worker restart before ack, Redis outage & recovery)

### Phase 7 — Horizontal Scaling
- Configure Nginx reverse proxy / load balancer (WebSocket upgrade + sticky session or WebSocket-only mode documented)
- Run multiple `apps/api` and `apps/worker` replicas via Docker Compose
- Verify Socket.IO cross-replica delivery via Redis adapter
- Verify distributed concurrency invariants across multiple API + worker processes

### Phase 8 — Observability, Simulation Playground & Load Testing
- Implement Prometheus metrics (`/api/v1/metrics`), OpenTelemetry tracing hooks, Grafana dashboards, and operational runbooks
- Implement dev-only `Simulation` module & dashboard supporting all 12 required educational scenarios and invariant assertions
- Implement Playwright E2E tests and k6 + Socket.IO load tests; capture real benchmarks in `docs/benchmarks/`

### Phase 9 — Final Verification & Complete Educational Deliverables
- Complete `PROJECT_GUIDE.md` (Chapters 1–17), `docs/learning/*`, `docs/patterns/*`, all 15 ADRs, and syllabus traceability
- Execute full test suite, linter, typecheck, build, E2E, and invariant checks
- Produce final verification report with observed outputs only

