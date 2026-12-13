# Concurrency Concepts & Safe vs Unsafe Allocation

- **Node.js Event Loop & Concurrent Requests**: Node runs JS on a single main thread with non-blocking async I/O. Two `await`ing HTTP requests interleave across I/O boundaries—meaning `if (ambulance.status === 'AVAILABLE')` followed by `await update(...)` is a classic **TOCTOU (Time-of-Check to Time-of-Use) race condition**.

## Educational Example (Intentionally Unsafe — NOT Used in Production)
```ts
// UNSAFE EDUCATIONAL EXAMPLE — DO NOT USE
const amb = await prisma.ambulance.findFirst({ where: { status: 'AVAILABLE' } });
// Another concurrent SOS request can read the exact same AVAILABLE row right here!
await prisma.ambulance.update({ where: { id: amb.id }, data: { status: 'RESERVED' } });
```

## Safe Implemented Logic ([dispatch.service.ts](../../apps/api/src/modules/dispatch/dispatch.service.ts))
```ts
const reservedRows = await tx.$queryRaw<Array<{ id: string; version: number }>>`
  UPDATE ambulances
  SET status = 'RESERVED', version = version + 1, updated_at = NOW()
  WHERE id = ${ambulanceId}::uuid AND status = 'AVAILABLE'
  RETURNING id, version
`;
```
Backed by PostgreSQL partial unique index `uq_active_assignment_per_ambulance`, only **one** concurrent transaction can ever reserve the row.

