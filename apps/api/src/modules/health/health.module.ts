import { Controller, Get, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import Redis from 'ioredis';
import { PrismaService, REDIS_CACHE, REDIS_QUEUE } from '../database/persistence.module';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CACHE) private readonly cacheRedis: Redis,
    @Inject(REDIS_QUEUE) private readonly queueRedis: Redis,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  public live() {
    return {
      status: 'ok',
      service: 'smart-ambulance-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe checking PostgreSQL and Redis connectivity' })
  public async ready() {
    const checks: Record<string, string> = {};
    let healthy = true;

    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
      checks.postgres = 'up';
    } catch {
      checks.postgres = 'down';
      healthy = false;
    }

    try {
      const pong = await this.cacheRedis.ping();
      checks.redisCache = pong === 'PONG' ? 'up' : 'degraded';
    } catch {
      checks.redisCache = 'down';
    }

    try {
      const pong = await this.queueRedis.ping();
      checks.redisQueue = pong === 'PONG' ? 'up' : 'degraded';
    } catch {
      checks.redisQueue = 'down';
    }

    if (!healthy) {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        checks,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: checks.redisCache === 'up' && checks.redisQueue === 'up' ? 'ready' : 'degraded',
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}

