# ADR-0014: Real-Time Communication via Socket.IO

## Status
Accepted

## Context
Patients, crew, dispatchers, hospital staff, and family links need sub-second updates on ambulance locations and emergency state changes.

## Problem
HTTP polling wastes bandwidth and adds latency, while raw WebSockets lack automatic rooms, heartbeats, reconnection backoff, and multi-replica Redis adapters.

## Alternatives Considered
1. **Short/Long HTTP Polling**: High request overhead at 1,000 clients.
2. **Server-Sent Events (SSE)**: Unidirectional only; weaker cross-client ergonomics for bidirectional room management.
3. **Socket.IO (WebSocket-first transport + `@socket.io/redis-adapter`)**: Authenticated room subscriptions, heartbeats, and snapshot reconciliation.

## Selected Approach
Socket.IO configured with WebSocket transport (`transports: ['websocket']` by default to avoid sticky-session HTTP long-polling pitfalls across replicas, with explicit Nginx fallback notes), server-authorized scoped rooms, and versioned snapshot reconciliation.

## Reasons
- Explicitly avoids sticky-session fragility during horizontal scaling while supporting room-scoped RBAC.
- Reconnect reconciliation fetches REST snapshots to guarantee eventual consistency even if a WS frame is missed.

## Benefits & Drawbacks
- **Benefits**: Built-in rooms, clean React/React Native client support, multi-replica broadcast via Redis.
- **Drawbacks**: WebSocket-only transport requires environments permitting WS upgrades (documented limitation; polling can be re-enabled with Nginx `ip_hash`).

## Consequences & Implementation References
- `apps/api/src/modules/tracking/tracking.gateway.ts`.

## Reconsideration Conditions
Enable `ip_hash` + HTTP long-polling fallback in Nginx if enterprise proxies block WebSocket upgrades.

