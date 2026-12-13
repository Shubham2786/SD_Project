import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { CorrelationIdInterceptor } from './common/interceptors/correlation-id.interceptor';
import { AmbulancesModule } from './modules/ambulances/ambulances.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { AuthorizationModule } from './modules/authorization/authorization.module';
import { ConfigurationModule } from './modules/configuration/configuration.module';
import { PersistenceModule } from './modules/database/persistence.module';
import { DispatchModule } from './modules/dispatch/dispatch.module';
import { EmergenciesModule } from './modules/emergencies/emergencies.module';
import { HealthModule } from './modules/health/health.module';
import { HospitalReservationsModule } from './modules/hospital-reservations/hospital-reservations.module';
import { HospitalsModule } from './modules/hospitals/hospitals.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OutboxModule } from './modules/outbox/outbox.module';
import { PatientsModule } from './modules/patients/patients.module';
import { SimulationModule } from './modules/simulation/simulation.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { TripsModule } from './modules/trips/trips.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigurationModule,
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.body.password',
            'req.body.refreshToken',
            'req.body.notes',
          ],
          censor: '[REDACTED]',
        },
        customProps: (req) => ({
          correlationId: (req as unknown as { correlationId?: string }).correlationId,
        }),
      },
    }),
    PersistenceModule,
    MetricsModule,
    AuditModule,
    OutboxModule,
    AuthorizationModule,
    IntegrationsModule,
    HealthModule,
    AuthModule,
    UsersModule,
    PatientsModule,
    AmbulancesModule,
    HospitalsModule,
    EmergenciesModule,
    DispatchModule,
    TrackingModule,
    HospitalReservationsModule,
    TripsModule,
    NotificationsModule,
    SimulationModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: CorrelationIdInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
