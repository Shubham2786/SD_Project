# State Machine Pattern

## Definition
Models an entity's lifecycle as explicit states and server-enforced valid transitions, rejecting illegal state jumps and unauthorized actors.

## Problem in Our Project
Emergencies, ambulances, assignments, hospital reservations, and notifications follow strict coordination sequences. Allowing arbitrary `PATCH { status }` mutations from clients would permit skipping pickup, reopening completed trips, or marking an occupied ambulance available.

## Why This Pattern Was Selected
Centralized typed transition tables in `packages/domain` provide a single source of truth shared by `apps/api` and `apps/worker`, avoiding the boilerplate of 15+ individual GoF State classes while preserving strict transition validation.

## Participating Components
- `EMERGENCY_TRANSITIONS` & `EmergencyStateMachine`
- `AMBULANCE_TRANSITIONS` & `AmbulanceStateMachine`
- `ASSIGNMENT_TRANSITIONS`, `HOSPITAL_RESERVATION_TRANSITIONS`, `NOTIFICATION_TRANSITIONS` & `assertTransition`
- `InvalidStateTransitionError`

## Source Files
- [emergency-state-machine.ts](../../packages/domain/src/state-machines/emergency-state-machine.ts)
- [ambulance-state-machine.ts](../../packages/domain/src/state-machines/ambulance-state-machine.ts)
- [lifecycle-state-machines.ts](../../packages/domain/src/state-machines/lifecycle-state-machines.ts)
- [errors.ts](../../packages/domain/src/state-machines/errors.ts)

## UML Diagram
```mermaid
stateDiagram-v2
    RECEIVED --> QUEUED
    QUEUED --> AMBULANCE_RESERVED
    AMBULANCE_RESERVED --> DRIVER_ACCEPTED
    DRIVER_ACCEPTED --> EN_ROUTE_TO_PATIENT
    EN_ROUTE_TO_PATIENT --> ARRIVED_AT_PICKUP
    ARRIVED_AT_PICKUP --> PATIENT_PICKED_UP
    PATIENT_PICKED_UP --> HOSPITAL_SELECTION_PENDING
    HOSPITAL_SELECTION_PENDING --> HOSPITAL_RESERVED
    HOSPITAL_RESERVED --> HOSPITAL_CONFIRMED
    ARRIVED_AT_HOSPITAL --> HANDOVER_PENDING
    HANDOVER_PENDING --> COMPLETED
```

## Actual Implementation Code
From [emergency-state-machine.ts](../../packages/domain/src/state-machines/emergency-state-machine.ts):
```ts
export class EmergencyStateMachine {
  public static assertTransition(
    from: EmergencyStatus,
    to: EmergencyStatus,
    actor: TransitionActor,
  ): TransitionRule<EmergencyStatus> {
    const rule = EMERGENCY_TRANSITIONS.find(
      (candidate) => candidate.from.includes(from) && candidate.to === to,
    );
    if (!rule) {
      throw new InvalidStateTransitionError('Emergency', from, to, actor);
    }
    if (!rule.allowedActors.includes(actor)) {
      throw new InvalidStateTransitionError('Emergency', from, to, actor);
    }
    return rule;
  }
}
```

## Step-by-Step Code Explanation
1. Before updating any status inside a PostgreSQL transaction, the service locks the row (`FOR UPDATE`), verifies `expectedVersion`, and calls `assertTransition(currentStatus, targetStatus, actorRole)`.
2. `InvalidStateTransitionError` is mapped by `GlobalExceptionFilter` to HTTP `409 Conflict` (`STATE_TRANSITION_CONFLICT`).
3. Exception flags (`escalationRequired`, `cancellationRequested`, `hospitalAckOverdue`) sit on `Emergency` independently so escalation never erases workflow phase.

## Runtime Execution Flow
Controller -> Service opens TX -> `lockRowsInOrder` -> `expectedVersion` check -> `EmergencyStateMachine.assertTransition` -> DB update + `EmergencyStateHistory` + `AuditEvent` + `OutboxEvent`.

## Related Design Principles
- **Fail-safe Defaults & Defensive Programming**: Unknown transitions are denied by default.
- **Single Responsibility**: Transition rules live in pure TypeScript independent of Prisma.

## Concurrency and Reliability Considerations
A state machine in memory is **not** concurrency-safe alone; it must execute inside a PostgreSQL transaction after acquiring row locks and checking `version`.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Exhaustively testable, zero database coupling, readable transition table.
- **Disadvantages**: Complex side-effect orchestration remains in application services.
- **Alternatives**: GoF polymorphic State classes (viable if states later diverge heavily in runtime methods) or raw SQL triggers (harder to test and evolve).

## Automated Tests
- [domain.spec.ts](../../packages/domain/test/domain.spec.ts).

## Common Mistakes
- Checking state transitions outside the database transaction (TOCTOU race condition).

## Interview and Viva Questions
- *What is the difference between a Finite State Machine table and the GoF State Pattern?* An FSM table centralizes allowed `(from, to, actor)` edges declaratively, whereas GoF State encapsulates state-specific behavior in polymorphic subclasses.

