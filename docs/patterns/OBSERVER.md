# Observer & Distributed Publish/Subscribe Pattern

## Definition
Defines a one-to-many dependency where state changes notify interested subscribers without tightly coupling the publisher to subscriber implementations.

## Problem in Our Project
When an emergency is created, an ambulance is reserved, or a trip completes, multiple independent subsystems must react: BullMQ dispatch workers, WebSocket room clients across API replicas, notification workers, and simulation counters.

## Why This Pattern Was Selected
In-memory `EventEmitter` alone fails across multiple API replicas and loses events on crashes. We combine **Transactional Outbox** (durable persistence) with **Redis Pub/Sub + Socket.IO Redis Adapter** (real-time distributed observers) and **BullMQ** (durable async consumers).

## Participating Components
- `OutboxService` (records domain events atomically in PostgreSQL)
- `OutboxPublisher` (claims outbox rows and publishes to BullMQ & Redis Pub/Sub)
- `TrackingGateway` (subscribes to `realtime:domain_events` & `realtime:ambulance_location` and pushes to authorized Socket.IO rooms)
- `WorkerDomainProcessor` (idempotent BullMQ job subscriber)

## Source Files
- [outbox.module.ts](../../apps/api/src/modules/outbox/outbox.module.ts)
- [outbox-publisher.ts](../../apps/worker/src/outbox-publisher.ts)
- [tracking.module.ts](../../apps/api/src/modules/tracking/tracking.module.ts)
- [dispatch-processor.ts](../../apps/worker/src/dispatch-processor.ts)

## UML Diagram
```mermaid
sequenceDiagram
    participant Service as Domain Service
    participant PG as PostgreSQL (outbox_events)
    participant Pub as Worker OutboxPublisher
    participant Redis as Redis Pub/Sub & BullMQ
    participant GW as TrackingGateway (All Replicas)
    Service->>PG: Commit state + OutboxEvent
    Pub->>PG: Claim PENDING (SKIP LOCKED)
    Pub->>Redis: Publish domain event / Enqueue job
    Redis-->>GW: Broadcast to scoped rooms
```

## Actual Implementation Code
From [tracking.module.ts](../../apps/api/src/modules/tracking/tracking.module.ts):
```ts
await this.subClient.subscribe('realtime:ambulance_location', 'realtime:domain_events');
this.subClient.on('message', (channel, message) => {
  this.handleRedisPubSub(channel, message);
});
```

## Step-by-Step Code Explanation
1. Domain service calls `this.outbox.enqueueInTx(tx, ...)` inside the database transaction.
2. `OutboxPublisher` polls with `FOR UPDATE SKIP LOCKED` and pushes both to BullMQ queues and Redis Pub/Sub.
3. Every `apps/api` replica's `TrackingGateway` receives Redis Pub/Sub messages and emits versioned `SocketEventEnvelope` frames to authorized rooms.

## Runtime Execution Flow
DB Commit -> Outbox Claim -> Redis Pub/Sub -> Socket.IO `room` emit -> Client snapshot reconciliation.

## Related Design Principles
- **Low Coupling & SRP**: `EmergenciesService` never imports `TrackingGateway` or `NotificationsService`.

## Concurrency and Reliability Considerations
Redis Pub/Sub is ephemeral (fire-and-forget); durable commands always travel via PostgreSQL Outbox -> BullMQ, and Socket.IO clients fetch REST snapshots on reconnect.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Crash-safe + horizontal WebSocket fan-out.
- **Disadvantages**: Eventual consistency (~500ms outbox poll delay).
- **Alternatives**: NestJS `EventEmitter2` alone (rejected—lost on crash and single-process only).

## Automated Tests
- [queues.spec.ts](../../apps/worker/test/queues.spec.ts) and [concurrency.spec.ts](../../tests/concurrency/concurrency.spec.ts).

## Common Mistakes
- Relying on Redis Pub/Sub without PostgreSQL Outbox for critical state deadlines.

## Interview and Viva Questions
- *How does this differ from an in-process Observer?* Events cross process boundaries through PostgreSQL and Redis so multiple API and worker replicas stay synchronized.

