import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppEnvConfig } from '@smart-ambulance/config';
import { EmergencyCategory, LocationSource, Role } from '@smart-ambulance/types';
import { randomUUID } from 'crypto';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService } from '../database/persistence.module';
import { DispatchModule } from '../dispatch/dispatch.module';
import { DispatchService } from '../dispatch/dispatch.service';
import { EmergenciesModule } from '../emergencies/emergencies.module';
import { EmergenciesService } from '../emergencies/emergencies.service';

export interface InvariantAuditReport {
  checkedAt: string;
  doubleBookedAmbulances: number;
  doubleAssignedEmergencies: number;
  doubleHospitalReservations: number;
  negativeOrOverbookedCapacities: number;
  allInvariantsHold: boolean;
}

/**
 * Development-only System Design Simulation Playground.
 * Disabled in non-development environments. Measures real DB invariants & latencies.
 */
@Injectable()
export class SimulationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emergenciesService: EmergenciesService,
    private readonly dispatchService: DispatchService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
  ) {}

  public assertDevOnly(): void {
    if (this.config.NODE_ENV !== 'development') {
      throw new ForbiddenException('Simulation playground is disabled outside development');
    }
  }

  public async verifyInvariants(): Promise<InvariantAuditReport> {
    const [ambDupes, emgDupes, hospDupes, badCaps] = await Promise.all([
      this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*) AS cnt FROM (
          SELECT ambulance_id FROM ambulance_assignments
          WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE')
          GROUP BY ambulance_id HAVING COUNT(*) > 1
        ) t`,
      this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*) AS cnt FROM (
          SELECT emergency_id FROM ambulance_assignments
          WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE')
          GROUP BY emergency_id HAVING COUNT(*) > 1
        ) t`,
      this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*) AS cnt FROM (
          SELECT emergency_id FROM hospital_reservations
          WHERE status IN ('PENDING_ACKNOWLEDGMENT', 'CONFIRMED')
          GROUP BY emergency_id HAVING COUNT(*) > 1
        ) t`,
      this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*) AS cnt FROM hospital_capacities
        WHERE total_capacity < 0
           OR occupied_capacity < 0
           OR reserved_capacity < 0
           OR unavailable_capacity < 0
           OR (occupied_capacity + reserved_capacity + unavailable_capacity) > total_capacity`,
    ]);

    const doubleBookedAmbulances = Number(ambDupes[0]?.cnt ?? 0);
    const doubleAssignedEmergencies = Number(emgDupes[0]?.cnt ?? 0);
    const doubleHospitalReservations = Number(hospDupes[0]?.cnt ?? 0);
    const negativeOrOverbookedCapacities = Number(badCaps[0]?.cnt ?? 0);

    return {
      checkedAt: new Date().toISOString(),
      doubleBookedAmbulances,
      doubleAssignedEmergencies,
      doubleHospitalReservations,
      negativeOrOverbookedCapacities,
      allInvariantsHold:
        doubleBookedAmbulances === 0 &&
        doubleAssignedEmergencies === 0 &&
        doubleHospitalReservations === 0 &&
        negativeOrOverbookedCapacities === 0,
    };
  }

  /**
   * Executes a real concurrent SOS burst + simultaneous allocation attempt against PostgreSQL
   * and returns measured timing & invariant outcomes.
   */
  public async runConcurrentSosBurst(
    concurrentSosCount: number,
    actor: AuthenticatedUser,
  ) {
    this.assertDevOnly();
    const safeCount = Math.min(100, Math.max(1, concurrentSosCount));
    const startedAt = Date.now();

    const sosResults = await Promise.all(
      Array.from({ length: safeCount }).map((_, idx) =>
        this.emergenciesService.createSos(
          {
            emergencyType: EmergencyCategory.CARDIAC,
            latitude: 12.9716 + idx * 0.0001,
            longitude: 77.5946 + idx * 0.0001,
            locationSource: LocationSource.GPS,
            requiredCapabilities: [],
            idempotencyKey: `sim-burst-${randomUUID()}`,
            description: `Simulated concurrent SOS #${idx + 1}`,
          },
          actor,
          `sim-${randomUUID()}`,
        ),
      ),
    );

    const allocResults = await Promise.all(
      sosResults.map((res) =>
        this.dispatchService.allocateEmergency(res.emergency.id, 'LOWEST_ETA', `sim-alloc-${res.emergency.id}`),
      ),
    );

    const durationMs = Date.now() - startedAt;
    const allocatedCount = allocResults.filter((a) => a.allocated).length;
    const queuedCount = allocResults.filter((a) => !a.allocated).length;
    const invariants = await this.verifyInvariants();

    return {
      scenario: 'CONCURRENT_SOS_BURST',
      requestedCount: safeCount,
      allocatedCount,
      queuedOrEscalatedCount: queuedCount,
      durationMs,
      invariants,
    };
  }
}

@ApiTags('simulation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('simulation')
export class SimulationController {
  constructor(private readonly simService: SimulationService) {}

  @Get('invariants')
  @Roles(Role.DISPATCHER, Role.ADMIN)
  @ApiOperation({ summary: 'Verify PostgreSQL concurrency & capacity invariants (dev-only)' })
  public verifyInvariants() {
    this.simService.assertDevOnly();
    return this.simService.verifyInvariants();
  }

  @Post('scenarios/concurrent-sos')
  @Roles(Role.DISPATCHER, Role.ADMIN)
  @ApiOperation({ summary: 'Run real concurrent SOS burst & allocation contention test (dev-only)' })
  public runBurst(
    @Body() body: { count?: number },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.simService.runConcurrentSosBurst(Number(body?.count) || 10, actor);
  }
}

@Module({
  imports: [EmergenciesModule, DispatchModule],
  controllers: [SimulationController],
  providers: [SimulationService],
})
export class SimulationModule {}

