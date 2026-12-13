# ADR-0009: Centralized State Machine Design

## Status
Accepted

## Context
Emergency, Ambulance, Assignment, HospitalReservation, and Notification lifecycles have strict actor permissions, preconditions, and exception flags.

## Problem
Allowing arbitrary `PATCH /emergencies/:id { status }` updates or scattering `if/else` status checks across controllers invites illegal transitions and privilege escalation.

## Alternatives Considered
1. **Ad-hoc service checks**: Scattered conditionals, prone to drift between API and worker.
2. **Full GoF State Class Hierarchy per state**: Excessive boilerplate (15+ classes for Emergency alone) where states primarily differ in transition rules rather than complex polymorphic behavior.
3. **Typed Centralized State Transition Tables (`packages/domain`)**: Pure TypeScript maps defining `{ from, to, allowedActors, guards }` plus optimistic `version` verification.

## Selected Approach
Centralized typed state machine transition engine in `packages/domain` shared by `apps/api` and `apps/worker`.

## Reasons
- Easy to audit, visualize, and unit test exhaustively.
- Preserves phase alongside operational exception flags (`escalationRequired`, `cancellationRequested`).

## Benefits & Drawbacks
- **Benefits**: Single source of truth for legal transitions, concise code, deterministic `409 Conflict` errors.
- **Drawbacks**: Complex per-state side effects remain orchestrated in application services (intentional separation of pure rules from persistence).

## Consequences & Implementation References
- `packages/domain/src/state-machines/*`.

## Reconsideration Conditions
Introduce GoF State classes if individual states later require radically different polymorphic runtime behaviors.

