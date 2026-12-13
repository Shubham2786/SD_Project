import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HospitalCapacityBucketView } from '@smart-ambulance/contracts';
import { executeInTransaction, lockRowsInOrder } from '@smart-ambulance/database';
import { computeAvailableCapacity } from '@smart-ambulance/domain';
import { ApiErrorCode, HospitalResourceType, Role } from '@smart-ambulance/types';
import {
  updateHospitalCapacitySchema,
  UpdateHospitalCapacityInput,
  updateHospitalFacilitiesSchema,
  UpdateHospitalFacilitiesInput,
} from '@smart-ambulance/validation';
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
import { PrismaService } from '../database/persistence.module';
import { MetricsService } from '../metrics/metrics.module';
import { OutboxService } from '../outbox/outbox.module';

@Injectable()
export class HospitalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly metrics: MetricsService,
  ) {}

  public async listHospitals() {
    const hospitals = await this.prisma.hospital.findMany({
      orderBy: { name: 'asc' },
      include: {
        facilities: true,
        capacities: true,
      },
    });

    return hospitals.map((h) => ({
      id: h.id,
      code: h.code,
      name: h.name,
      address: h.address,
      latitude: h.latitude,
      longitude: h.longitude,
      isActive: h.isActive,
      facilities: h.facilities.map((f) => f.facility),
      capacities: h.capacities.map((c): HospitalCapacityBucketView => ({
        id: c.id,
        hospitalId: c.hospitalId,
        resourceType: c.resourceType as HospitalResourceType,
        totalCapacity: c.totalCapacity,
        occupiedCapacity: c.occupiedCapacity,
        reservedCapacity: c.reservedCapacity,
        unavailableCapacity: c.unavailableCapacity,
        availableCapacity: computeAvailableCapacity(c),
        version: c.version,
        reconciliationConflict: c.reconciliationConflict,
        lastUpdatedAt: c.lastUpdatedAt.toISOString(),
      })),
    }));
  }

  public async registerHospital(
    input: {
      code: string;
      name: string;
      address: string;
      latitude: number;
      longitude: number;
      facilities?: string[];
      initialCapacities?: Array<{ resourceType: HospitalResourceType; totalCapacity: number }>;
    },
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const hospital = await tx.hospital.create({
        data: {
          code: input.code,
          name: input.name,
          address: input.address,
          latitude: input.latitude,
          longitude: input.longitude,
          facilities: {
            create: (input.facilities ?? ['ED']).map((f) => ({ facility: f })),
          },
          capacities: {
            create: (
              input.initialCapacities ?? [
                { resourceType: HospitalResourceType.EMERGENCY_BED, totalCapacity: 10 },
                { resourceType: HospitalResourceType.ICU_BED, totalCapacity: 4 },
              ]
            ).map((cap) => ({
              resourceType: cap.resourceType,
              totalCapacity: cap.totalCapacity,
              occupiedCapacity: 0,
              reservedCapacity: 0,
              unavailableCapacity: 0,
            })),
          },
        },
        include: { facilities: true, capacities: true },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.ADMIN,
        action: 'HOSPITAL_REGISTERED',
        resourceType: 'HOSPITAL',
        resourceId: hospital.id,
        correlationId,
      });

      return hospital;
    });
  }

  /**
   * Updates hospital capacity buckets without overwriting active `reservedCapacity`.
   * If the newly reported total is smaller than `occupied + reserved + unavailable`,
   * flags a reconciliation conflict and escalates rather than silently deleting reservations.
   */
  public async updateCapacity(
    hospitalId: string,
    input: UpdateHospitalCapacityInput,
    actor: AuthenticatedUser,
    correlationId: string,
  ): Promise<HospitalCapacityBucketView> {
    const result = await executeInTransaction(this.prisma, async (tx) => {
      const bucket = await tx.hospitalCapacity.findUnique({
        where: {
          hospitalId_resourceType: {
            hospitalId,
            resourceType: input.resourceType,
          },
        },
      });
      if (!bucket) {
        throw new NotFoundException(`Capacity bucket ${input.resourceType} not found for hospital`);
      }

      await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
      const locked = await tx.hospitalCapacity.findUniqueOrThrow({ where: { id: bucket.id } });

      if (locked.version !== input.expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Hospital capacity version mismatch: expected ${input.expectedVersion}, actual ${locked.version}`,
        );
      }

      const committedSum =
        input.occupiedCapacity + locked.reservedCapacity + input.unavailableCapacity;

      if (committedSum > input.totalCapacity) {
        this.metrics.hospitalReservationConflictsTotal.inc();
        await tx.hospitalCapacity.update({
          where: { id: locked.id },
          data: {
            reconciliationConflict: true,
            version: { increment: 1 },
          },
        });

        await this.audit.recordInTx(tx, {
          actorId: actor.id,
          actorRole: actor.roles[0] ?? Role.HOSPITAL_STAFF,
          action: 'HOSPITAL_CAPACITY_RECONCILIATION_CONFLICT',
          resourceType: 'HOSPITAL_CAPACITY',
          resourceId: locked.id,
          correlationId,
          metadata: {
            hospitalId,
            resourceType: input.resourceType,
            reportedTotal: input.totalCapacity,
            occupied: input.occupiedCapacity,
            activeReserved: locked.reservedCapacity,
            unavailable: input.unavailableCapacity,
          },
        });

        await this.outbox.enqueueInTx(tx, {
          eventType: 'HospitalCapacityConflictDetected',
          aggregateType: 'HOSPITAL_RESERVATION',
          aggregateId: hospitalId,
          payload: {
            hospitalId,
            resourceType: input.resourceType,
            activeReserved: locked.reservedCapacity,
            reportedTotal: input.totalCapacity,
          },
        });

        return { conflict: true as const, activeReserved: locked.reservedCapacity };
      }

      const updated = await tx.hospitalCapacity.update({
        where: { id: locked.id },
        data: {
          totalCapacity: input.totalCapacity,
          occupiedCapacity: input.occupiedCapacity,
          unavailableCapacity: input.unavailableCapacity,
          reconciliationConflict: false,
          lastUpdatedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.HOSPITAL_STAFF,
        action: 'HOSPITAL_CAPACITY_UPDATED',
        resourceType: 'HOSPITAL_CAPACITY',
        resourceId: updated.id,
        correlationId,
        metadata: {
          hospitalId,
          resourceType: input.resourceType,
          totalCapacity: updated.totalCapacity,
          occupiedCapacity: updated.occupiedCapacity,
          reservedCapacity: updated.reservedCapacity,
          unavailableCapacity: updated.unavailableCapacity,
          version: updated.version,
        },
      });

      return { conflict: false as const, updated };
    });

    if (result.conflict) {
      throw new DomainConflictException(
        ApiErrorCode.CAPACITY_RECONCILIATION_CONFLICT,
        `Reported capacity conflicts with ${result.activeReserved} active reserved bed(s); reconciliation conflict flagged for escalation`,
        false,
        { activeReserved: result.activeReserved },
      );
    }

    const u = result.updated;
    return {
      id: u.id,
      hospitalId: u.hospitalId,
      resourceType: u.resourceType as HospitalResourceType,
      totalCapacity: u.totalCapacity,
      occupiedCapacity: u.occupiedCapacity,
      reservedCapacity: u.reservedCapacity,
      unavailableCapacity: u.unavailableCapacity,
      availableCapacity: computeAvailableCapacity(u),
      version: u.version,
      reconciliationConflict: u.reconciliationConflict,
      lastUpdatedAt: u.lastUpdatedAt.toISOString(),
    };
  }

  public async updateFacilities(
    hospitalId: string,
    input: UpdateHospitalFacilitiesInput,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const hospital = await this.prisma.hospital.findUnique({ where: { id: hospitalId } });
    if (!hospital) throw new NotFoundException('Hospital not found');

    const normalized = [...new Set(input.facilities.map((f) => f.trim().toUpperCase()).filter(Boolean))];
    await this.prisma.$transaction(async (tx) => {
      await tx.hospitalFacility.deleteMany({ where: { hospitalId } });
      if (normalized.length > 0) {
        await tx.hospitalFacility.createMany({
          data: normalized.map((facility) => ({ hospitalId, facility })),
        });
      }
      await tx.hospital.update({
        where: { id: hospitalId },
        data: { updatedAt: new Date() },
      });
      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.HOSPITAL_STAFF,
        action: 'HOSPITAL_FACILITIES_UPDATED',
        resourceType: 'HOSPITAL',
        resourceId: hospitalId,
        correlationId,
        metadata: { facilities: normalized },
      });
    });

    return { hospitalId, facilities: normalized, updatedAt: new Date().toISOString() };
  }
}

@ApiTags('hospitals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('hospitals')
export class HospitalsController {
  constructor(
    private readonly hospitalsService: HospitalsService,
    private readonly authPolicy: AuthorizationPolicyService,
  ) {}

  @Get()
  @Roles(Role.DISPATCHER, Role.ADMIN, Role.CREW, Role.HOSPITAL_STAFF)
  @ApiOperation({ summary: 'List hospitals with partner-reported facilities and capacity buckets' })
  public list() {
    return this.hospitalsService.listHospitals();
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Register a partner hospital (Admin only)' })
  public register(
    @Body()
    body: {
      code: string;
      name: string;
      address: string;
      latitude: number;
      longitude: number;
      facilities?: string[];
      initialCapacities?: Array<{ resourceType: HospitalResourceType; totalCapacity: number }>;
    },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    return this.hospitalsService.registerHospital(body, actor, req.correlationId ?? 'unknown');
  }

  @Patch(':id/capacity')
  @Roles(Role.HOSPITAL_STAFF, Role.ADMIN, Role.DISPATCHER)
  @ApiOperation({ summary: 'Update hospital capacity bucket (preserves active reservations)' })
  public updateCapacity(
    @Param('id') hospitalId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    if (!this.authPolicy.canAccessHospital(actor, hospitalId)) {
      throw new ForbiddenException('Not authorized to manage this hospital capacity');
    }
    const parsed = updateHospitalCapacitySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.hospitalsService.updateCapacity(
      hospitalId,
      parsed.data,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Patch(':id/facilities')
  @Roles(Role.HOSPITAL_STAFF, Role.ADMIN, Role.DISPATCHER)
  @ApiOperation({ summary: 'Update partner-reported hospital facilities' })
  public updateFacilities(
    @Param('id') hospitalId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    if (!this.authPolicy.canAccessHospital(actor, hospitalId)) {
      throw new ForbiddenException('Not authorized to manage this hospital facilities');
    }
    const parsed = updateHospitalFacilitiesSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.hospitalsService.updateFacilities(
      hospitalId,
      parsed.data,
      actor,
      req.correlationId ?? 'unknown',
    );
  }
}

@Module({
  controllers: [HospitalsController],
  providers: [HospitalsService],
  exports: [HospitalsService],
})
export class HospitalsModule {}

