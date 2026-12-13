# Strategy Pattern

## Definition
Defines a family of interchangeable algorithms, encapsulates each one behind a common interface, and lets the client swap them independently of the callers that use them.

## Problem in Our Project
Ambulance dispatch and hospital matching both require ranking eligible candidates (e.g., shortest straight-line distance vs lowest routed ETA vs balancing bed headroom vs conserving ALS/ICU capabilities). Hardcoding ranking math inside `DispatchService` or `HospitalReservationsService` would couple transaction logic to scoring heuristics and prevent controlled benchmarking.

## Why This Pattern Was Selected
Strategy cleanly isolates pure ranking algorithms from eligibility filtering (Specifications) and authoritative database locking (PostgreSQL transactions).

## Participating Components
- `AmbulanceRankingStrategy` (Strategy interface)
- `LowestEtaAmbulanceStrategy`, `NearestEligibleAmbulanceStrategy`, `CapabilityAwareAllocationStrategy` (Concrete Strategies)
- `HospitalRankingStrategy` (Strategy interface)
- `LowestEtaHospitalStrategy`, `CapacityAwareHospitalStrategy` (Concrete Strategies)
- `DispatchService`, `HospitalReservationsService` (Contexts)

## Source Files
- [ambulance-ranking.strategy.ts](../../packages/domain/src/strategies/ambulance-ranking.strategy.ts)
- [hospital-ranking.strategy.ts](../../packages/domain/src/strategies/hospital-ranking.strategy.ts)
- [dispatch.service.ts](../../apps/api/src/modules/dispatch/dispatch.service.ts)
- [hospital-reservations.module.ts](../../apps/api/src/modules/hospital-reservations/hospital-reservations.module.ts)

## UML Diagram
```mermaid
classDiagram
    class AmbulanceRankingStrategy {
        <<interface>>
        +name: string
        +rank(candidates, requiredCapabilities)
    }
    class LowestEtaAmbulanceStrategy
    class NearestEligibleAmbulanceStrategy
    class CapabilityAwareAllocationStrategy
    AmbulanceRankingStrategy <|.. LowestEtaAmbulanceStrategy
    AmbulanceRankingStrategy <|.. NearestEligibleAmbulanceStrategy
    AmbulanceRankingStrategy <|.. CapabilityAwareAllocationStrategy
    DispatchService --> AmbulanceRankingStrategy
```

## Actual Implementation Code
From [ambulance-ranking.strategy.ts](../../packages/domain/src/strategies/ambulance-ranking.strategy.ts):
```ts
export interface AmbulanceRankingStrategy {
  readonly name: string;
  rank(
    candidates: RankableAmbulanceCandidate[],
    requiredCapabilities?: string[],
  ): RankedAmbulanceCandidate[];
}
```

## Step-by-Step Code Explanation
1. Stage 1 of `DispatchService.allocateEmergency` filters candidates through `evaluateAmbulanceEligibility`.
2. Each eligible candidate is enriched with routed/approximate ETA via `ResilientRoutingProxy`.
3. The selected `AmbulanceRankingStrategy` scores and sorts candidates deterministically using `id.localeCompare` as the final tie-breaker.
4. Stage 2 iterates over the ranked shortlist and attempts atomic PostgreSQL reservation per candidate.

## Runtime Execution Flow
`POST /emergencies/:id/allocate` -> Stage 1 candidate discovery -> Strategy `.rank()` -> Stage 2 `UPDATE ambulances WHERE status='AVAILABLE'` -> `AmbulanceAssignment`.

## Related Design Principles
- **Open/Closed Principle**: New ranking strategies can be added without modifying allocation transactions.
- **Single Responsibility Principle**: Scoring math is isolated from persistence.

## Concurrency and Reliability Considerations
Strategies run **outside** database transactions and are **advisory only**; Stage 2 atomic conditional SQL prevents double booking even if two concurrent requests select the same top-ranked ambulance.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Zero-IO unit testing, deterministic tie-breaking, clean A/B benchmarking.
- **Disadvantages**: Minor extra interface boilerplate.
- **Alternatives**: Inline `switch` statement inside `DispatchService` (rejected for poor modularity).

## Automated Tests
- [domain.spec.ts](../../packages/domain/test/domain.spec.ts) (`ranks ambulances deterministically across all three strategies`, `ranks hospitals using LowestEta and CapacityAware strategies`).

## Common Mistakes
- Computing external OSRM ETAs inside a DB transaction (causes lock contention).
- Letting a Strategy allocate directly without atomic PostgreSQL verification.

## Interview and Viva Questions
- *How do you add a new dispatch ranking metric without risking double-booking bugs?* Add a new `AmbulanceRankingStrategy` in `packages/domain`; Stage 2 PostgreSQL locking stays untouched.

