# Software Engineering Principles in Action

1. **Single Responsibility Principle (SRP)**: `EmergencyStateMachine` validates edges; `LowestEtaAmbulanceStrategy` scores candidates; `DispatchService` coordinates transactions; `DispatchController` handles HTTP transport.
2. **Open/Closed Principle (OCP)**: Add new `AmbulanceRankingStrategy` or `HospitalRankingStrategy` classes without changing Stage 2 reservation transactions.
3. **Liskov Substitution Principle (LSP)**: `MockRoutingAdapter` and `OsrmRoutingAdapter` both fulfill `RoutingProvider` and explicitly declare `approximate` accuracy without lying about ETA precision.
4. **Interface Segregation Principle (ISP)**: `RoutingProvider` (1 method) and `NotificationProviderAdapter` (1 method) remain small and single-purpose.
5. **Dependency Inversion Principle (DIP)**: `DispatchService` injects the `ROUTING_PROVIDER` abstraction rather than calling OSRM HTTP directly.
6. **KISS & YAGNI**: We avoided `@nestjs/cqrs`, Abstract Factory over independent providers, and generic Prisma CRUD repositories (`BaseRepository<T>`) because they added boilerplate without solving a real problem.
7. **Principle of Least Privilege & Fail-Safe Defaults**: `AuthorizationPolicyService` denies access unless an explicit ownership/assignment policy matches (even `ADMIN` lacks unrestricted clinical payload access); `EmergencyStateMachine` denies unlisted transitions by default.

