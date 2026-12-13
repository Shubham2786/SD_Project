# Specification & Chain of Responsibility Patterns

## Definition
- **Specification**: Encapsulates reusable boolean business rules (`isSatisfiedBy`) that can be combined and tested independently.
- **Chain of Responsibility**: Passes a candidate through an ordered sequence of validation checks, collecting structured rejection reasons.

## Problem in Our Project
Before ranking ambulances or hospitals, multiple mandatory safety checks must pass (operational status, no active assignment, ready crew, fresh GPS `<= 15s`, required capabilities, service radius; or hospital active, fresh capacity, facilities, available beds).

## Why This Pattern Was Selected
Separating mandatory eligibility checks from ranking strategies makes safety rules explicit, unit-testable, and self-documenting.

## Participating Components
- `Specification<T>`, `EligibilityCheck<T>`, `SpecificationCheck<T>`, `EligibilityChain<T>`
- `IsAmbulanceAvailableSpec`, `HasNoActiveAssignmentSpec`, `HasReadyCrewSpec`, `HasFreshLocationSpec`, `HasRequiredCapabilitiesSpec`, `IsWithinServiceAreaSpec`
- `IsHospitalActiveSpec`, `HasFreshHospitalDataSpec`, `HasRequiredFacilitiesSpec`, `HasAvailableCapacitySpec`

## Source Files
- [specification.ts](../../packages/domain/src/eligibility/specification.ts)
- [ambulance-eligibility.ts](../../packages/domain/src/eligibility/ambulance-eligibility.ts)
- [hospital-eligibility.ts](../../packages/domain/src/eligibility/hospital-eligibility.ts)

## UML Diagram
```mermaid
flowchart LR
    C[Candidate] --> S1[IsAmbulanceAvailable]
    S1 --> S2[HasNoActiveAssignment]
    S2 --> S3[HasReadyCrew]
    S3 --> S4[HasFreshLocation]
    S4 --> S5[HasRequiredCapabilities]
    S5 --> S6[IsWithinServiceArea]
    S6 --> R["EligibilityResult { eligible, reasons }"]
```

## Actual Implementation Code
From [specification.ts](../../packages/domain/src/eligibility/specification.ts):
```ts
export class EligibilityChain<T> {
  constructor(private readonly checks: EligibilityCheck<T>[]) {}

  public evaluate(candidate: T): EligibilityResult {
    const reasons: string[] = [];
    for (const check of this.checks) {
      const failure = check.check(candidate);
      if (failure !== null) reasons.push(failure);
    }
    return { eligible: reasons.length === 0, reasons };
  }
}
```

## Step-by-Step Code Explanation
Each Specification implements `isSatisfiedBy` and `failureReason`. `SpecificationCheck` adapts a `Specification` into an `EligibilityCheck` inside `EligibilityChain`, returning all failure reasons cleanly.

## Runtime Execution Flow
Stage 1 discovery -> `evaluateAmbulanceEligibility(candidate, criteria)` -> only `eligible === true` candidates advance to Strategy ranking.

## Related Design Principles
- **Single Responsibility** & **Open/Closed Principle**.

## Concurrency and Reliability Considerations
Eligibility evaluation in Stage 1 is a read-time filter; Stage 2 still executes atomic `WHERE status = 'AVAILABLE'` in PostgreSQL.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Clear rejection diagnostics, atomic testability per rule.
- **Disadvantages**: Slightly more files than one big `if` condition.
- **Alternatives**: Single monolithic boolean function (harder to diagnose which rule disqualified a unit).

## Automated Tests
- [domain.spec.ts](../../packages/domain/test/domain.spec.ts).

## Common Mistakes
- Treating Stage 1 eligibility as proof of availability without re-checking inside the Stage 2 DB transaction.

## Interview and Viva Questions
- *Why collect all rejection reasons instead of short-circuiting?* For dispatcher diagnostics and simulation debugging, knowing *all* reasons an ambulance was disqualified (e.g., stale GPS + missing ALS capability) is far more informative.

