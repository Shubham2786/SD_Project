import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from '../src/modules/health/health.module';

describe('HealthController', () => {
  it('returns live status', () => {
    const ctrl = new HealthController(
      {} as never,
      {} as never,
      {} as never,
    );
    const res = ctrl.live();
    expect(res.status).toBe('ok');
    expect(res.service).toBe('smart-ambulance-api');
  });

  it('reports ready when postgres and redis are up', async () => {
    const prisma = { $queryRawUnsafe: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const redis = { ping: jest.fn().mockResolvedValue('PONG') };
    const ctrl = new HealthController(prisma as never, redis as never, redis as never);
    const res = await ctrl.ready();
    expect(res.status).toBe('ready');
    expect(res.checks).toEqual({
      postgres: 'up',
      redisCache: 'up',
      redisQueue: 'up',
    });
  });

  it('throws 503 when postgres is down', async () => {
    const prisma = { $queryRawUnsafe: jest.fn().mockRejectedValue(new Error('conn refused')) };
    const redis = { ping: jest.fn().mockResolvedValue('PONG') };
    const ctrl = new HealthController(prisma as never, redis as never, redis as never);
    await expect(ctrl.ready()).rejects.toThrow(ServiceUnavailableException);
  });
});

