# Distributed Systems Concepts

- **Stateless API Replicas**: `apps/api` holds zero workflow state in memory; any replica behind Nginx (`least_conn`) can serve any REST request.
- **Socket.IO Redis Adapter**: `RedisIoAdapter` synchronizes room emits across API instances via Redis Pub/Sub.
- **Transactional Outbox + At-Least-Once Delivery**: We never assume exactly-once network delivery. `OutboxEvent` guarantees events aren't lost on crash; `ProcessedEvent` + guarded `UPDATE ... WHERE` ensure idempotent handling on retries.
- **Strong vs Eventual Consistency**:
  - **Strong Consistency (ACID)**: SOS creation, ambulance reservation, driver acceptance, hospital bed reservation, handover closure.
  - **Eventual Consistency**: Redis GEO hints, live map WebSocket pushes, notification delivery, outbox propagation (~500ms).
- **Backpressure & Bulkheads**: Separate `redis-cache` (`allkeys-lru`) and `redis-queue` (`noeviction`) instances plus isolated BullMQ queues prevent telemetry or notification floods from stalling dispatch.

