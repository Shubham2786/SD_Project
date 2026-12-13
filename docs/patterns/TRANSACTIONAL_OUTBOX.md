# Transactional Outbox & Idempotent Consumer Patterns

## Definition
- **Transactional Outbox**: Persists domain events in a database outbox table within the same ACID transaction as the business entity mutation.
- **Idempotent Consumer**: Ensures at-least-once event/job deliveries produce each side effect at most once.

## Problem in Our Project
If an API server commits an `Emergency` or `AmbulanceAssignment` to PostgreSQL and crashes before enqueueing a BullMQ timeout job, the 30-second reservation expiry timer would be silently lost. Conversely, publishing to BullMQ before DB commit emits phantom events on rollback.

## Why This Pattern Was Selected
Eliminates the distributed dual-write problem between PostgreSQL and Redis/BullMQ without requiring Two-Phase Commit (2PC).

## Participating Components
- `OutboxService` (`outbox_events` table)
- `OutboxPublisher` (`FOR UPDATE SKIP LOCKED`, `claim_expires_at` lease recovery)
- `WorkerDomainProcessor.markEventProcessedOrSkip` (`processed_events` unique `(consumer_name, event_id)`)

## Source Files
- [outbox.module.ts](../../apps/api/src/modules/outbox/outbox.module.ts)
- [outbox-publisher.ts](../../apps/worker/src/outbox-publisher.ts)
- [dispatch-processor.ts](../../apps/worker/src/dispatch-processor.ts)

## UML Diagram
```mermaid
flowchart LR
    TX["PostgreSQL TX: Emergency + Audit + OutboxEvent"] --> Claim["Worker Claim (SKIP LOCKED)"]
    Claim --> BullMQ["BullMQ Job (deterministic jobId)"]
    BullMQ --> Consumer["Idempotent Consumer (ProcessedEvent + Guarded SQL)"]
```

## Actual Implementation Code
From [outbox-publisher.ts](../../apps/worker/src/outbox-publisher.ts):
```sql
UPDATE outbox_events
SET status = 'CLAIMED', claimed_by = $1, claim_expires_at = NOW() + INTERVAL '30 seconds', attempts = attempts + 1
WHERE id IN (
  SELECT id FROM outbox_events
  WHERE (status = 'PENDING' OR (status = 'CLAIMED' AND claim_expires_at < NOW()))
    AND available_at <= NOW()
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 50
)
RETURNING ...
```

## Step-by-Step Code Explanation
1. `OutboxService.enqueueInTx` inserts `PENDING` rows inside the caller's `PrismaTx`.
2. Multiple `apps/worker` replicas race safely using `FOR UPDATE SKIP LOCKED`; crashed workers' leases expire after 30s (`claim_expires_at < NOW()`).
3. Consumers record `(consumerName, eventId)` in `processed_events` and re-verify authoritative entity state/generation.

## Runtime Execution Flow
Mutation TX commits -> Worker claims -> Enqueues BullMQ -> Marks `PUBLISHED` -> Consumer verifies `ProcessedEvent` & `version`.

## Related Design Principles
- **Reliability & Fault Tolerance**: At-least-once delivery + idempotent processing.

## Concurrency and Reliability Considerations
`SKIP LOCKED` prevents worker replicas from blocking each other or double-claiming the same outbox batch.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Zero lost acknowledged events, crash recovery, horizontal worker scaling.
- **Disadvantages**: ~500ms polling latency (replaceable by CDC/Debezium if sub-10ms is ever needed).
- **Alternatives**: Direct BullMQ `.add()` in HTTP controller (unsafe on crash after DB commit).

## Automated Tests
- [concurrency.spec.ts](../../tests/concurrency/concurrency.spec.ts) (Scenario 8: `ProcessedEvent` idempotency).

## Common Mistakes
- Assuming BullMQ `jobId` deduplication alone guarantees correctness after job retention cleanup.

## Interview and Viva Questions
- *What happens if a worker claims an outbox row and immediately crashes (SIGKILL)?* The 30s `claim_expires_at` lease expires, and another worker replica reclaims and publishes it safely.
