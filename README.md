# Smart Ambulance & Emergency Response System

> **Academic Simulation Notice**: This project is an educational System Design simulation. It is **not** a certified medical device or operational emergency dispatch platform. All patient data is synthetic and all external integrations (SMS, push notifications, OSRM routing) use mocked providers by default.

## Overview

Coordinates registered ambulance operators, patients/bystanders, ambulance crews, dispatchers, hospital staff, system administrators, and authorized family members across the full emergency lifecycle:

`Manual SOS -> Emergency Registration -> Ambulance Allocation -> Driver Acceptance -> Live Tracking -> Patient Pickup -> Hospital Recommendation -> Hospital Reservation & Acknowledgment -> Transport -> Handover -> Trip Closure`

## Architecture

- **Modular Monolith (`apps/api`)**: NestJS REST (`/api/v1`) + Socket.IO server with strict domain modules (`Auth`, `Users`, `Authorization`, `Patients`, `Emergencies`, `Dispatch`, `Ambulances`, `Tracking`, `Hospitals`, `HospitalCapacity`, `HospitalReservations`, `Trips`, `Notifications`, `Audit`, `Outbox`, `Integrations`, `Configuration`, `Health`, `Metrics`, `Simulation`).
- **Background Worker (`apps/worker`)**: Standalone process consuming BullMQ queues (`dispatch-critical`, `hospital-deadlines`, `notifications`, `maintenance`) and publishing `OutboxEvent` rows via `SKIP LOCKED`.
- **Web Portal (`apps/web`)**: Next.js (App Router), Tailwind CSS, TanStack Query, Zustand, React Hook Form + Zod, Leaflet maps.
- **Mobile App (`apps/mobile`)**: Single React Native + Expo Router app supporting Patient SOS and Ambulance Crew roles.
- **PostgreSQL 16 (`packages/database`)**: Authoritative source of truth with Prisma ORM, partial unique indexes, `CHECK` constraints, and strict global lock ordering.
- **Redis 7**: Role-separated `redis-cache` (GEO hints, latest GPS, Socket.IO Redis adapter) and `redis-queue` (`noeviction` AOF for BullMQ).

## Prerequisites

- Node.js `>= 22.0.0` (LTS)
- `pnpm >= 9.0.0`
- Docker & Docker Compose (for PostgreSQL, Redis, Nginx, Prometheus, Grafana)

## Quick Setup

1. Copy `.env.example` to `.env` (already pre-populated for local dev simulation).
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Start PostgreSQL and Redis:
   ```bash
   docker compose up -d postgres redis-cache redis-queue
   ```
4. Generate Prisma client, push schema + SQL constraints, and seed demo data:
   ```bash
   pnpm db:generate
   pnpm --filter @smart-ambulance/database exec prisma db push
   tsx scripts/seed/apply-constraints.ts
   pnpm db:seed
   ```
5. Build and run development servers:
   ```bash
   pnpm build
   pnpm dev
   ```

## Useful Commands

- `pnpm typecheck` — Strict TypeScript check across all workspaces
- `pnpm test` — Unit & package test suites
- `pnpm docs:generate` — Regenerate `docs/learning/GENERATED_INVENTORY.md`
- `pnpm docs:verify` — Verify documentation inventory is synchronized

## Demo Accounts (Seeded Synthetic Data, Password: `DemoPass123!`)

- Patient: `patient@demo.local`
- Ambulance Crew: `crew1@demo.local`, `crew2@demo.local`
- Dispatcher: `dispatcher@demo.local`
- Hospital Staff (City General): `hospital@demo.local`
- System Admin: `admin@demo.local`

## Known Limitations

- Mock routing/notification providers are enabled by default (`ROUTING_PROVIDER=mock`, `NOTIFICATION_PROVIDER=mock`).
- Socket.IO defaults to WebSocket-first transport for horizontal replica compatibility without sticky sessions.
- See [KNOWN_ISSUES.md](./docs/KNOWN_ISSUES.md) and [PROJECT_GUIDE.md](./PROJECT_GUIDE.md) for full details.

