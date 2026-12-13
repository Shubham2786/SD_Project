# ADR-0013: Horizontal Scaling Architecture

## Status
Accepted

## Context
The prototype targets 1,000 concurrent WebSocket clients, 500 ambulances (~100 GPS updates/sec), and multi-instance API/worker scaling experiments.

## Problem
How do multiple `apps/api` and `apps/worker` containers run concurrently without split-brain state, dropped WebSockets, or duplicate job execution?

## Alternatives Considered
1. **Single vertical Node.js instance**: Single point of failure; cannot demonstrate horizontal scaling.
2. **Stateless API Replicas + Worker Replicas + Nginx + Redis Adapter + PostgreSQL**: Full horizontal scale-out inside Docker Compose.

## Selected Approach
Stateless `apps/api` replicas behind Nginx (`least_conn` + WebSocket upgrade), `apps/worker` replicas using `SKIP LOCKED` and BullMQ, and `@socket.io/redis-adapter`.

## Reasons
- Demonstrates real distributed systems coordination (connection pooling, Redis adapter, distributed locking, idempotency) with reproducible Docker Compose commands.

## Benefits & Drawbacks
- **Benefits**: Eliminates single-process state, verifies concurrency safety across OS processes.
- **Drawbacks**: Requires bounded DB pool sizing (`connection_limit`) across replicas so Postgres connections are not exhausted.

## Consequences & Implementation References
- `infrastructure/nginx/nginx.conf`, `docker-compose.yml`.

## Reconsideration Conditions
Move to Kubernetes orchestration when multi-host node scheduling and auto-scaling are needed (future work).

