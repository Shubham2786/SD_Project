import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppEnvConfig } from '@smart-ambulance/config';
import { AmbulanceView } from '@smart-ambulance/contracts';
import { executeInTransaction, lockRowsInOrder } from '@smart-ambulance/database';
import { AmbulanceStateMachine } from '@smart-ambulance/domain';
import { AmbulanceStatus, ApiErrorCode, Role } from '@smart-ambulance/types';
import { gpsUpdateSchema, GpsUpdateInput } from '@smart-ambulance/validation';
import Redis from 'ioredis';
import { DomainConflictException } from '../../common/filters/global-exception.filter';
import { RequestWithCorrelation } from '../../common/interceptors/correlation-id.interceptor';
import { AuditService } from '../audit/audit.module';
import {
  AuthenticatedUser,
  AuthorizationPolicyService,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService, REDIS_CACHE } from '../database/persistence.module';
import { MetricsService } from '../metrics/metrics.module';
import { OutboxService } from '../outbox/outbox.module';

@Injectable()
export class AmbulancesService {
  private readonly logger = new Logger(AmbulancesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
    @Inject(REDIS_CACHE) private readonly cacheRedis: Redis,
  ) {}

  public async listAmbulances(page = 1, pageSize = 50) {
    const safePage = Math.max(1, page);
    const safeSize = Math.min(200, Math.max(1, pageSize));
    const skip = (safePage - 1) * safeSize;

    const [rows, total] = await Promise.all([
      this.prisma.ambulance.findMany({
        skip,
        take: safeSize,
        orderBy: { callSign: 'asc' },
        include: {
          capabilities: true,
          crew: { where: { endedAt: null, isReady: true } },
          assignments: {
            where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
            take: 1,
          },
        },
      }),
      this.prisma.ambulance.count(),
    ]);

    const nowMs = Date.now();
    const staleMs = this.config.GPS_STALE_THRESHOLD_SECONDS * 1000;

    const items: AmbulanceView[] = rows.map((amb) => ({
      id: amb.id,
      callSign: amb.callSign,
      plateNumber: amb.plateNumber,
      status: amb.status as AmbulanceStatus,
      version: amb.version,
      capabilities: amb.capabilities.map((c) => c.capability),
      latitude: amb.lastLatitude,
      longitude: amb.lastLongitude,
      lastLocationAt: amb.lastLocationAt ? amb.lastLocationAt.toISOString() : null,
      isLocationStale:
        !amb.lastLocationAt || nowMs - amb.lastLocationAt.getTime() > staleMs,
      hasReadyCrew: amb.crew.length > 0,
      activeEmergencyId: amb.assignments[0]?.emergencyId ?? null,
    }));

    return { items, total, page: safePage, pageSize: safeSize };
  }

  public async registerAmbulance(
    input: {
      callSign: string;
      plateNumber: string;
      baseLatitude: number;
      baseLongitude: number;
      serviceRadiusKm?: number;
      capabilities?: string[];
    },
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.ambulance.create({
        data: {
          callSign: input.callSign,
          plateNumber: input.plateNumber,
          baseLatitude: input.baseLatitude,
          baseLongitude: input.baseLongitude,
          serviceRadiusKm: input.serviceRadiusKm ?? 30,
          capabilities: {
            create: (input.capabilities ?? ['BLS']).map((cap) => ({ capability: cap })),
          },
        },
        include: { capabilities: true },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.ADMIN,
        action: 'AMBULANCE_REGISTERED',
        resourceType: 'AMBULANCE',
        resourceId: created.id,
        correlationId,
      });
      return created;
    });
  }

  /**
   * Transitions ambulance availability while strictly enforcing invariant #8:
   * an ambulance cannot become AVAILABLE while it has an active assignment or unclosed trip.
   */
  public async updateAvailability(
    ambulanceId: string,
    targetStatus: AmbulanceStatus,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
    reason?: string,
  ) {
    if (
      ![AmbulanceStatus.AVAILABLE, AmbulanceStatus.OFFLINE, AmbulanceStatus.OUT_OF_SERVICE].includes(
        targetStatus,
      )
    ) {
      throw new BadRequestException('Target status must be AVAILABLE, OFFLINE, or OUT_OF_SERVICE');
    }

    const updated = await executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'ambulances', [ambulanceId]);
      const amb = await tx.ambulance.findUnique({
        where: { id: ambulanceId },
        include: {
          crew: { where: { endedAt: null, isReady: true } },
          assignments: {
            where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
          },
          trips: {
            where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } },
          },
        },
      });
      if (!amb) {
        throw new NotFoundException('Ambulance not found');
      }
      if (amb.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Ambulance version mismatch: expected ${expectedVersion}, actual ${amb.version}`,
        );
      }

      if (amb.assignments.length > 0 || amb.trips.length > 0) {
        if (targetStatus === AmbulanceStatus.AVAILABLE) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            'Cannot mark ambulance AVAILABLE while it has an active assignment or unclosed trip',
          );
        }
        if (targetStatus === AmbulanceStatus.OFFLINE) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            'Cannot mark ambulance OFFLINE while it has an active assignment; resolve or report breakdown first',
          );
        }
      }

      if (targetStatus === AmbulanceStatus.AVAILABLE && amb.crew.length === 0) {
        throw new DomainConflictException(
          ApiErrorCode.RESOURCE_UNAVAILABLE,
          'Cannot mark ambulance AVAILABLE without ready crew assigned',
        );
      }

      const actorRole = actor.roles[0] ?? Role.CREW;
      AmbulanceStateMachine.assertTransition(amb.status as AmbulanceStatus, targetStatus, actorRole);

      const saved = await tx.ambulance.update({
        where: { id: ambulanceId },
        data: {
          status: targetStatus,
          version: { increment: 1 },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole,
        action: `AMBULANCE_STATUS_${targetStatus}`,
        resourceType: 'AMBULANCE',
        resourceId: ambulanceId,
        correlationId,
        overrideReason: reason,
        metadata: { from: amb.status, to: targetStatus, version: saved.version },
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'AmbulanceStatusChanged',
        aggregateType: 'AMBULANCE',
        aggregateId: ambulanceId,
        payload: {
          ambulanceId,
          status: saved.status,
          version: saved.version,
          reason: reason ?? null,
        },
      });

      return saved;
    });

    if (updated.status === AmbulanceStatus.AVAILABLE && updated.lastLatitude !== null && updated.lastLongitude !== null) {
      await this.syncRedisGeo(updated.id, updated.lastLongitude, updated.lastLatitude);
    } else {
      await this.removeFromRedisGeo(updated.id);
    }

    return updated;
  }

  /**
   * Monotonic GPS ingestion using (trackingSessionId, sequenceNumber).
   * Updates Redis GEO + latest location hash and samples PostgreSQL history.
   */
  public async ingestGpsLocation(
    ambulanceId: string,
    input: GpsUpdateInput,
  ): Promise<{ accepted: boolean; reason?: string; serverTimestamp: string }> {
    const serverNow = new Date();
    const amb = await this.prisma.ambulance.findUnique({
      where: { id: ambulanceId },
      select: {
        id: true,
        status: true,
        lastTrackingSession: true,
        lastSequenceNumber: true,
        lastLocationAt: true,
      },
    });
    if (!amb) {
      throw new NotFoundException('Ambulance not found');
    }

    // Reject duplicate or out-of-order packet within the same tracking session
    if (
      amb.lastTrackingSession === input.trackingSessionId &&
      amb.lastSequenceNumber !== null &&
      input.sequenceNumber <= amb.lastSequenceNumber
    ) {
      this.metrics.gpsUpdatesTotal.inc({ outcome: 'stale_rejected' });
      return {
        accepted: false,
        reason: `Out-of-order or duplicate sequenceNumber ${input.sequenceNumber} <= ${amb.lastSequenceNumber}`,
        serverTimestamp: serverNow.toISOString(),
      };
    }

    // Atomic conditional update so concurrent GPS packets cannot overwrite a newer sequence
    const updatedCount = await this.prisma.$executeRawUnsafe(
      `UPDATE ambulances
       SET last_latitude = $2,
           last_longitude = $3,
           last_accuracy_meters = $4,
           last_tracking_session = $5,
           last_sequence_number = $6,
           last_location_at = $7,
           updated_at = NOW()
       WHERE id = $1::uuid
         AND (
           last_tracking_session IS DISTINCT FROM $5
           OR last_sequence_number IS NULL
           OR last_sequence_number < $6
         )`,
      ambulanceId,
      input.latitude,
      input.longitude,
      input.accuracyMeters,
      input.trackingSessionId,
      input.sequenceNumber,
      serverNow,
    );

    if (Number(updatedCount) === 0) {
      this.metrics.gpsUpdatesTotal.inc({ outcome: 'stale_rejected' });
      return {
        accepted: false,
        reason: 'Superseded by newer GPS packet',
        serverTimestamp: serverNow.toISOString(),
      };
    }

    // Sample location history every 15s (or on session change) to reduce PostgreSQL write load
    const shouldSampleHistory =
      amb.lastTrackingSession !== input.trackingSessionId ||
      !amb.lastLocationAt ||
      serverNow.getTime() - amb.lastLocationAt.getTime() >= 15000;

    if (shouldSampleHistory) {
      await this.prisma.ambulanceLocation.create({
        data: {
          ambulanceId,
          trackingSessionId: input.trackingSessionId,
          sequenceNumber: input.sequenceNumber,
          latitude: input.latitude,
          longitude: input.longitude,
          accuracyMeters: input.accuracyMeters,
          speedKmh: input.speedKmh ?? null,
          headingDegrees: input.headingDegrees ?? null,
          deviceTimestamp: new Date(input.deviceTimestamp),
          recordedAt: serverNow,
        },
      });
    }

    try {
      await this.cacheRedis.hset(`ambulance:loc:${ambulanceId}`, {
        latitude: String(input.latitude),
        longitude: String(input.longitude),
        accuracyMeters: String(input.accuracyMeters),
        trackingSessionId: input.trackingSessionId,
        sequenceNumber: String(input.sequenceNumber),
        serverTimestamp: serverNow.toISOString(),
      });
      await this.cacheRedis.expire(`ambulance:loc:${ambulanceId}`, 120);

      if (amb.status === AmbulanceStatus.AVAILABLE) {
        await this.syncRedisGeo(ambulanceId, input.longitude, input.latitude);
      }

      await this.cacheRedis.publish(
        'realtime:ambulance_location',
        JSON.stringify({
          ambulanceId,
          latitude: input.latitude,
          longitude: input.longitude,
          accuracyMeters: input.accuracyMeters,
          sequenceNumber: input.sequenceNumber,
          serverTimestamp: serverNow.toISOString(),
        }),
      );
    } catch (err) {
      this.logger.warn(
        { ambulanceId, err: err instanceof Error ? err.message : String(err) },
        'Redis unavailable during GPS update; PostgreSQL last-known location preserved',
      );
    }

    this.metrics.gpsUpdatesTotal.inc({ outcome: 'accepted' });
    return { accepted: true, serverTimestamp: serverNow.toISOString() };
  }

  private async syncRedisGeo(ambulanceId: string, longitude: number, latitude: number): Promise<void> {
    try {
      await this.cacheRedis.geoadd('ambulances:geo:available', longitude, latitude, ambulanceId);
    } catch {
      // Redis GEO is a candidate hint only
    }
  }

  private async removeFromRedisGeo(ambulanceId: string): Promise<void> {
    try {
      await this.cacheRedis.zrem('ambulances:geo:available', ambulanceId);
    } catch {
      // Ignore Redis unavailability
    }
  }
}

@ApiTags('ambulances')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ambulances')
export class AmbulancesController {
  constructor(
    private readonly ambulancesService: AmbulancesService,
    private readonly authPolicy: AuthorizationPolicyService,
  ) {}

  @Get()
  @Roles(Role.DISPATCHER, Role.ADMIN, Role.CREW)
  @ApiOperation({ summary: 'List ambulances with freshness and availability status' })
  public list(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.ambulancesService.listAmbulances(Number(page) || 1, Number(pageSize) || 50);
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Register a new ambulance (Admin only)' })
  public register(
    @Body()
    body: {
      callSign: string;
      plateNumber: string;
      baseLatitude: number;
      baseLongitude: number;
      serviceRadiusKm?: number;
      capabilities?: string[];
    },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    return this.ambulancesService.registerAmbulance(body, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/availability')
  @Roles(Role.CREW, Role.DISPATCHER, Role.ADMIN)
  @ApiOperation({ summary: 'Update ambulance availability (blocked if active assignment exists)' })
  public updateAvailability(
    @Param('id') id: string,
    @Body() body: { status: AmbulanceStatus; expectedVersion: number; reason?: string },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    if (!this.authPolicy.canAccessAmbulance(actor, id)) {
      throw new ForbiddenException('Not authorized for this ambulance');
    }
    return this.ambulancesService.updateAvailability(
      id,
      body.status,
      Number(body.expectedVersion),
      actor,
      req.correlationId ?? 'unknown',
      body.reason,
    );
  }

  @Post(':id/location')
  @Roles(Role.CREW, Role.DISPATCHER, Role.ADMIN)
  @ApiOperation({ summary: 'Ingest monotonic GPS update for an ambulance' })
  public ingestLocation(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!this.authPolicy.canAccessAmbulance(actor, id)) {
      throw new ForbiddenException('Not authorized to report GPS for this ambulance');
    }
    const parsed = gpsUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.ambulancesService.ingestGpsLocation(id, parsed.data);
  }
}

@Module({
  controllers: [AmbulancesController],
  providers: [AmbulancesService],
  exports: [AmbulancesService],
})
export class AmbulancesModule {}

