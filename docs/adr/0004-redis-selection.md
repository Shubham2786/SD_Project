# ADR-0004: Redis Selection for GEO, Caching, Pub/Sub, and Queues

## Status
Accepted

## Context
The system processes ~100 GPS updates/sec across 500 ambulances, needs fast nearby-ambulance discovery, broadcasts live events across multiple API instances, and schedules background timeouts.

## Problem
Writing every 5-second GPS tick synchronously to PostgreSQL and polling PostgreSQL for live WebSocket fan-out would bottleneck the primary database.

## Alternatives Considered
1. **PostgreSQL + PostGIS only**: High write load for ephemeral GPS positions; `LISTEN/NOTIFY` lacks Redis GEO and BullMQ ergonomics.
2. **In-memory Node.js Maps**: Breaks immediately across >1 API replica.
3. **Redis 7**: Dedicated `redis-cache` (GEO, latest GPS hash, Socket.IO adapter, cache-aside) and `redis-queue` (`noeviction` for BullMQ).

## Selected Approach
Redis 7 with role-separated cache (`redis-cache`) and queue (`redis-queue`) roles.

## Reasons
- `GEOADD` / `GEOSEARCH` discover candidate ambulances in sub-millisecond time.
- Redis Pub/Sub backs `@socket.io/redis-adapter` for horizontal API scaling.
- Isolating queue Redis with `noeviction` prevents cache eviction from corrupting BullMQ jobs.

## Benefits & Drawbacks
- **Benefits**: Sub-millisecond spatial hints, stateless API replicas, decoupled live telemetry.
- **Drawbacks**: Redis is not durable primary truth; requires PostgreSQL fallback when Redis is unavailable.

## Consequences & Implementation References
- `apps/api/src/modules/tracking/`, `dispatch/`, and `infrastructure/docker/` compose definitions.

## Reconsideration Conditions
Reconsider Redis Cluster if single-node Redis memory or network bandwidth saturates at tens of thousands of concurrent ambulances.

