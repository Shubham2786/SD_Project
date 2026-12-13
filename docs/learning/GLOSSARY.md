# Technical Glossary

- **At-Least-Once Delivery**: Delivery guarantee where messages may be delivered multiple times on retries, requiring idempotent consumers.
- **Bulkhead Pattern**: Isolating workloads (critical dispatch vs notifications, cache Redis vs queue Redis) so failure or saturation in one does not sink the other.
- **Circuit Breaker**: Proxy state machine (`CLOSED`, `OPEN`, `HALF_OPEN`) that fails fast when an external service (e.g., OSRM) repeatedly errors.
- **Deadlock (`40P01`)**: Circular lock wait between two database transactions; prevented by global lock ordering and handled via full-transaction retry.
- **Idempotency Key**: Client-supplied token paired with `(actorId, operation, payloadHash)` so safe retries return the original result without duplicate creation.
- **Optimistic Concurrency Control (OCC)**: Detecting concurrent edits via a monotonically increasing `version` column rather than holding long locks.
- **Partial Unique Index**: PostgreSQL unique index restricted by a `WHERE` predicate (e.g., only active assignments).
- **Transactional Outbox**: Storing domain events in PostgreSQL inside the business transaction so state and event commit atomically.
- **Unit of Work**: Coordinating all mutations for one use case inside a single database transaction context (`tx`).

