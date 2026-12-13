# High-Level Design (HLD)

## 1. System Context Diagram

```mermaid
flowchart LR
    Patient["Patient / Bystander (Mobile / Web)"] -->|HTTPS / WSS| Nginx["Nginx Reverse Proxy & Load Balancer"]
    Crew["Ambulance Crew (Mobile App)"] -->|HTTPS / WSS| Nginx
    Dispatcher["Dispatcher / Admin (Next.js Web)"] -->|HTTPS / WSS| Nginx
    Hospital["Hospital Staff (Next.js Web)"] -->|HTTPS / WSS| Nginx
    Family["Family Member (Browser Link)"] -->|HTTPS| Nginx

    Nginx --> Web["Next.js Web App (apps/web)"]
    Nginx --> API["NestJS API Replicas (apps/api)"]

    API -->|SQL / Transactions| PG[("PostgreSQL (Source of Truth)")]
    API -->|GEO / Cache / PubSub| RedisCache[("Redis Cache & Socket.IO Adapter")]
    API -->|Enqueue Jobs| RedisQueue[("Redis Queue (noeviction)")]
    API -->|HTTP (Timeout/CB)| OSRM["OSRM / Mock Routing Adapter"]

    Worker["Background Workers (apps/worker)"] -->|Poll Outbox / State| PG
    Worker -->|Consume BullMQ| RedisQueue
    Worker -->|Push / SMS Mock| ExtNotif["Expo Push / Twilio SMS Adapters"]
```

## 2. Container Architecture

| Container | Technology | Responsibility |
| --- | --- | --- |
| `nginx` | Nginx | TLS termination (deployed), HTTP/WS reverse proxy, least-conn load balancing across API replicas. |
| `web` | Next.js (App Router) | Role-based web UIs (Dispatcher, Hospital, Admin, Family Tracking, Patient Web SOS). Zero business logic duplication. |
| `mobile` | Expo + React Native | Unified mobile app with Patient and Ambulance Crew modes. |
| `api` (1..N) | NestJS (Node 22 LTS) | Stateless REST (`/api/v1`) and Socket.IO server owning all auth, state machines, transactions, and outbox writes. |
| `worker` (1..M) | NestJS Standalone + BullMQ | Outbox publisher, dispatch timeout processors, hospital deadline processors, notification workers, recovery scanner. |
| `postgres` | PostgreSQL 16 | Authoritative relational store: entities, partial unique indexes, `CHECK` constraints, audit logs, outbox events. |
| `redis-cache` | Redis 7 | Ephemeral GPS latest positions, Redis GEO candidate index, Socket.IO Redis adapter, read-through cache. |
| `redis-queue` | Redis 7 (`noeviction`) | Dedicated durable-configured BullMQ job store separated from evictable cache traffic. |
| `prometheus` & `grafana` | Prometheus / Grafana | Metrics scraping and operational dashboards. |

## 3. Backend Domain Module Architecture

`apps/api` is structured as a **modular monolith** with strict dependency direction:

- **Core Infrastructure Modules**: `Configuration`, `Database` (`packages/database`), `Health`, `Metrics`, `Audit`, `Outbox`, `Integrations` (Routing, SMS, Push, Mock).
- **Identity & Access**: `Auth`, `Users`, `Authorization`, `Patients`.
- **Operational Coordination**: `Emergencies`, `Ambulances`, `Dispatch`, `Tracking`, `Hospitals`, `HospitalCapacity`, `HospitalReservations`, `Trips`, `Notifications`, `Simulation` (dev-only).

Shared pure domain rules, state machine tables, and ranking strategies live in `packages/domain` so both `apps/api` and `apps/worker` reuse exact invariants without circular dependencies.

