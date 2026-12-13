# Baseline Audit Report

**Audit Date**: 2026-12-13  
**Repository**: `https://github.com/Shubham2786/SD_Project.git`  
**Base Commit**: `45cb923` (`main`, clean working tree prior to baseline changes)  
**Working Feature Branch**: `feat-hci-alignment-completion`  
**Package Manager / Monorepo**: `pnpm@9.15.0` + `turbo@2.3.3`

---

## 1. Environment & Running Infrastructure

- **Docker Containers Observed**:
  - `sa_postgres` (`postgres:16-alpine`) — Healthy, host port `5433 -> 5432`
  - `sa_redis_cache` (`redis:7-alpine`) — Healthy, host port `6379 -> 6379`
  - `sa_redis_queue` (`redis:7-alpine`, `noeviction`) — Healthy, host port `6380 -> 6379`
- **Source Documents Inspected**:
  - `Smart_Ambulance_UML_Diagrams.pdf` (17 diagrams — available as conversation artifact `media_1797148600648_ed69863f.pdf`).
  - **Missing from workspace**: `System_Design__Final Approved-V4.pdf`, `Smart_Health_ERS_A3-Final (1).pdf`, `Smart_Health_ERS_SRS_UML (1).pdf`, `A1-Smart-Health-ERS (1).pdf`, `Group 6 Smart Ambulance Reference.pdf`, `Usability Design & HCI-Based Interface.pdf`. Requirements for those specs are traced from the explicit project specification and reconciled with `Smart_Ambulance_UML_Diagrams.pdf`.

---

## 2. Baseline Verification Results (Pre-Edit)

| Check | Scope | Command Executed | Result |
| --- | --- | --- | --- |
| Docs Inventory | All 128 source & config files | `node_modules\.bin\tsx.CMD scripts/docs/generate-file-index.ts --verify` | Passed (`128 files verified`) |
| TypeScript Check | All 10 workspaces (`types`, `contracts`, `validation`, `config`, `database`, `domain`, `api`, `worker`, `web`, `mobile`) | `node_modules\.bin\tsc.CMD -p <pkg>/tsconfig.json --noEmit` | Passed (`0` errors across all 10 workspaces) |
| Unit Tests (`api`) | `integrations.spec.ts`, `auth-policy.spec.ts`, `health.spec.ts` | `apps/api/node_modules/.bin/jest.CMD --config apps/api/jest.config.js` | Passed (`3/3` suites, `6/6` tests) |
| Unit Tests (`domain`) | `packages/domain/test/domain.spec.ts` | `packages/domain/node_modules/.bin/jest.CMD --config packages/domain/jest.config.js` | Passed (`1/1` suite, `9/9` tests) |
| Unit Tests (`worker`) | `apps/worker/test/queues.spec.ts` | `apps/worker/node_modules/.bin/jest.CMD --config apps/worker/jest.config.js` | Passed (`1/1` suite, `1/1` test) |
| Builds (`packages`, `api`, `worker`) | All shared libraries + backend + worker | `node_modules\.bin\tsc.CMD -p <pkg>/tsconfig.json` | Passed (exit code `0`) |
| Web Build | Next.js 15.1.3 App Router (`apps/web`) | `apps/web/node_modules/.bin/next.CMD build apps/web` | Passed (`11/11` routes compiled & traced) |
| Real-DB Concurrency & Recovery (`RUN_INTEGRATION_TESTS=true`) | `concurrency.spec.ts`, `failure-recovery.spec.ts`, `api-workflow.spec.ts` | `apps/api/node_modules/.bin/jest.CMD --config tests/concurrency/jest.config.js --runInBand` | `14/15` passed; `concurrency.spec.ts` & `failure-recovery.spec.ts` PASS; **`api-workflow.spec.ts` FAIL (pre-existing)**: returned `NO_SUITABLE_HOSPITAL` because hospital `lastUpdatedAt` exceeded `HOSPITAL_CAPACITY_MAX_AGE_SECONDS` (30m) since container start (`sa_postgres` up 3+ hours) |

> **Pre-existing sandbox note**: Running `tsc -p tsconfig.base.json --noEmit` directly fails because root `tsconfig.base.json` is an inheritance base without `include` and picks up Jest test globals from `tests/concurrency/`. Per-workspace `tsconfig.json` checks pass cleanly. Inside the OS sandbox, global `pnpm`/`turbo` binaries cannot open user-home SQLite/AppData files (`~/.npmrc` / `AppData\Roaming\turborepo`); workspace binaries run cleanly directly or with `pnpm` outside sandbox.

---

## 3. Preserved Architectural Mechanisms

All existing architectural safeguards were verified in source and MUST remain intact:

1. **NestJS Modular Monolith** (`apps/api/src/modules/*`) cleanly separated from `apps/web` (Next.js App Router) and `apps/mobile` (Expo Router).
2. **PostgreSQL Authoritative Store + Partial Unique Indexes & `CHECK` Constraints** (`packages/database/prisma/constraints.sql`): at most one active assignment per ambulance/emergency, one active crew assignment per user, one active hospital reservation per emergency, non-negative bounded capacities, coordinate bounds.
3. **Strict Global Lock Order & Deadlock Retries** (`packages/database/src/index.ts`): `Emergency -> Ambulance -> Assignment/Trip -> HospitalCapacity -> HospitalReservation -> append-only tables`.
4. **Transactional Outbox + BullMQ Worker** (`OutboxService`, `OutboxPublisher` with `FOR UPDATE SKIP LOCKED`, `ProcessedEvent` idempotency, periodic `runRecoveryScan`).
5. **Security Controls**: Argon2id password hashing, JWT access tokens, rotating refresh sessions with reuse detection, HttpOnly cookies + CSRF double-submit check, RBAC + IDOR `AuthorizationPolicyService`, hashed SHA-256 `TrackingToken`s.

---

## 4. Identified Baseline Gaps & Targets for Improvement

1. **C-01 / UI-01 Multilingual Support & Design Tokens**: No Hindi (`hi`) or Marathi (`mr`) i18n, no dark mode toggle, inconsistent ad-hoc Tailwind classes instead of standardized Healthcare Design System tokens and shared primitives.
2. **C-02 Phone OTP Auth**: Only email/password authentication exists; phone OTP registration/login, resend cooldown, attempt limit, and emergency contact onboarding need additive implementation.
3. **C-04 / C-05 SOS Correctness & Countdown**: Web `/sos` and Mobile `patient.tsx` currently default to `EmergencyCategory.CARDIAC`, prefill static demo coordinates (`12.9716, 77.5946` / `"MG Road Metro Station"`), lack an interactive map pin editor on `/sos`, lack a 5-second accessible cancellation countdown, and Mobile resets `idempotencyKey` on every tap instead of preserving it across retries.
4. **C-06 / C-07 Caller Live Tracking & Cancellation**: Web `/sos` relies on 5s polling without Socket.IO integration, lacks a dedicated Home / Track / Profile layout, and uses instant cancel without confirmation dialog or explicit `"Cancellation requested. Waiting for dispatcher confirmation."` UX.
5. **F-01 Tracking Token Terminal Revocation**: `completeTrip` revokes active `TrackingToken` rows, whereas cancellation (`requestCancellation` and `dispatcherOverride` `FORCE_CANCEL` / `RESOLVE_DUPLICATE`) does not revoke active tracking tokens, and `getPublicTrackingView` does not explicitly block terminal emergencies.
6. **D-01 – D-05 Driver / Crew Gaps**: Mobile `crew.tsx` lacks availability toggle, 30s server-expiry countdown timer, caller contact tap-to-call, patient observation form, `Patient Not Found` workflow, vehicle breakdown report (`OUT_OF_SERVICE`), alternative hospital change, and offline GPS packet buffering; Web has no `/crew` view for Crew role users.
7. **W-01 – W-04 Dispatcher Gaps**: Web `/dispatcher` lacks hospital capacity summary, request detail lifecycle timeline, dispatcher-initiated hospital change, phone-call SOS entry form (`LocationSource.DISPATCHER_CALL`), `CLOSE_PATIENT_NOT_FOUND` / `CLOSE_UNFULFILLED` closures, empty-reason guard on overrides (currently substitutes `'Dispatcher manual allocation'` or passes empty strings), and extended audit filters (`actor`, `action`, `dateFrom`/`dateTo`, `outcome`).
8. **H-01 – H-02 Hospital Gaps**: Web `/hospital` lacks urgent alert pinning, optional sound cue toggle, patient observation preview, ETA/ambulance metadata, response deadline countdown, facility toggles, and data-freshness badge.
9. **Admin Separation**: Web `/admin` only reads users/ambulances/health; lacks user creation/toggle, ambulance/hospital registration forms, and operational config viewer.
