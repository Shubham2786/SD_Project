# Anti-Patterns Actively Avoided

| Anti-Pattern | How Avoided in This Codebase |
| --- | --- |
| **Fat Controllers / God Objects** | Controllers only parse Zod/DTOs and call domain-scoped services (`EmergenciesService`, `DispatchService`, `TripsService`). |
| **Network I/O Inside DB Transactions** | OSRM ETA lookup (`ResilientRoutingProxy`) runs in Stage 1 *before* `executeInTransaction` begins. |
| **Redis-Only Distributed Lock Allocation** | Redis GEO is only a Stage 1 hint; PostgreSQL partial unique indexes + atomic conditional `UPDATE` are authoritative. |
| **Duplicated Business Logic in Next.js** | `apps/web` has zero Route Handlers or Server Actions mutating domain tables; all logic lives in `apps/api`. |
| **Magic Numbers & Unvalidated Config** | `packages/config` validates `ACCEPTANCE_WINDOW_SECONDS`, `GPS_STALE_THRESHOLD_SECONDS`, etc. at startup via Zod. |
| **Generic Status-Overwrite Endpoints** | No `PATCH /emergencies/:id { status }` exists; every transition uses an explicit workflow endpoint + `expectedVersion`. |
| **Swallowed Exceptions** | `GlobalExceptionFilter` logs unhandled errors with correlation IDs and maps domain conflicts to structured `ApiErrorResponse`. |
| **Unbounded Queries** | All list endpoints (`emergencies`, `ambulances`, `audit`, `users`, `notifications`) enforce `page` / `pageSize` bounds. |

