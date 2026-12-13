# Design Patterns Overview

| Pattern | Category | Where Implemented | Detailed Guide |
| --- | --- | --- | --- |
| Strategy | Behavioral | `packages/domain/src/strategies/*`, `DispatchService`, `HospitalReservationsService` | [STRATEGY.md](../patterns/STRATEGY.md) |
| State Machine | Behavioral | `packages/domain/src/state-machines/*` | [STATE.md](../patterns/STATE.md) |
| Specification & Chain of Responsibility | Behavioral | `packages/domain/src/eligibility/*` | [SPECIFICATION.md](../patterns/SPECIFICATION.md) |
| Observer / Distributed PubSub | Behavioral | `OutboxService`, `OutboxPublisher`, `TrackingGateway` | [OBSERVER.md](../patterns/OBSERVER.md) |
| Command & Facade | Behavioral/Structural | `packages/validation`, `EmergenciesService`, `TripsService` | [COMMAND.md](../patterns/COMMAND.md) |
| Factory | Creational | `NotificationAdapterFactory` | [FACTORY.md](../patterns/FACTORY.md) |
| Adapter | Structural | `OsrmRoutingAdapter`, `MockRoutingAdapter`, `MockNotificationAdapter` | [ADAPTER.md](../patterns/ADAPTER.md) |
| Proxy (Circuit Breaker) | Structural | `ResilientRoutingProxy` | [additional-implemented-patterns.md](../patterns/additional-implemented-patterns.md) |
| Unit of Work & Persistence Boundary | Enterprise | `executeInTransaction`, `lockRowsInOrder` | [REPOSITORY.md](../patterns/REPOSITORY.md) |
| Transactional Outbox & Idempotent Consumer | Distributed | `outbox_events`, `OutboxPublisher`, `ProcessedEvent` | [TRANSACTIONAL_OUTBOX.md](../patterns/TRANSACTIONAL_OUTBOX.md) |

