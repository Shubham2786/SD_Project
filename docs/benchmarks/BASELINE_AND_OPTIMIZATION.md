# Performance Benchmarks — Baseline, Optimization & Horizontal Scaling

**Date**: 2026-12-13  
**Environment**: Windows 11 laptop (`LAPTOP-1JLORANM`), Node.js v22.17.1, Docker Desktop (PostgreSQL 16-alpine, Redis 7-alpine, Nginx 1.27-alpine, `grafana/k6:latest`)  
**Workload**: 50 max VUs ramping over 40s (`tests/load/sos-and-gps.k6.js`) + 100-packet GPS + Socket.IO stream (`scripts/simulation/benchmark-gps-and-ws.ts`)

---

## 1. SOS API Load Benchmark (`tests/load/sos-and-gps.k6.js`)

| Configuration | Requests (40s) | Throughput | Error Rate | Avg Latency | Median (p50) | p90 Latency | p95 Latency | Max Latency |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Baseline** (1 API + 1 Worker on host) | 953 | 23.75 req/s | 0.00% | 695.30 ms | 683.22 ms | 1,090 ms | 1,420 ms | 2,640 ms |
| **Optimized** (1 API + 1 Worker on host) | 1,245 | 30.85 req/s | 0.00% | 408.55 ms | 365.09 ms | 767.51 ms | 872.72 ms | 1,590 ms |
| **Horizontal Scaling** (Nginx + 2 API + 2 Worker in Docker) | 1,191 | 29.56 req/s | 0.00% | 456.93 ms | 293.15 ms | 1,040 ms | 1,610 ms | 2,580 ms |

### Bottlenecks Identified & Measured Optimizations Applied
1. **Per-request DB Auth Join (`JwtAuthGuard`)**: Every authenticated request queried `users` + `role_assignments` + `crew_assignments` in PostgreSQL. Added a 15-second Redis cache-aside (`auth:ctx:{userId}`) with PostgreSQL fallback.
2. **Double Transaction Timeout Roundtrip (`executeInTransaction`)**: Replaced two sequential `SET LOCAL` queries with one `SELECT set_config('lock_timeout', ...), set_config('statement_timeout', ...)`.
3. **Post-Commit Re-Query (`EmergenciesService.createSos`)**: Eliminated redundant 4-table `loadEmergencyView` join after commit on brand-new emergencies and parallelized `EmergencyStateHistory` / `IdempotencyRecord` / `AuditEvent` / `OutboxEvent` inserts inside the transaction.

**Result**: Single-node SOS throughput increased **+29.9%** (`23.75 -> 30.85 req/s`), median latency dropped **-46.6%** (`683.22ms -> 365.09ms`), and p95 dropped **-38.5%** (`1.42s -> 872.72ms`) with **0.00% error rate**.

### Multi-Replica Observation
Under horizontal scaling (`nginx` + `api-1` + `api-2` + `worker-1` + `worker-2`), median latency dropped further to **293.15 ms** (min **19.18 ms**), while tail `p95` (`1.61 s`) reflected single-host CPU/PostgreSQL contention as 2 workers simultaneously polled `outbox_events` and ran allocations during the burst. Post-burst invariant check confirmed:
- `doubleBookedAmbulances: 0`
- `doubleAssignedEmergencies: 0`
- `doubleHospitalReservations: 0`
- `negativeOrOverbookedCapacities: 0`

> Note: The prototype target `p(95) < 500 ms` was **not** met on this single-laptop multi-container setup under 50 concurrent VUs (reached `872.72 ms` optimized); meeting `< 500 ms` at higher VU bursts would require dedicated host/DB resources and batching/partitioning background worker contention.

---

## 2. GPS Ingestion & Socket.IO Delivery Benchmark (`scripts/simulation/benchmark-gps-and-ws.ts`)

- **Packets Sent**: 100 sequential monotonic GPS updates (`trackingSessionId` + `sequenceNumber`)
- **HTTP Accepted**: 100 / 100 (`44.50 packets/sec`)
- **Socket.IO Delivered (`ambulance.location` in `dispatcher:DEFAULT` room)**: 100 / 100
- **HTTP Ingestion Latency**: `p50 = 17 ms`, `p95 = 24 ms`, `p99 = 37 ms`
- **End-to-End Socket.IO Delivery Latency**: `p50 = 18 ms`, `p95 = 25 ms`, `p99 = 39 ms` (well below the `< 1,000 ms` target)

