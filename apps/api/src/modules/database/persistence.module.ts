import { AppEnvConfig } from '@smart-ambulance/config';
import { createPrismaClient, PrismaClient } from '@smart-ambulance/database';
import { Global, Inject, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_CONFIG } from '../configuration/configuration.module';

export const REDIS_CACHE = Symbol('REDIS_CACHE');
export const REDIS_QUEUE = Symbol('REDIS_QUEUE');

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: AppEnvConfig) {
    super({
      datasources: { db: { url: config.DATABASE_URL } },
    });
  }

  public async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  public async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

export function createRedisClient(url: string, name: string): Redis {
  return new Redis(url, {
    connectionName: name,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
    retryStrategy: (times) => Math.min(times * 200, 3000),
  });
}

@Global()
@Module({
  providers: [
    PrismaService,
    {
      provide: REDIS_CACHE,
      inject: [APP_CONFIG],
      useFactory: (config: AppEnvConfig) => createRedisClient(config.REDIS_CACHE_URL, 'api-cache'),
    },
    {
      provide: REDIS_QUEUE,
      inject: [APP_CONFIG],
      useFactory: (config: AppEnvConfig) => createRedisClient(config.REDIS_QUEUE_URL, 'api-queue'),
    },
  ],
  exports: [PrismaService, REDIS_CACHE, REDIS_QUEUE],
})
export class PersistenceModule implements OnModuleDestroy {
  constructor(
    @Inject(REDIS_CACHE) private readonly cacheRedis: Redis,
    @Inject(REDIS_QUEUE) private readonly queueRedis: Redis,
  ) {}

  public async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.cacheRedis.quit(), this.queueRedis.quit()]);
  }
}

export { createPrismaClient };

