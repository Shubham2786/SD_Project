# Factory Pattern

## Definition
Provides an interface or factory class to encapsulate object creation/selection logic so callers do not instantiate concrete provider classes directly.

## Problem in Our Project
Notification delivery supports multiple channels (`IN_APP`, `PUSH`, `SMS`, `PHONE_FALLBACK`) and switches safely between mocked adapters (academic default) and real providers (Twilio/Expo) when configured.

## Why This Pattern Was Selected
A centralized factory prevents provider selection conditionals (`if NOTIFICATION_PROVIDER === 'mock' ...`) from scattering across services and workers, and enforces the safety guard that never sends real SMS/Push without explicit credentials.

## Participating Components
- `NotificationProviderAdapter` (Product interface)
- `MockNotificationAdapter` (Concrete Product)
- `NotificationAdapterFactory` (Creator/Factory)
- `NotificationsService` (Client)

## Source Files
- [integrations.module.ts](../../apps/api/src/modules/integrations/integrations.module.ts)
- [notifications.module.ts](../../apps/api/src/modules/notifications/notifications.module.ts)

## UML Diagram
```mermaid
classDiagram
    class NotificationAdapterFactory {
        +getAdapter(channel): NotificationProviderAdapter
    }
    class NotificationProviderAdapter {
        <<interface>>
        +send(req): NotificationSendResult
    }
    class MockNotificationAdapter
    NotificationProviderAdapter <|.. MockNotificationAdapter
    NotificationAdapterFactory --> NotificationProviderAdapter
    NotificationsService --> NotificationAdapterFactory
```

## Actual Implementation Code
From [integrations.module.ts](../../apps/api/src/modules/integrations/integrations.module.ts):
```ts
@Injectable()
export class NotificationAdapterFactory {
  constructor(@Inject(APP_CONFIG) private readonly config: AppEnvConfig) {}

  public getAdapter(channel: NotificationChannel): NotificationProviderAdapter {
    if (this.config.NOTIFICATION_PROVIDER === 'mock') {
      return new MockNotificationAdapter(channel);
    }
    if (channel === NotificationChannel.SMS && !this.config.TWILIO_ACCOUNT_SID) {
      return new MockNotificationAdapter(channel);
    }
    return new MockNotificationAdapter(channel);
  }
}
```

## Step-by-Step Code Explanation
`NotificationsService.dispatchNotification` calls `this.adapterFactory.getAdapter(input.channel)` and invokes `.send(...)` without knowing whether mock or real transport is active.

## Runtime Execution Flow
`NotificationsService.dispatchNotification` -> `NotificationAdapterFactory.getAdapter(channel)` -> `adapter.send(...)` -> persist `Notification` & `NotificationAttempt`.

## Related Design Principles
- **Dependency Inversion Principle** & **Liskov Substitution Principle** (mock and real adapters obey the same contract).
- **KISS / YAGNI**: Ordinary factory + NestJS DI was chosen instead of Abstract Factory because routing and notification families vary independently.

## Concurrency and Reliability Considerations
`NotificationsService` checks `logicalId` uniqueness before invoking the factory adapter to prevent duplicate sends.

## Advantages / Disadvantages / Alternatives
- **Advantages**: Safe default mocking, single place for credential checks.
- **Disadvantages**: Extra indirection for single-channel callers.
- **Alternatives**: Abstract Factory (unnecessary because routing and notifications are independently configured).

## Automated Tests
- [integrations.spec.ts](../../apps/api/test/integrations.spec.ts).

## Common Mistakes
- Creating factories for classes that never vary at runtime (anti-pattern avoided here).

## Interview and Viva Questions
- *Why did you skip Abstract Factory here?* Because `ROUTING_PROVIDER` (`mock|osrm`) and `NOTIFICATION_PROVIDER` (`mock|real`) are configured independently rather than as locked families.

