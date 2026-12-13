# Test Report — Smart Ambulance & Emergency Response System

**Branch:** `feat-hci-alignment-completion`
**Target Platform:** Windows (Docker Desktop PostgreSQL `5433`, Redis Cache `6379`, Redis Queue `6380`, Node.js workspace CLIs)

## 1. Test Environment & Methodology

- **Database:** Real PostgreSQL (`sa_postgres`) accessed via Prisma and raw SQL lock/constraint transactions.
- **Cache & Queues:** Real Redis cache (`sa_redis_cache`) and BullMQ queue (`sa_redis_queue`).
- **API & Worker:** NestJS API (`apps/api`) and BullMQ Outbox/Dispatch Worker (`apps/worker`). During automated integration/concurrency suites (`tests/concurrency`), the standalone worker daemon was paused so deterministic test-scoped `WorkerDomainProcessor` instances do not race with background polling on `outbox_events`, and restarted afterward for Playwright E2E.
- **Web E2E:** Next.js 14 built production bundle (`apps/web`) tested against live API (`:4000`) and Worker daemons via Playwright Chromium at `320px`, `768px`, and `1440px` viewports.
- **Note on Mobile Runtime:** React Native / Expo app (`apps/mobile`) was verified via strict TypeScript type-checking (`tsc --noEmit`). Live Android/iOS emulator/device execution was not run in this environment.

## 2. TypeScript Compilation Verification

Command:
```powershell
packages\domain\node_modules\.bin\tsc.CMD -p packages/domain/tsconfig.json --noEmit
apps\api\node_modules\.bin\tsc.CMD -p apps/api/tsconfig.json --noEmit
apps\worker\node_modules\.bin\tsc.CMD -p apps/worker/tsconfig.json --noEmit
apps\web\node_modules\.bin\tsc.CMD -p apps/web/tsconfig.json --noEmit
apps\mobile\node_modules\.bin\tsc.CMD -p apps/mobile/tsconfig.json --noEmit
```
Result: **Passed (`exit 0`, 21s)** across all five workspaces with zero errors.

## 3. Unit Test Suites (`Jest`)

Commands:
```powershell
packages\domain\node_modules\.bin\jest.CMD --config packages/domain/jest.config.js --runInBand
apps\api\node_modules\.bin\jest.CMD --config apps/api/jest.config.js --runInBand
apps\worker\node_modules\.bin\jest.CMD --config apps/worker/jest.config.js --runInBand
```

| Workspace | Command / Config | Suites | Tests | Time | Result |
| --- | --- | --- | --- | --- | --- |
| `packages/domain` | `packages/domain/jest.config.js` | `1/1` (`domain.spec.ts`) | `10/10` | `4.384s` | Passed |
| `apps/api` | `apps/api/jest.config.js` | `4/4` (`otp-and-revocation.spec.ts`, `health.spec.ts`, `integrations.spec.ts`, `auth-policy.spec.ts`) | `8/8` | `16.999s` | Passed |
| `apps/worker` | `apps/worker/jest.config.js` | `1/1` (`queues.spec.ts`) | `1/1` | `3.589s` | Passed |

## 4. Real PostgreSQL & Redis Integration / Concurrency Suites

Command (`BypassSandbox: true`, worker daemon stopped):
```powershell
$env:RUN_INTEGRATION_TESTS="true"; apps\api\node_modules\.bin\jest.CMD --config tests/concurrency/jest.config.js --runInBand
```
Result: **`3/3` suites, `16/16` tests passed in `25.711s`** (`api-workflow.spec.ts` `16.241s`, `concurrency.spec.ts` `6.125s`, `failure-recovery.spec.ts`).

Covered scenarios:
1. 100 concurrent SOS requests competing for 1 ambulance (exact single active assignment).
2. Concurrent duplicate SOS idempotency keys (`409` on payload mismatch, single emergency on replay).
3. Driver acceptance racing with reservation expiration and stale job generation checks.
4. Cancellation before vs after driver acceptance and tracking token revocation returning `404` on `GET /api/v1/public/tracking/:token`.
5. Dispatcher override (`FORCE_CANCEL`, `FORCE_HANDOVER_CLOSURE`, `CLOSE_PATIENT_NOT_FOUND`, `CLOSE_UNFULFILLED`).
6. Concurrent hospital reservations competing for the last remaining bed.
7. Stale GPS sequence/session rejection.
8. Worker crash/restart idempotent recovery and abandoned outbox claim recovery + Redis GEO fallback to PostgreSQL candidate discovery.
9. Phone OTP challenge generation, resend cooldown, attempt limit lock, and session issuance (`otp-and-revocation.spec.ts`).
10. Read-only audit filtering (`GET /api/v1/audit?emergencyId=...&outcome=UNFULFILLED`).

## 5. Browser End-to-End & Responsive Accessibility (`Playwright`)

Command (`BypassSandbox: true`, live API `:4000`, Next.js `:3000`, and Worker daemon running):
```powershell
node_modules\.bin\playwright.CMD test --config tests/e2e/playwright.config.ts
```
Result: **`1/1` Playwright E2E spec passed in `19.8s`** (`workflow.spec.ts` test execution `16.5s`).

Verified assertions:
- Home navigation, Language switcher (`EN`/`HI`/`MR`), Light/Dark theme persistence.
- Dispatcher WebSocket connection and simulation burst.
- Caller `/sos` missing-location block, 5-second countdown cancellation, and 5-second countdown commit with durable server acknowledgment.
- Family tracking link (`/track/[token]`) privacy constraints.
- Crew (`/crew`) and Hospital (`/hospital`) lifecycle transitions and controls.
- Zero horizontal overflow across `320px`, `768px`, and `1440px` viewports, zero uncaught page errors, and zero HTTP `5xx` responses.

## 6. Documentation Verification

Commands:
```powershell
node_modules\.bin\tsx.CMD scripts/docs/generate-file-index.ts
node_modules\.bin\tsx.CMD scripts/docs/generate-file-index.ts --verify
```
Result: **Passed (`exit 0`)**, verified **142 files** in `docs/learning/GENERATED_INVENTORY.md`.
