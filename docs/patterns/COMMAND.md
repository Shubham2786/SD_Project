# Command & Facade Patterns (Use-Case Orchestration)

## Definition
- **Command**: Represents explicit business operations (`CreateSos`, `AcceptAssignment`, `DispatcherOverride`, `ReserveHospital`, `CompleteTrip`) with validated inputs, authorization, and defined transactional side effects.
- **Facade**: Provides a clean application-level entry point coordinating validation, state machines, transactions, audit logging, and outbox writes without exposing internal persistence complexity to controllers.

## Problem in Our Project
Controllers should stay thin HTTP/WebSocket adapters. Without explicit command boundaries and focused orchestration services, controllers grow into Fat Controllers containing SQL queries and state transition logic.

## Why This Pattern Was Selected
Application services (`EmergenciesService`, `DispatchService`, `HospitalReservationsService`, `TripsService`) act as clean domain-scoped facades over explicit Zod-validated command inputs (`CreateSosInput`, `DispatcherOverrideInput`, `CreateHospitalReservationInput`). We deliberately avoided introducing a heavy CQRS framework (YAGNI).

## Participating Components
- Validated command schemas in [packages/validation](../../packages/validation/src/index.ts)
- Orchestration facades: [emergencies.service.ts](../../apps/api/src/modules/emergencies/emergencies.service.ts), [dispatch.service.ts](../../apps/api/src/modules/dispatch/dispatch.service.ts), [trips.module.ts](../../apps/api/src/modules/trips/trips.module.ts)

## Source Files
- [packages/validation/src/index.ts](../../packages/validation/src/index.ts)
- [emergencies.controller.ts](../../apps/api/src/modules/emergencies/emergencies.controller.ts)
- [emergencies.service.ts](../../apps/api/src/modules/emergencies/emergencies.service.ts)

## UML Diagram
```mermaid
flowchart LR
    Ctrl["EmergenciesController (Transport)"] -->|CreateSosInput| Facade["EmergenciesService (Facade)"]
    Facade --> SM["EmergencyStateMachine"]
    Facade --> TX["executeInTransaction"]
    TX --> Audit["AuditService"]
    TX --> Outbox["OutboxService"]
```

## Actual Implementation Code
See `EmergenciesService.createSos` in [emergencies.service.ts](../../apps/api/src/modules/emergencies/emergencies.service.ts) and `TripsService.completeTrip` in [trips.module.ts](../../apps/api/src/modules/trips/trips.module.ts).

## Step-by-Step Code Explanation
1. Controller parses body via Zod schema (`createSosSchema`).
2. Controller delegates to `EmergenciesService.createSos(parsed.data, actor, correlationId)`.
3. Service orchestrates idempotency check, proximity duplicate detection, state machine transition, audit write, and outbox enqueue inside one transaction.

## Runtime Execution Flow
HTTP `POST /emergencies` -> `EmergenciesController` -> `EmergenciesService.createSos` -> PostgreSQL TX -> `EmergencyView`.

## Related Design Principles
- **Separation of Concerns**, **Fat Controller Avoidance**, **YAGNI** (no unnecessary MediatR/CQRS boilerplate).

## Concurrency and Reliability Considerations
Each command carries an `idempotencyKey` (for creation) or `expectedVersion` (for state mutations) to guarantee safety under retries and concurrent actors.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Thin controllers, clear use-case signatures, easy testing.
- **Disadvantages**: Services can grow if not split by domain (mitigated by separating `Emergencies`, `Dispatch`, `Trips`, `HospitalReservations`).
- **Alternatives**: Full NestJS `@nestjs/cqrs` CommandBus (considered overkill for a modular monolith).

## Automated Tests
- [concurrency.spec.ts](../../tests/concurrency/concurrency.spec.ts).

## Common Mistakes
- Turning a Facade into a God Object that owns every domain table directly.

## Interview and Viva Questions
- *Why didn't you use `@nestjs/cqrs`?* Direct typed service methods with Zod command inputs achieve clear command boundaries without extra reflection/bus indirection.

