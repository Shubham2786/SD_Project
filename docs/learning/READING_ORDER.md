# Recommended Source Code Reading Order

Follow this 6-step path to understand the codebase cleanly from pure domain invariants up to distributed UI & load tests:

1. **Contracts & Pure Domain (`packages/`)**
   - [packages/types/src/index.ts](../../packages/types/src/index.ts)
   - [packages/domain/src/state-machines/emergency-state-machine.ts](../../packages/domain/src/state-machines/emergency-state-machine.ts)
   - [packages/domain/src/eligibility/ambulance-eligibility.ts](../../packages/domain/src/eligibility/ambulance-eligibility.ts)
   - [packages/domain/src/strategies/ambulance-ranking.strategy.ts](../../packages/domain/src/strategies/ambulance-ranking.strategy.ts)
2. **Persistence & Locking (`packages/database/`)**
   - [packages/database/prisma/schema.prisma](../../packages/database/prisma/schema.prisma)
   - [packages/database/prisma/constraints.sql](../../packages/database/prisma/constraints.sql)
   - [packages/database/src/transaction.ts](../../packages/database/src/transaction.ts)
3. **Security & Core SOS (`apps/api/src/modules/`)**
   - [authorization.module.ts](../../apps/api/src/modules/authorization/authorization.module.ts)
   - [auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts)
   - [emergencies.service.ts](../../apps/api/src/modules/emergencies/emergencies.service.ts)
4. **Concurrency-Critical Coordination**
   - [dispatch.service.ts](../../apps/api/src/modules/dispatch/dispatch.service.ts)
   - [hospital-reservations.module.ts](../../apps/api/src/modules/hospital-reservations/hospital-reservations.module.ts)
   - [trips.module.ts](../../apps/api/src/modules/trips/trips.module.ts)
5. **Real-Time Tracking & Async Workers**
   - [ambulances.module.ts](../../apps/api/src/modules/ambulances/ambulances.module.ts)
   - [tracking.module.ts](../../apps/api/src/modules/tracking/tracking.module.ts)
   - [outbox-publisher.ts](../../apps/worker/src/outbox-publisher.ts)
   - [dispatch-processor.ts](../../apps/worker/src/dispatch-processor.ts)
6. **Frontends & Concurrency Verification**
   - [apps/web/src/app/dispatcher/page.tsx](../../apps/web/src/app/dispatcher/page.tsx)
   - [apps/mobile/app/crew.tsx](../../apps/mobile/app/crew.tsx)
   - [tests/concurrency/concurrency.spec.ts](../../tests/concurrency/concurrency.spec.ts)

