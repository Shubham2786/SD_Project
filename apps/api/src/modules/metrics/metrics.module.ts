import { Controller, Get, Global, Header, Injectable, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

@Injectable()
export class MetricsService {
  public readonly registry = new Registry();
  public readonly sosRequestsTotal: Counter<string>;
  public readonly sosLatencyMs: Histogram<string>;
  public readonly allocationAttemptsTotal: Counter<string>;
  public readonly reservationConflictsTotal: Counter<string>;
  public readonly deadlockRetriesTotal: Counter<string>;
  public readonly emergencyQueueDepth: Gauge<string>;
  public readonly expiredReservationsTotal: Counter<string>;
  public readonly notificationFailuresTotal: Counter<string>;
  public readonly outboxBacklogCount: Gauge<string>;
  public readonly gpsUpdatesTotal: Counter<string>;
  public readonly wsConnectionsActive: Gauge<string>;
  public readonly hospitalReservationConflictsTotal: Counter<string>;

  constructor() {
    collectDefaultMetrics({ register: this.registry });

    this.sosRequestsTotal = new Counter({
      name: 'sa_sos_requests_total',
      help: 'Total SOS requests processed',
      labelNames: ['category', 'outcome'],
      registers: [this.registry],
    });

    this.sosLatencyMs = new Histogram({
      name: 'sa_sos_latency_ms',
      help: 'SOS endpoint latency in milliseconds',
      buckets: [10, 25, 50, 100, 250, 500, 1000, 3000],
      registers: [this.registry],
    });

    this.allocationAttemptsTotal = new Counter({
      name: 'sa_allocation_attempts_total',
      help: 'Ambulance allocation attempts',
      labelNames: ['outcome'],
      registers: [this.registry],
    });

    this.reservationConflictsTotal = new Counter({
      name: 'sa_ambulance_reservation_conflicts_total',
      help: 'Atomic ambulance reservation conflicts',
      registers: [this.registry],
    });

    this.deadlockRetriesTotal = new Counter({
      name: 'sa_db_deadlock_retries_total',
      help: 'PostgreSQL deadlock or serialization retries',
      registers: [this.registry],
    });

    this.emergencyQueueDepth = new Gauge({
      name: 'sa_emergency_queue_depth',
      help: 'Current number of emergencies in QUEUED state',
      registers: [this.registry],
    });

    this.expiredReservationsTotal = new Counter({
      name: 'sa_expired_reservations_total',
      help: 'Expired ambulance reservations released',
      registers: [this.registry],
    });

    this.notificationFailuresTotal = new Counter({
      name: 'sa_notification_failures_total',
      help: 'Notification delivery failures',
      labelNames: ['channel'],
      registers: [this.registry],
    });

    this.outboxBacklogCount = new Gauge({
      name: 'sa_outbox_backlog_count',
      help: 'Pending or claimed outbox events',
      registers: [this.registry],
    });

    this.gpsUpdatesTotal = new Counter({
      name: 'sa_gps_updates_total',
      help: 'GPS location updates received',
      labelNames: ['outcome'],
      registers: [this.registry],
    });

    this.wsConnectionsActive = new Gauge({
      name: 'sa_ws_connections_active',
      help: 'Active Socket.IO connections on this replica',
      registers: [this.registry],
    });

    this.hospitalReservationConflictsTotal = new Counter({
      name: 'sa_hospital_reservation_conflicts_total',
      help: 'Hospital reservation or capacity conflicts',
      registers: [this.registry],
    });
  }
}

@ApiTags('observability')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @ApiOperation({ summary: 'Prometheus metrics endpoint' })
  public async getMetrics(): Promise<string> {
    return this.metrics.registry.metrics();
  }
}

@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService],
  exports: [MetricsService],
})
export class MetricsModule {}

