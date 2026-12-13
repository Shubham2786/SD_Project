# ADR-0002: Next.js and NestJS Separation

## Status
Accepted

## Context
The system requires a web frontend (Dispatcher, Hospital Staff, Admin, Family Tracking, Patient SOS) and a mobile client (React Native + Expo) sharing a single authoritative backend.

## Problem
Should Next.js Route Handlers / Server Actions implement backend business logic, or should Next.js act strictly as a presentation client while NestJS owns all business logic?

## Alternatives Considered
1. **Full-stack Next.js**: Put API routes and Prisma calls inside Next.js, leaving mobile to call Next.js endpoints.
2. **Strict Separation**: Next.js (`apps/web`) handles UI rendering and client interactions; NestJS (`apps/api`) owns REST APIs, Socket.IO, RBAC, Prisma transactions, and workers.

## Selected Approach
Strict separation between Next.js (`apps/web`) and NestJS (`apps/api`).

## Reasons
- Both `apps/web` and `apps/mobile` need identical REST contracts, WebSocket rooms, and authorization guarantees.
- NestJS provides dependency injection, guards, pipes, interceptors, Socket.IO gateways, Swagger/OpenAPI generation, and clean modular architecture.

## Benefits & Drawbacks
- **Benefits**: Zero duplicated business logic, unified API for web and mobile, clean testing boundary via Supertest.
- **Drawbacks**: Two web-tier servers to run/proxy (solved seamlessly via Docker Compose + Nginx).

## Consequences & Implementation References
- `apps/web` communicates exclusively with `apps/api` (`/api/v1/*` and Socket.IO) using shared DTO contracts in `packages/contracts`.

## Reconsideration Conditions
None within the current architecture; only reconsider if the mobile app were retired and the system became a purely SSR web portal.

