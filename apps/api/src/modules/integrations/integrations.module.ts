import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import { AppEnvConfig } from '@smart-ambulance/config';
import { estimateApproximateEtaSeconds, haversineDistanceKm } from '@smart-ambulance/domain';
import { Coordinates, NotificationChannel } from '@smart-ambulance/types';
import { APP_CONFIG } from '../configuration/configuration.module';

export interface RouteEstimate {
  distanceKm: number;
  durationSeconds: number;
  approximate: boolean;
  provider: string;
}

/**
 * Adapter Pattern interface isolating routing providers (OSRM vs Mock) from business logic.
 */
export interface RoutingProvider {
  readonly name: string;
  estimateRoute(from: Coordinates, to: Coordinates): Promise<RouteEstimate>;
}

export class MockRoutingAdapter implements RoutingProvider {
  public readonly name = 'mock-routing';

  public async estimateRoute(from: Coordinates, to: Coordinates): Promise<RouteEstimate> {
    const distanceKm = haversineDistanceKm(from, to);
    return {
      distanceKm,
      durationSeconds: estimateApproximateEtaSeconds(distanceKm, 42),
      approximate: true,
      provider: this.name,
    };
  }
}

export class OsrmRoutingAdapter implements RoutingProvider {
  public readonly name = 'osrm-routing';

  constructor(private readonly baseUrl: string) {}

  public async estimateRoute(from: Coordinates, to: Coordinates): Promise<RouteEstimate> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    try {
      const url = `${this.baseUrl}/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=false`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`OSRM HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        routes?: Array<{ distance: number; duration: number }>;
      };
      const route = data.routes?.[0];
      if (!route) {
        throw new Error('OSRM returned no route');
      }
      return {
        distanceKm: route.distance / 1000,
        durationSeconds: Math.max(30, Math.ceil(route.duration)),
        approximate: false,
        provider: this.name,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

/**
 * Proxy Pattern adding circuit breaking and Haversine fallback around an external RoutingProvider.
 * Never fabricates precise ETAs when falling back: explicitly marks `approximate = true`.
 */
@Injectable()
export class ResilientRoutingProxy implements RoutingProvider {
  private readonly logger = new Logger(ResilientRoutingProxy.name);
  public readonly name = 'resilient-routing-proxy';

  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAtMs = 0;
  private readonly failureThreshold = 3;
  private readonly resetTimeoutMs = 30000;

  constructor(private readonly primary: RoutingProvider) {}

  public getCircuitState(): CircuitState {
    return this.state;
  }

  public async estimateRoute(from: Coordinates, to: Coordinates): Promise<RouteEstimate> {
    const now = Date.now();
    if (this.state === 'OPEN') {
      if (now - this.openedAtMs >= this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
      } else {
        return this.fallback(from, to);
      }
    }

    try {
      const result = await this.primary.estimateRoute(from, to);
      this.consecutiveFailures = 0;
      this.state = 'CLOSED';
      return result;
    } catch (err) {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.failureThreshold) {
        this.state = 'OPEN';
        this.openedAtMs = now;
        this.logger.warn(
          { provider: this.primary.name, err: err instanceof Error ? err.message : String(err) },
          'Routing circuit breaker OPEN; falling back to Haversine approximate ETA',
        );
      }
      return this.fallback(from, to);
    }
  }

  private fallback(from: Coordinates, to: Coordinates): RouteEstimate {
    const distanceKm = haversineDistanceKm(from, to);
    return {
      distanceKm,
      durationSeconds: estimateApproximateEtaSeconds(distanceKm, 38),
      approximate: true,
      provider: 'haversine-fallback',
    };
  }
}

export interface NotificationSendRequest {
  logicalId: string;
  channel: NotificationChannel;
  recipientAddress: string;
  title: string;
  safeBody: string;
}

export interface NotificationSendResult {
  accepted: boolean;
  delivered: boolean;
  providerMessageId: string;
  status: 'SENT' | 'DELIVERED' | 'FAILED' | 'UNKNOWN';
  errorMessage?: string;
}

export interface NotificationProviderAdapter {
  readonly channel: NotificationChannel;
  send(req: NotificationSendRequest): Promise<NotificationSendResult>;
}

export class MockNotificationAdapter implements NotificationProviderAdapter {
  constructor(public readonly channel: NotificationChannel) {}

  public async send(req: NotificationSendRequest): Promise<NotificationSendResult> {
    return {
      accepted: true,
      delivered: true,
      providerMessageId: `mock-${this.channel.toLowerCase()}-${req.logicalId}`,
      status: 'DELIVERED',
    };
  }
}

/**
 * Factory Pattern selecting concrete NotificationProviderAdapter instances
 * based on runtime configuration (`NOTIFICATION_PROVIDER=mock|real`).
 */
@Injectable()
export class NotificationAdapterFactory {
  private readonly logger = new Logger(NotificationAdapterFactory.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppEnvConfig) {}

  public getAdapter(channel: NotificationChannel): NotificationProviderAdapter {
    if (this.config.NOTIFICATION_PROVIDER === 'mock') {
      return new MockNotificationAdapter(channel);
    }
    // Real adapters would wrap Twilio / Expo HTTP APIs when explicitly configured & approved.
    // Academic safety guard: fall back to mock if credentials are absent.
    if (channel === NotificationChannel.SMS && !this.config.TWILIO_ACCOUNT_SID) {
      this.logger.warn('Twilio credentials absent; using safe MockNotificationAdapter for SMS');
      return new MockNotificationAdapter(channel);
    }
    if (channel === NotificationChannel.PUSH && !this.config.EXPO_ACCESS_TOKEN) {
      this.logger.warn('Expo access token absent; using safe MockNotificationAdapter for PUSH');
      return new MockNotificationAdapter(channel);
    }
    return new MockNotificationAdapter(channel);
  }
}

export const ROUTING_PROVIDER = Symbol('ROUTING_PROVIDER');

@Module({
  providers: [
    NotificationAdapterFactory,
    {
      provide: ROUTING_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppEnvConfig): ResilientRoutingProxy => {
        const base: RoutingProvider =
          config.ROUTING_PROVIDER === 'osrm'
            ? new OsrmRoutingAdapter(config.OSRM_BASE_URL)
            : new MockRoutingAdapter();
        return new ResilientRoutingProxy(base);
      },
    },
  ],
  exports: [ROUTING_PROVIDER, NotificationAdapterFactory],
})
export class IntegrationsModule {}

