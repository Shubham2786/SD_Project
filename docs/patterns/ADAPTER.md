# Adapter Pattern

## Definition
Converts the interface of an external service or library into a domain-friendly interface expected by core application services.

## Problem in Our Project
External routing (OSRM HTTP `/route/v1/driving/...`) and notification APIs (Twilio, Expo Push) expose third-party payloads, HTTP timeouts, and vendor error structures.

## Why This Pattern Was Selected
Adapters isolate `DispatchService` and `HospitalReservationsService` from OSRM URL shapes and vendor SDKs so providers can be swapped or mocked cleanly during testing.

## Participating Components
- `RoutingProvider` (Target interface)
- `OsrmRoutingAdapter`, `MockRoutingAdapter` (Adapters)
- `NotificationProviderAdapter`, `MockNotificationAdapter` (Adapters)

## Source Files
- [integrations.module.ts](../../apps/api/src/modules/integrations/integrations.module.ts)

## UML Diagram
```mermaid
classDiagram
    class RoutingProvider {
        <<interface>>
        +estimateRoute(from, to): RouteEstimate
    }
    class MockRoutingAdapter
    class OsrmRoutingAdapter
    RoutingProvider <|.. MockRoutingAdapter
    RoutingProvider <|.. OsrmRoutingAdapter
```

## Actual Implementation Code
From [integrations.module.ts](../../apps/api/src/modules/integrations/integrations.module.ts):
```ts
export interface RoutingProvider {
  readonly name: string;
  estimateRoute(from: Coordinates, to: Coordinates): Promise<RouteEstimate>;
}
```

## Step-by-Step Code Explanation
`OsrmRoutingAdapter` performs a bounded 1.5s `AbortController` fetch against OSRM and maps meters/seconds into `RouteEstimate { distanceKm, durationSeconds, approximate: false }`, whereas `MockRoutingAdapter` computes Haversine distance and sets `approximate: true`.

## Runtime Execution Flow
`DispatchService` -> `ResilientRoutingProxy.estimateRoute()` -> `OsrmRoutingAdapter` or `MockRoutingAdapter`.

## Related Design Principles
- **Dependency Inversion** & **Liskov Substitution**.

## Concurrency and Reliability Considerations
Routing adapters execute **outside** database transactions and are wrapped in `ResilientRoutingProxy` (Circuit Breaker).

## Advantages / Disadvantages / Alternatives
- **Advantages**: Swappable providers, zero vendor lock-in.
- **Disadvantages**: Requires maintaining normalized DTOs.
- **Alternatives**: Direct `fetch` inside `DispatchService` (violates DIP and mixes I/O with orchestration).

## Automated Tests
- [integrations.spec.ts](../../apps/api/test/integrations.spec.ts).

## Common Mistakes
- Returning third-party raw JSON directly to callers.

## Interview and Viva Questions
- *How do you ensure mock and real routing adapters obey Liskov Substitution?* Both return `RouteEstimate` with explicit `approximate` metadata rather than fabricating precision.

