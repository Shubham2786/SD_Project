# Additional Implemented Patterns (Proxy, Bulkhead, Decorator, Cache-Aside)

## 1. Proxy Pattern (Circuit Breaker & Timeout)
- **Implementation**: `ResilientRoutingProxy` in [integrations.module.ts](../../apps/api/src/modules/integrations/integrations.module.ts).
- **Behavior**: Wraps `OsrmRoutingAdapter` / `MockRoutingAdapter` with `CLOSED -> OPEN -> HALF_OPEN` state tracking. After 3 consecutive failures, opens for 30s and falls back immediately to Haversine approximate ETA (`approximate: true`) without blocking dispatch.
- **Tests**: [integrations.spec.ts](../../apps/api/test/integrations.spec.ts).

## 2. Bulkhead Pattern
- **Implementation**: Separate BullMQ queues (`dispatch-critical`, `hospital-deadlines`, `notifications`, `maintenance`) with dedicated worker concurrency settings in [queues.ts](../../apps/worker/src/queues.ts) and [main.ts](../../apps/worker/src/main.ts), plus role-separated Redis instances (`redis-cache` vs `redis-queue` with `noeviction`) in [docker-compose.yml](../../docker-compose.yml).
- **Benefit**: Notification spikes never starve critical dispatch timeouts or evict BullMQ jobs.

## 3. Decorator Pattern (TypeScript / NestJS Metadata Decorators)
- **Implementation**: `@Roles(...)`, `@Public()`, `@CurrentUser()` in [authorization.module.ts](../../apps/api/src/modules/authorization/authorization.module.ts) and `CorrelationIdInterceptor` in [correlation-id.interceptor.ts](../../apps/api/src/common/interceptors/correlation-id.interceptor.ts).
- **Note**: Distinguishes TypeScript metadata decorators + NestJS Guards/Interceptors from classic GoF runtime object-wrapping Decorator.

## 4. Cache-Aside & Geospatial Hinting
- **Implementation**: `AmbulancesService.ingestGpsLocation` and `DispatchService.discoverCandidateIds` use Redis (`ambulance:loc:{id}` with 120s TTL and `ambulances:geo:available`) for fast reads while always falling back to and reserving authoritatively in PostgreSQL.

## 5. Patterns Explicitly Not Used (YAGNI)
- **Abstract Factory**: Not needed because routing and notifications vary independently.
- **Distributed Saga Orchestrator Framework (e.g. Temporal/MassTransit)**: Replaced by local ACID transactions + explicit compensating actions (`expireAssignment`, `expirePendingReservation`, `rejectReservation`).

