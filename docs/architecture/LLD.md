# Low-Level Design (LLD)

## 1. Layering Inside Each NestJS Domain Module

Every domain module in `apps/api/src/modules/<domain>` follows a clean 4-layer boundary:

1. **Transport Layer (`*.controller.ts`, `*.gateway.ts`)**: Request DTO validation (`class-validator`), Swagger decorators, `@Roles()` / `@RequirePolicy()` guards, HTTP status mapping, correlation ID extraction. Never accesses unrelated tables directly.
2. **Application / Command Layer (`*.service.ts`, `commands/*.handler.ts`)**: Coordinates use cases, opens PostgreSQL transactions (`UnitOfWork`), invokes domain state machines/strategies, writes `AuditEvent` and `OutboxEvent` in the same transaction.
3. **Domain Layer (`packages/domain` + module domain helpers)**: Pure TypeScript state machines, eligibility Specifications (`IsAmbulanceAvailable`, `HasFreshLocation`), Chain of Responsibility validators, and ranking Strategies (`LowestEtaAmbulanceStrategy`, `NearestEligibleAmbulanceStrategy`). Zero database or HTTP imports.
4. **Persistence Layer (`*.repository.ts`)**: Encapsulates Prisma queries and raw SQL `SELECT ... FOR UPDATE` / conditional `UPDATE ... WHERE` operations, always accepting an optional `Prisma.TransactionClient` so all writes stay inside the caller's Unit of Work.

## 2. Design Pattern Placement

| Pattern | Module / Package | Purpose |
| --- | --- | --- |
| State Machine (State Pattern) | `packages/domain/state-machines/` | Enforces valid Emergency, Ambulance, Assignment, HospitalReservation, Notification transitions. |
| Strategy | `packages/domain/strategies/`, `Dispatch`, `Hospitals` | Swappable ambulance ranking and hospital ranking algorithms separate from DB reservation. |
| Specification & Chain of Responsibility | `packages/domain/eligibility/` | Composable eligibility checks returning structured rejection reasons. |
| Repository & Unit of Work | `apps/api/src/modules/*/repositories`, `packages/database` | Ensures transaction-scoped DB access and strict global lock order. |
| Command | `apps/api/src/modules/emergencies/commands/` | Explicit use-case objects (`CreateEmergency`, `OverrideAssignment`, etc.). |
| Facade | `EmergenciesWorkflowService` | Orchestrates SOS intake, validation, transaction, audit, and outbox without becoming a God Object. |
| Factory & Adapter & Proxy | `apps/api/src/modules/integrations/`, `notifications/` | Selects mock vs real OSRM/Twilio/Expo adapters with timeout/circuit-breaker wrappers. |
| Transactional Outbox + Observer | `Outbox`, `apps/worker`, `TrackingGateway` | Durable DB event capture -> BullMQ/Redis Pub/Sub -> idempotent subscribers. |

