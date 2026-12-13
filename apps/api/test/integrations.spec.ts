import { NotificationChannel } from '@smart-ambulance/types';
import {
  MockNotificationAdapter,
  NotificationAdapterFactory,
  ResilientRoutingProxy,
  RoutingProvider,
} from '../src/modules/integrations/integrations.module';

describe('ResilientRoutingProxy (Proxy & Circuit Breaker)', () => {
  it('opens circuit after consecutive failures and returns approximate Haversine fallback', async () => {
    const failingProvider: RoutingProvider = {
      name: 'failing-osrm',
      estimateRoute: jest.fn().mockRejectedValue(new Error('ETIMEDOUT')),
    };

    const proxy = new ResilientRoutingProxy(failingProvider);
    expect(proxy.getCircuitState()).toBe('CLOSED');

    const a = { latitude: 12.9716, longitude: 77.5946 };
    const b = { latitude: 12.976, longitude: 77.601 };

    // 3 consecutive failures open the circuit
    const r1 = await proxy.estimateRoute(a, b);
    const r2 = await proxy.estimateRoute(a, b);
    const r3 = await proxy.estimateRoute(a, b);

    expect(r1.approximate).toBe(true);
    expect(r2.approximate).toBe(true);
    expect(r3.approximate).toBe(true);
    expect(r3.provider).toBe('haversine-fallback');
    expect(proxy.getCircuitState()).toBe('OPEN');

    // Subsequent call short-circuits without hitting failingProvider
    const r4 = await proxy.estimateRoute(a, b);
    expect(r4.approximate).toBe(true);
    expect(failingProvider.estimateRoute).toHaveBeenCalledTimes(3);
  });
});

describe('NotificationAdapterFactory', () => {
  it('returns MockNotificationAdapter by default when NOTIFICATION_PROVIDER=mock', async () => {
    const factory = new NotificationAdapterFactory({
      NOTIFICATION_PROVIDER: 'mock',
    } as never);

    const smsAdapter = factory.getAdapter(NotificationChannel.SMS);
    expect(smsAdapter).toBeInstanceOf(MockNotificationAdapter);

    const res = await smsAdapter.send({
      logicalId: 'notif-1',
      channel: NotificationChannel.SMS,
      recipientAddress: '+910000000000',
      title: 'Dispatch Alert',
      safeBody: 'Ambulance assigned',
    });
    expect(res.delivered).toBe(true);
    expect(res.status).toBe('DELIVERED');
  });
});

