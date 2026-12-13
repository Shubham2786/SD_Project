# TypeScript, NestJS & Next.js Architectural Concepts

## TypeScript (`strict: true`)
- Shared monorepo workspaces (`@smart-ambulance/types`, `validation`, `contracts`, `config`, `domain`, `database`) enforce compile-time alignment across backend, worker, Next.js web, and Expo mobile.
- Discriminated error codes (`ApiErrorCode`) and Zod runtime validation prevent invalid coordinates or state payloads from reaching services.

## NestJS Concepts
- **Modular Monolith**: Each domain (`Auth`, `Emergencies`, `Dispatch`, `Hospitals`, `Tracking`, etc.) encapsulates controllers, services, and DI providers.
- **Request Lifecycle**: Middleware/Helmet -> `JwtAuthGuard` (Bearer/Cookie + CSRF) -> `RolesGuard` -> `ValidationPipe` -> `CorrelationIdInterceptor` -> Controller -> Service -> `GlobalExceptionFilter`.
- **Singleton Providers**: NestJS providers are singletons *per Node process*, never shared across replicas—so we never store workflow state in service fields.

## Next.js App Router Concepts
- `apps/web` uses Client Components with TanStack Query (`useQuery`/`useMutation`) and Zustand (ephemeral in-memory auth metadata only) talking strictly to `/api/v1/*` and Socket.IO.
- Dynamic client-only import of Leaflet inside `OperationalMap` avoids SSR `window is not defined` errors.

