# Failure Handling & Recovery Specification

| Failure Mode | Authoritative Behavior | Recovery Path |
| --- | --- | --- |
| **PostgreSQL Unavailable** | Reject SOS (`503 Service Unavailable`, `retryable: true`). Never allocate via Redis alone. | Client displays unacknowledged state, retry CTA, and simulated dispatcher phone fallback. |
| **Redis Unavailable** | Preserve PostgreSQL correctness; bypass Redis GEO/cache using bounded Postgres spatial/status fallback. | Requeue/replay pending `OutboxEvent` rows when Redis recovers. |
| **API Crash After DB Commit** | Committed state, `AuditEvent`, and `OutboxEvent` remain durable in PostgreSQL. | `apps/worker` outbox publisher sweeps pending rows; client retries with same idempotency key return original emergency. |
| **Worker Crash Mid-Job** | Job claim expires or BullMQ stalls/retries; consumers check `ProcessedEvent` + current DB state/version. | Abandoned outbox claims recovered after lease timeout (`claimExpiresAt < NOW()`); periodic recovery scan catches missed reservation/hospital expirations. |
| **WebSocket Disconnect** | Clients mark live feed degraded/disconnected; reconnect with exponential backoff. | On reconnect, client fetches authoritative REST snapshot and reconciles subsequent WS events by `version`. |
| **OSRM Routing Outage** | Bounded HTTP timeout + circuit breaker (`CLOSED -> OPEN -> HALF_OPEN`). | Haversine distance fallback with `etaApproximate: true` flag clearly shown in UI. |
| **Notification Provider Outage** | Never blocks emergency creation or dispatch. | BullMQ bounded retries + logical notification IDs + fallback channels (in-app/simulated phone log). |
| **No Ambulance Available** | Emergency stays `QUEUED` with `noAmbulanceAvailable = true` and `escalationRequired = true`. | Periodic queue sweep retries when ambulances become `AVAILABLE`; dispatcher can manually allocate. |
| **Hospital Ack Overdue** | Escalate (`hospitalAckOverdue = true`); never auto-confirm. | Dispatcher/crew coordinates or initiates reroute without dropping active commitment until resolved. |

