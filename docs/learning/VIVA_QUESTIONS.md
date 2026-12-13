# Viva & System Design Interview Questions

1. **Why choose a modular monolith over microservices initially?**
   Emergency creation, ambulance reservation, audit logging, and outbox persistence require ACID guarantees across multiple tables. A modular monolith gives single-transaction consistency and clean module boundaries without distributed Saga/Kafka complexity, while still letting `apps/api` and `apps/worker` scale horizontally.
2. **Why NestJS instead of Next.js Route Handlers as the main backend?**
   Both `apps/web` and `apps/mobile` share one API and Socket.IO gateway. Keeping NestJS as the sole backend prevents duplicated business rules and centralizes RBAC, Prisma transactions, Swagger, and Prometheus metrics.
3. **Why PostgreSQL instead of MongoDB?**
   PostgreSQL provides `SELECT ... FOR UPDATE`, partial unique indexes (`WHERE status IN (...)`), `CHECK` constraints on capacity totals, and `FOR UPDATE SKIP LOCKED` for outbox claiming.
4. **How do you prevent double booking an ambulance under 100 concurrent SOS calls?**
   Two defenses in depth: (1) atomic `UPDATE ambulances SET status='RESERVED' WHERE id=$1 AND status='AVAILABLE' RETURNING id`, and (2) PostgreSQL partial unique index `uq_active_assignment_per_ambulance` rejecting any second active assignment row.
5. **What happens if the API crashes right after committing an SOS but before enqueueing a BullMQ job?**
   The `OutboxEvent` committed atomically inside the same PostgreSQL transaction; `apps/worker`'s `OutboxPublisher` picks it up via `SKIP LOCKED` and schedules the BullMQ job.
6. **What happens if Redis crashes?**
   PostgreSQL correctness is preserved. Dispatch falls back to PostgreSQL candidate queries, login rate limiting falls back to bounded local memory, and pending outbox events replay when Redis returns.
7. **How do you prevent hospital bed overbooking?**
   `HospitalCapacity` separates `total`, `occupied`, `reserved`, and `unavailable` protected by `CHECK (occupied + reserved + unavailable <= total)`. Reservation transactions lock `Emergency -> HospitalCapacity -> HospitalReservation`, and staff updates cannot overwrite `reservedCapacity`.
8. **How do you prevent deadlocks across concurrent transactions?**
   Strict global lock acquisition order (`Emergency -> Ambulance -> Assignment/Trip -> HospitalCapacity -> HospitalReservation`, ascending PK order within table), bounded `lock_timeout`, and full-TX retries with exponential backoff + jitter on `40P01`/`40001`.
9. **How do you scale Socket.IO across multiple API replicas?**
   Via `@socket.io/redis-adapter` + Redis Pub/Sub (`TrackingGateway` + `RedisIoAdapter`) using WebSocket-first transport (`transports: ['websocket']`) so Nginx load balancing requires no fragile sticky HTTP polling sessions.
10. **When would you extract microservices or migrate to Kafka?**
    If GPS telemetry write throughput or independent team deployments create bottlenecks that horizontal `apps/api`/`apps/worker` replicas and PostgreSQL read replicas cannot absorb, `Tracking` or `Notifications` are the first natural extraction candidates.

