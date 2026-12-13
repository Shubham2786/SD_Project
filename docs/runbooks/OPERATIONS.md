# Operational Runbooks

## 1. PostgreSQL Unreachable / Readiness Probe Failing
- **Symptom**: `GET /api/v1/health/ready` returns `503`, `checks.postgres = "down"`.
- **Impact**: SOS submissions fail fast with `503` retryable error; Redis alone will never allocate ambulances.
- **Diagnosis**: Check `docker compose ps postgres` and `DATABASE_URL` connection pool saturation (`SELECT count(*) FROM pg_stat_activity`).
- **Recovery**: Restore PostgreSQL container/connectivity; API readiness recovers automatically. Pending client SOS retries with the same `idempotencyKey` are safe.

## 2. Redis Cache or Queue Outage
- **Symptom**: `checks.redisCache = "down"` or `checks.redisQueue = "down"`.
- **Impact**: Live GPS pub/sub and Redis GEO degrade to bounded PostgreSQL fallback; BullMQ delayed timers pause until queue Redis recovers.
- **Recovery**: Restart `redis-cache` / `redis-queue`. On recovery, `apps/worker` sweeps pending `OutboxEvent` rows and runs the expired-reservation recovery scan to process missed deadlines.

## 3. Outbox Backlog Growing (`sa_outbox_backlog_count` rising)
- **Diagnosis**: Check `apps/worker` logs and `SELECT status, count(*) FROM outbox_events GROUP BY status`.
- **Recovery**: Verify `apps/worker` is running and `redis-queue` is reachable. Stale `CLAIMED` rows automatically become reclaimable after `claim_expires_at` passes.

## 4. Deadlock Retries Exhausted (`sa_db_deadlock_retries_total`)
- **Diagnosis**: Inspect PostgreSQL logs for `40P01` and verify all multi-table transactions follow the global lock order (`CONCURRENCY.md`).

