# ADR-0011: Strategy-Based Ambulance & Hospital Ranking

## Status
Accepted

## Context
Dispatchers and academic experiments need to compare different ambulance allocation and hospital recommendation ranking criteria (nearest distance vs lowest ETA vs capacity-aware).

## Problem
Hardcoding ranking formulas inside `DispatchService` or `HospitalsService` violates the Open/Closed Principle and prevents controlled benchmarking.

## Alternatives Considered
1. **Conditional `switch` inside `DispatchService`**: Couples ranking math with database transaction orchestration.
2. **Strategy Pattern (`AmbulanceRankingStrategy`, `HospitalRankingStrategy`)**: Pure interfaces in `packages/domain` with interchangeable implementations injected via configuration/DI.

## Selected Approach
Strategy Pattern for candidate ranking paired with Specification/Chain of Responsibility for mandatory eligibility filtering.

## Reasons
- Clean separation between *eligibility* (safety invariants), *ranking* (pluggable Strategy), and *reservation* (authoritative PostgreSQL transaction).

## Benefits & Drawbacks
- **Benefits**: Independently unit-testable math, zero transaction impact when adding strategies, ideal for educational comparison.
- **Drawbacks**: Minor extra interface boilerplate (justified by real algorithmic variation).

## Consequences & Implementation References
- `packages/domain/src/strategies/*` and `apps/api/src/modules/dispatch/`, `hospitals/`.

## Reconsideration Conditions
None; pattern directly serves both extensibility and educational requirements.

