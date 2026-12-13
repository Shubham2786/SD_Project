import { AppEnvConfig, loadEnvConfig } from '@smart-ambulance/config';
import { Global, Module } from '@nestjs/common';

export const APP_CONFIG = Symbol('APP_CONFIG');

@Global()
@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: (): AppEnvConfig => loadEnvConfig(),
    },
  ],
  exports: [APP_CONFIG],
})
export class ConfigurationModule {}

