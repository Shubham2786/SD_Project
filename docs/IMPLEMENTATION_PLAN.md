# Implementation Plan — Safe Feature Completion, System Alignment & UI/UX Optimization

**Last Updated**: 2026-12-13  
**Base Commit**: `45cb923` (`main`)  
**Feature Branch**: `feat-hci-alignment-completion`

> Previous Phases 0–9 of the initial system build are recorded as Completed in [PROGRESS.md](./PROGRESS.md). This plan governs the incremental non-destructive completion, UML/SRS alignment, and HCI/UI/UX optimization phases.

---

## Phase Overview & Strict Gates

Every phase below preserves all existing database constraints, state machines, API routes, transactional outbox guarantees, and security policies. After each phase completes:
1. Review `git diff` for unrelated changes.
2. Run TypeScript `tsc --noEmit` across modified workspaces.
3. Run relevant Jest unit & integration tests (plus Playwright UI/responsive verification in Phases 3–6).
4. Record outcomes before advancing.

---

### Phase 0: Baseline Audit & Traceability (Completed)
- Inspect workspace, git state, running Docker containers, and `Smart_Ambulance_UML_Diagrams.pdf`.
- Create isolated feature branch `feat-hci-alignment-completion`.
- Verify baseline `docs:verify`, TypeScript `tsc --noEmit`, Jest unit tests (`16/16`), and Next.js / NestJS / Worker builds.
- Publish [BASELINE_AUDIT.md](./BASELINE_AUDIT.md) and [REQUIREMENTS_TRACEABILITY.md](./REQUIREMENTS_TRACEABILITY.md).

### Phase 1: Critical Correctness & Safety Fixes
- **Emergency defaults & SOS correctness**: Set default emergency type to `EmergencyCategory.GENERAL_MEDICAL`; map the 5 simplified caller categories explicitly; remove prefilled live coordinates from patient SOS portals; distinguish `GPS`, `MAP_PIN`, `MANUAL_ADDRESS`, `DISPATCHER_CALL`; preserve a single idempotency key across retries until commit/reset; restrict preset coordinates to an explicit Simulation Quick-Fill helper.
- **5-second SOS Countdown**: Add accessible 5-second countdown with `Cancel`, haptic/vibration feedback, `aria-live` announcements, timer cleanup on unmount, and duplicate-submit prevention in both Web `/sos` and Mobile `patient.tsx`.
- **Tracking Token Terminal Revocation & Privacy (F-01)**: Revoke active `TrackingToken` rows inside all cancellation & terminal override transactions (`requestCancellation`, `FORCE_CANCEL`, `RESOLVE_DUPLICATE`, `CLOSE_PATIENT_NOT_FOUND`, `CLOSE_UNFULFILLED`) and guard `getPublicTrackingView` against terminal emergency states.
- **Additive Schema & Contract Safety**: Extend `EmergencyView` cleanly with optional backward-compatible fields (`patientNameHint`, `callerPhone` strictly scoped to Crew/Dispatcher, `observations` summary for authorized crew/hospital/dispatcher) and `AmbulanceStateMachine`/`EmergencyStateMachine` breakdown & patient-not-found audited transitions.

### Phase 2: Functional Workflow Completion & Phone OTP
- **Phone OTP Registration & Auth (C-02)**: Additive `OtpChallenge` Prisma table + SQL migration (`prisma migrate deploy` / additive SQL) + `POST /api/v1/auth/otp/request` and `POST /api/v1/auth/otp/verify` with resend cooldown (`30s`), expiry (`5m`), attempt limit (`5`), SHA-256 hashed OTP storage, delivery via `NotificationAdapterFactory`, and explicit dev-only preview hint (never static/hardcoded). Preserve email/password & demo accounts unchanged.
- **Crew & Patient-Not-Found / Breakdown Workflows (D-01 – D-05)**:
  - Add audited `POST /api/v1/trips/:id/report-patient-not-found` and `POST /api/v1/trips/:id/report-breakdown` endpoints.
  - Add `CLOSE_PATIENT_NOT_FOUND`, `CLOSE_UNFULFILLED`, and meaningful reason validation in `DispatcherOverride`.
  - Add `PATCH /api/v1/hospitals/:id/facilities` and `PUT/PATCH /api/v1/configuration/:key` endpoints with audit logging.
  - Extend `GET /api/v1/audit` filters (`actorId`, `from`, `to`, `outcome`) while preserving pagination and immutability.
  - Upgrade `apps/mobile/app/crew.tsx`, `apps/mobile/app/patient.tsx`, `apps/mobile/app/login.tsx`, and add responsive Web `/crew` portal (`apps/web/src/app/crew/page.tsx`) so Crew flows work across both Web and Mobile.
- **Dispatcher, Hospital, Caller & Admin Functional Upgrades (W-01 – W-04, H-01 – H-02, ADM-01)**:
  - Dispatcher Phone SOS Modal, Request Details Drawer with lifecycle timeline & hospital change, Priority+Age sorting & Hospital Capacity Summary, filtered Audit UI.
  - Hospital urgent alert pinning, expiry timer, patient observations preview, optional accessible audio chime toggle, full `CapacityStepper` & facility checkboxes, freshness indicator.
  - Caller Home / Live Track / Profile + Emergency Contacts tabs and Confirmation Dialog for cancellation (`"Cancellation requested. Waiting for dispatcher confirmation."`).
  - Admin tabs for Users, Ambulances, Hospitals, Operational Config, and Health separated from Simulation.

### Phase 3: Global Healthcare Design System & Shared UI Primitives
- Implement Light & Dark theme color tokens (`#1F5FBF`, `#B3261E`, `#1B7F3B`, `#8A5A00`, `#0F766E`, `#0B2545`, `#F4F7FB` / `#0B1220`, `#111C2E`, `#172438`, `#60A5FA`, `#F87171`, `#4ADE80`, `#FBBF24`, `#2DD4BF`) verifying WCAG 2.2 AA foreground/background contrast.
- Implement Devanagari-ready sans typography (`Inter`, `Noto Sans Devanagari` / system fallback — safe for offline sandbox builds).
- Build reusable UI component library under `apps/web/src/components/ui/` (`Button`, `IconButton`, `Input`, `Select`, `Modal`, `ConfirmationDialog`, `StatusBadge`, `EmergencyTypeChip`, `EmergencyCard`, `AlertBanner`, `StatusStepper`, `CountdownRing`, `LocationStatus`, `ConnectionIndicator`, `DataFreshnessBadge`, `EmptyState`, `ErrorState`, `LoadingSkeleton`, `Toast`, `MapContainer` interactive map, `ResponsiveTable`, `Sidebar`, `BottomNavigation`, `PageHeader`, `CapacityStepper`).
- Centralize human-readable status & emergency category presentation mappings without altering backend enums.

### Phase 4: Responsiveness, Accessibility & Multilingual (`en` / `hi` / `mr`)
- Implement `en` (English), `hi` (Hindi), `mr` (Marathi) translations in both `apps/web` (`localStorage` persisted) and `apps/mobile` (`SecureStore` persisted).
- Enforce `48x48dp` critical touch targets, `8dp` separation, Lucide SVG icons paired with text labels (no emoji operational icons), skip-to-content link, modal focus trapping + `Esc`, `prefers-reduced-motion`, Light/Dark theme persistence, and zero horizontal overflow across `320px` – `1920px`.

### Phase 5: Reliability & Optimization
- Socket.IO real-time integration across Web `/sos`, `/crew`, `/hospital`, `/dispatcher` with reconnect snapshot reconciliation & polling fallback.
- Mobile Crew offline GPS buffer queue preserving original `deviceTimestamp` and monotonic `sequenceNumber` without overriding newer coordinates.
- Lazy-loading Leaflet maps, debounced audit/table filters, cleanup of timers & sockets on unmount.

### Phase 6: Regression Testing, E2E Verification & Complete Documentation Alignment
- Add Jest regression tests for OTP expiry/attempts/cooldown, cancellation tracking-token revocation, `patient-not-found`, `breakdown`, `CLOSE_PATIENT_NOT_FOUND` / `CLOSE_UNFULFILLED`, facility updates, and audit filters.
- Run Playwright end-to-end tests + multi-viewport responsiveness checks (`320px`, `768px`, `1440px`) + theme & language switching + accessibility assertions, capturing representative screenshots.
- Produce all required deliverables:
  - `docs/UI_UX_DESIGN_SYSTEM.md`
  - `docs/ARCHITECTURE_ALIGNMENT.md` (with updated Mermaid diagrams aligned to code)
  - `docs/TEST_REPORT.md`
  - `docs/CHANGE_SUMMARY.md`
  - Updated `docs/KNOWN_LIMITATIONS.md`, `docs/PROGRESS.md`, `docs/REQUIREMENTS_TRACEABILITY.md`, `PROJECT_GUIDE.md`, and run `pnpm docs:generate` + `pnpm docs:verify`.
