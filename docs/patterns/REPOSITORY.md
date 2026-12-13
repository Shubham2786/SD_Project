# Unit of Work & Persistence Boundary (Repository) Pattern

## Definition
Coordinates multiple database mutations inside one atomic transaction (`Unit of Work`) while encapsulating domain-specific locking and conditional SQL behind clean persistence boundaries.

## Problem in Our Project
Critical workflows mutate 3–6 tables (`Emergency`, `Ambulance`, `AmbulanceAssignment`, `HospitalCapacity`, `AuditEvent`, `OutboxEvent`) and require strict global lock ordering, `lock_timeout`, and full-transaction deadlock retries (`40P01`, `40001`).

## Why This Pattern Was Selected
Per our architectural guidelines, we use Prisma directly for simple reads and encapsulate complex transaction coordination, global lock ordering, and bounded deadlock retries in `packages/database/src/transaction.ts`, avoiding bloated generic CRUD repository wrappers (YAGNI).

## Participating Components
- `executeInTransaction(prisma, work, options)` (Unit of Work with timeouts & full-TX retry)
- `lockRowsInOrder(tx, table, ids)` (Global Lock Order helper)
- `PrismaService` & domain services passing `tx` explicitly

## Source Files
- [transaction.ts](../../packages/database/src/transaction.ts)
- [persistence.module.ts](../../apps/api/src/modules/database/persistence.module.ts)
- [dispatch.service.ts](../../apps/api/src/modules/dispatch/dispatch.service.ts)

## UML Diagram
```mermaid
sequenceDiagram
    participant S as Application Service
    participant UoW as executeInTransaction
    participant PG as PostgreSQL
    S->>UoW: work(tx)
    UoW->>PG: BEGIN + SET LOCAL lock_timeout/statement_timeout
    UoW->>PG: lockRowsInOrder (Emergency -> Ambulance -> Assignment)
    alt SQLSTATE 40P01 or 40001
        PG-->>UoW: Deadlock / Serialization Error
        UoW->>UoW: Exponential backoff + jitter, retry full work(tx)
    else Success
        UoW->>PG: COMMIT
    end
```

## Actual Implementation Code
From [transaction.ts](../../packages/database/src/transaction.ts):
```ts
export async function lockRowsInOrder(
  tx: PrismaTx,
  table: 'emergencies' | 'ambulances' | 'ambulance_assignments' | 'trips' | 'hospital_capacities' | 'hospital_reservations',
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const sortedUniqueIds = [...new Set(ids)].sort((a, b) => a.localeCompare(b));
  await tx.$executeRawUnsafe(
    `SELECT id FROM ${table} WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE`,
    sortedUniqueIds,
  );
}
```

## Step-by-Step Code Explanation
1. `executeInTransaction` sets `lock_timeout = '3000ms'` and `statement_timeout = '5000ms'` inside each attempt.
2. `lockRowsInOrder` deduplicates and sorts UUIDs ascending before acquiring `FOR UPDATE` locks.
3. On `40P01` or `40001`, the **entire** `work(tx)` callback is retried with exponential backoff + jitter up to `maxAttempts`.

## Runtime Execution Flow
Service -> `executeInTransaction(this.prisma, async (tx) => ...)` -> `lockRowsInOrder(tx, ...)` -> `AuditService.recordInTx(tx, ...)` -> `OutboxService.enqueueInTx(tx, ...)`.

## Related Design Principles
- **YAGNI & KISS**: Avoided redundant generic `BaseRepository<T>` wrappers over Prisma.

## Concurrency and Reliability Considerations
Every participating operation inside `work(tx)` **must** use `tx`, never `this.prisma`, or it executes outside the transaction boundary.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Consistent deadlock prevention and bounded retries across all modules.
- **Disadvantages**: Requires developer discipline to pass `tx` consistently.
- **Alternatives**: Uncoordinated `prisma.$transaction` calls without lock ordering or deadlock retry.

## Automated Tests
- [concurrency.spec.ts](../../tests/concurrency/concurrency.spec.ts) (Scenario 11: simulated `40P01` deadlock retry).

## Common Mistakes
- Retrying a single SQL query inside a failed PostgreSQL transaction instead of retrying the entire transaction.

## Interview and Viva Questions
- *Why must you retry the entire transaction on `40P01`?* PostgreSQL automatically aborts the whole transaction on deadlock; subsequent statements in the aborted transaction fail with `25P02`.

