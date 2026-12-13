# Change Summary — `feat-hci-alignment-completion`

Additive completion, SRS/UML/HCI alignment, UI/UX design system adoption, and verification relative to `main` (`45cb923`).

## 1. Database & Schema (`packages/database`)
- Added `OtpChallenge` (`otp_challenges`) model for phone OTP registration/login with expiration, attempt limits, and cooldown metadata.
- Added `@@index([phone])` on `User`.
- Added nullable/defaulted `Emergency` columns: `caller_phone`, `family_contact_phone`, `for_someone_else`, `patient_not_found_reported`, `patient_not_found_reason`.
- Applied non-destructive `prisma db push` and regenerated Prisma Client.

## 2. Shared Contracts, Validation & Domain (`packages/contracts`, `packages/validation`, `packages/domain`)
- Added `OtpRequestInput`, `OtpVerifyInput`, `UpdateHospitalFacilitiesInput`, `UpdateOperationalConfigInput`, `PatientObservationSummaryView`.
- Extended `EmergencyView`, `createSosSchema`, and `dispatcherOverrideSchema` (`CLOSE_PATIENT_NOT_FOUND`, `CLOSE_UNFULFILLED`).
- Updated `emergency-state-machine.ts` to allow `ARRIVED_AT_PICKUP -> QUEUED` (`[Role.DISPATCHER, 'SYSTEM']`) for vehicle breakdown recovery and `ARRIVED_AT_PICKUP -> CANCELLED` (`[Role.DISPATCHER]`) for audited closure.

## 3. Backend API (`apps/api`)
- **Auth (`modules/auth`)**: Added phone OTP request (30s resend cooldown, 6-digit code via mock SMS adapter, dev preview suppressed outside non-prod/dev) and OTP verify (5-attempt cap, 5m expiry, optional emergency contact persistence, JWT + rotating refresh session).
- **Emergencies (`modules/emergencies`)**: Persisted `callerPhone`, `familyContactPhone`, `forSomeoneElse`; revoked active `TrackingToken` entries inside cancellation and terminal override transactions; implemented `FORCE_HANDOVER_CLOSURE` recovery; scoped `latestObservation` and `callerPhone` strictly to authorized roles (excluded from Administrator views).
- **Tracking (`modules/tracking`)**: Rejected public tracking lookups once emergency reaches `COMPLETED` or `CANCELLED`.
- **Dispatch (`modules/dispatch`)**: Updated `acceptAssignment` to rebind/update existing `Trip` cleanly during reassignment/breakdown recovery rather than conflicting on unique `emergencyId`.
- **Trips (`modules/trips`)**: Added `POST /trips/:id/report-patient-not-found` and `POST /trips/:id/report-breakdown` preserving global lock ordering.
- **Hospitals (`modules/hospitals`)**: Added `PATCH /hospitals/:id/facilities`.
- **Audit (`modules/audit`)**: Extended `GET /audit` query filters (`actorId`, `from`, `to`, `outcome`).
- **Configuration (`modules/users`, `modules/configuration`)**: Exposed `GET /api/v1/configuration` and `PATCH /api/v1/configuration`.

## 4. Web Frontend (`apps/web`)
- Centralized healthcare Light/Dark theme tokens, Devanagari font fallback (`Noto Sans Devanagari`), `prefers-reduced-motion`, and skip-to-content styles (`tailwind.config.ts`, `postcss.config.mjs`, `src/app/globals.css`).
- Added global i18n dictionary (`src/lib/i18n.ts`: English, Hindi, Marathi), UI store (`src/store/ui-store.ts`), presentation label/status mappings (`src/lib/presentation.ts`), and reusable components (`button.tsx`, `form-controls.tsx`, `modal.tsx`, `status-indicators.tsx`, `emergency-widgets.tsx`, `toast.tsx`, `data-table.tsx`, `app-shell.tsx`, `operational-map.tsx`).
- Updated portals:
  - `/login`: Password + Phone OTP login/registration.
  - `/sos`: `GENERAL_MEDICAL` default, no preset GPS coords, interactive manual map pin, 5-second cancellable countdown, Home/Track/Profile tabs, ConfirmationDialog for cancellation.
  - `/crew` (new): Crew web workspace supporting availability, 30s server-deadline offers, caller tap-to-call, patient observation entry, hospital recommendations, breakdown/patient-not-found reporting, handover, and trip completion.
  - `/dispatcher`: Summary KPIs, queue/map synchronization, hospital capacity cards, lifecycle timeline, Phone SOS modal, hospital change modal, strict non-empty override reason validation, filterable read-only audit log.
  - `/hospital`: Pinned incoming alerts, response deadline badge, optional sound notification toggle, authorized observations, facility toggles, `CapacityStepper`.
  - `/admin`, `/track/[token]`, `/simulation`: Design-system alignment, privacy-preserving family tracking with terminal-state revocation view, and clearly separated simulation UI.

## 5. Mobile App (`apps/mobile`)
- Added automatic `401` refresh-token recovery in `src/api.ts` and `en`/`hi`/`mr` i18n helper in `src/i18n.ts`.
- Updated `app/login.tsx` (Password + OTP), `app/patient.tsx` (`GENERAL_MEDICAL` default, explicit GPS/manual pin, 5s countdown with `Vibration`, Home/Track/Profile), and `app/crew.tsx` (availability toggle, offline-buffered 5s GPS updates, server-synced 30s countdown, caller `tel:` link, observations, hospitals, `report-patient-not-found`, `report-breakdown`).

## 6. Documentation
- Added `BASELINE_AUDIT.md`, `REQUIREMENTS_TRACEABILITY.md`, `IMPLEMENTATION_PLAN.md`, `UI_UX_DESIGN_SYSTEM.md`, `ARCHITECTURE_ALIGNMENT.md`, `TEST_REPORT.md`, `CHANGE_SUMMARY.md`.
- Updated `KNOWN_LIMITATIONS.md`, `PROGRESS.md`, `PROJECT_GUIDE.md`, and regenerated `docs/learning/GENERATED_INVENTORY.md`.
