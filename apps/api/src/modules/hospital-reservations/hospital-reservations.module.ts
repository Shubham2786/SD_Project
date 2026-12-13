import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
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
import { HospitalRecommendationView } from '@smart-ambulance/contracts';
import { executeInTransaction, lockRowsInOrder, Prisma } from '@smart-ambulance/database';
import {
  assertTransition,
  CapacityAwareHospitalStrategy,
  computeAvailableCapacity,
  EmergencyStateMachine,
  evaluateHospitalEligibility,
  HOSPITAL_RESERVATION_TRANSITIONS,
  HospitalRankingStrategy,
  LowestEtaHospitalStrategy,
  RankableHospitalCandidate,
} from '@smart-ambulance/domain';
import {
  ApiErrorCode,
  EmergencyStatus,
  HospitalReservationStatus,
  HospitalResourceType,
  Role,
} from '@smart-ambulance/types';
import {
  createHospitalReservationSchema,
  CreateHospitalReservationInput,
  patientObservationSchema,
  PatientObservationInput,
  versionedActionSchema,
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
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService } from '../database/persistence.module';
import { IntegrationsModule, ROUTING_PROVIDER, ResilientRoutingProxy } from '../integrations/integrations.module';
import { MetricsService } from '../metrics/metrics.module';
import { OutboxService } from '../outbox/outbox.module';

@Injectable()
export class HospitalReservationsService {
  private readonly strategies: Record<'CAPACITY_AWARE' | 'LOWEST_ETA', HospitalRankingStrategy> = {
    CAPACITY_AWARE: new CapacityAwareHospitalStrategy(),
    LOWEST_ETA: new LowestEtaHospitalStrategy(),
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly authPolicy: AuthorizationPolicyService,
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
    @Inject(ROUTING_PROVIDER) private readonly routing: ResilientRoutingProxy,
  ) {}

  public async recordObservations(
    emergencyId: string,
    input: PatientObservationInput,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const allowed = await this.authPolicy.canAccessEmergency(actor, emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this emergency');

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
      const emergency = await tx.emergency.findUnique({ where: { id: emergencyId } });
      if (!emergency) throw new NotFoundException('Emergency not found');
      if (emergency.version !== input.expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Emergency version mismatch: expected ${input.expectedVersion}, actual ${emergency.version}`,
        );
      }

      const obs = await tx.patientObservation.create({
        data: {
          emergencyId,
          recordedByUserId: actor.id,
          patientAgeEstimate: input.patientAgeEstimate ?? null,
          patientGenderHint: input.patientGenderHint ?? null,
          observedSymptoms: input.observedSymptoms,
          requiredFacilities: input.requiredFacilities,
          requiredResourceType: input.requiredResourceType,
          notes: input.notes ?? null,
        },
      });

      if (emergency.status === EmergencyStatus.PATIENT_PICKED_UP) {
        EmergencyStateMachine.assertTransition(
          EmergencyStatus.PATIENT_PICKED_UP,
          EmergencyStatus.HOSPITAL_SELECTION_PENDING,
          Role.CREW,
        );
        const updated = await tx.emergency.update({
          where: { id: emergencyId },
          data: { status: EmergencyStatus.HOSPITAL_SELECTION_PENDING, version: { increment: 1 } },
        });
        await tx.emergencyStateHistory.create({
          data: {
            emergencyId,
            fromState: EmergencyStatus.PATIENT_PICKED_UP,
            toState: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
            actorId: actor.id,
            actorRole: Role.CREW,
            version: updated.version,
          },
        });
      }

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.CREW,
        action: 'PATIENT_OBSERVATION_RECORDED',
        resourceType: 'PATIENT_OBSERVATION',
        resourceId: obs.id,
        emergencyId,
        correlationId,
        metadata: {
          requiredFacilities: input.requiredFacilities,
          requiredResourceType: input.requiredResourceType,
        },
      });

      return obs;
    });
  }

  /**
   * Recommends eligible partner hospitals using structured requirements and Strategy ranking.
   * Returns explicit `NO_SUITABLE_HOSPITAL` and escalates if zero hospitals qualify.
   */
  public async recommendHospitals(
    emergencyId: string,
    strategyName: 'CAPACITY_AWARE' | 'LOWEST_ETA' = 'CAPACITY_AWARE',
    actor: AuthenticatedUser,
    correlationId: string,
  ): Promise<{
    status: 'OK' | 'NO_SUITABLE_HOSPITAL';
    partnerReportedNotice: string;
    recommendations: HospitalRecommendationView[];
  }> {
    const allowed = await this.authPolicy.canAccessEmergency(actor, emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this emergency');

    const emergency = await this.prisma.emergency.findUnique({
      where: { id: emergencyId },
      include: {
        assignments: {
          where: { status: { in: ['ACCEPTED', 'ACTIVE'] } },
          include: { ambulance: true },
          take: 1,
        },
        observations: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!emergency) throw new NotFoundException('Emergency not found');

    const latestObs = emergency.observations[0];
    const requiredFacilities = latestObs?.requiredFacilities ?? [];
    const requiredResourceType =
      (latestObs?.requiredResourceType as HospitalResourceType) ??
      HospitalResourceType.EMERGENCY_BED;

    const originAmb = emergency.assignments[0]?.ambulance;
    const origin = {
      latitude: originAmb?.lastLatitude ?? emergency.latitude,
      longitude: originAmb?.lastLongitude ?? emergency.longitude,
    };

    const hospitals = await this.prisma.hospital.findMany({
      include: { facilities: true, capacities: true },
    });

    const now = new Date();
    const maxCapacityAgeSeconds = 3600;
    const eligible: RankableHospitalCandidate[] = [];

    for (const hosp of hospitals) {
      const bucket = hosp.capacities.find((c) => c.resourceType === requiredResourceType);
      if (!bucket) continue;

      const evalRes = evaluateHospitalEligibility(
        {
          id: hosp.id,
          name: hosp.name,
          isActive: hosp.isActive,
          facilities: hosp.facilities.map((f) => f.facility),
          resourceType: requiredResourceType,
          totalCapacity: bucket.totalCapacity,
          occupiedCapacity: bucket.occupiedCapacity,
          reservedCapacity: bucket.reservedCapacity,
          unavailableCapacity: bucket.unavailableCapacity,
          capacityUpdatedAt: bucket.lastUpdatedAt,
        },
        {
          now,
          maxCapacityAgeSeconds,
          requiredFacilities,
          requiredResourceType,
        },
      );

      if (!evalRes.eligible) continue;

      const route = await this.routing.estimateRoute(origin, {
        latitude: hosp.latitude,
        longitude: hosp.longitude,
      });

      eligible.push({
        hospitalId: hosp.id,
        hospitalName: hosp.name,
        distanceKm: route.distanceKm,
        etaSeconds: route.durationSeconds,
        etaApproximate: route.approximate,
        availableCapacity: computeAvailableCapacity(bucket),
        matchedFacilities: hosp.facilities.map((f) => f.facility),
        dataAgeSeconds: Math.max(0, (now.getTime() - bucket.lastUpdatedAt.getTime()) / 1000),
      });
    }

    const partnerReportedNotice =
      'Hospital capacities and facilities are partner-reported and require hospital reservation confirmation.';

    if (eligible.length === 0) {
      await this.prisma.emergency.update({
        where: { id: emergencyId },
        data: {
          escalationRequired: true,
          escalationReason: 'NO_SUITABLE_HOSPITAL matching required facilities and capacity',
          escalatedAt: new Date(),
        },
      });
      await this.audit.recordStandalone({
        actorId: actor.id,
        actorRole: actor.roles[0] ?? Role.CREW,
        action: 'NO_SUITABLE_HOSPITAL',
        resourceType: 'EMERGENCY',
        resourceId: emergencyId,
        emergencyId,
        correlationId,
        metadata: { requiredFacilities, requiredResourceType },
      });
      return {
        status: 'NO_SUITABLE_HOSPITAL',
        partnerReportedNotice,
        recommendations: [],
      };
    }

    const strategy = this.strategies[strategyName] ?? this.strategies.CAPACITY_AWARE;
    const ranked = strategy.rank(eligible).slice(0, 5);

    await this.prisma.hospitalRecommendation.createMany({
      data: ranked.map((r, idx) => ({
        emergencyId,
        hospitalId: r.hospitalId,
        strategyName: strategy.name,
        rankOrder: idx + 1,
        score: r.score,
        etaSeconds: r.etaSeconds,
        etaApprox: r.etaApproximate,
        explanation: r.explanation,
      })),
    });

    return {
      status: 'OK',
      partnerReportedNotice,
      recommendations: ranked.map((r) => {
        const hosp = hospitals.find((h) => h.id === r.hospitalId)!;
        const bucket = hosp.capacities.find((c) => c.resourceType === requiredResourceType)!;
        return {
          hospitalId: r.hospitalId,
          hospitalName: r.hospitalName,
          etaSeconds: r.etaSeconds,
          etaApproximate: r.etaApproximate,
          distanceKm: r.distanceKm,
          resourceType: requiredResourceType,
          availableCapacity: r.availableCapacity,
          matchedFacilities: r.matchedFacilities,
          score: r.score,
          explanation: r.explanation,
          partnerReportedNotice,
          dataUpdatedAt: bucket.lastUpdatedAt.toISOString(),
        };
      }),
    };
  }

  /**
   * Atomically reserves 1 bed/bay in `HospitalCapacity` and creates `HospitalReservation`.
   * Strict Global Lock Order: Emergency -> HospitalCapacity (sorted IDs) -> HospitalReservation.
   */
  public async reserveHospital(
    emergencyId: string,
    input: CreateHospitalReservationInput,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const allowed = await this.authPolicy.canAccessEmergency(actor, emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this emergency');

    const actorRole = actor.roles.includes(Role.DISPATCHER) ? Role.DISPATCHER : Role.CREW;

    try {
      return await executeInTransaction(
        this.prisma,
        async (tx) => {
          await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
          const emergency = await tx.emergency.findUnique({
            where: { id: emergencyId },
            include: {
              hospitalReservations: {
                where: { status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] } },
              },
            },
          });
          if (!emergency) throw new NotFoundException('Emergency not found');
          if (emergency.version !== input.expectedVersion) {
            throw new DomainConflictException(
              ApiErrorCode.VERSION_CONFLICT,
              `Emergency version mismatch: expected ${input.expectedVersion}, actual ${emergency.version}`,
            );
          }

          const targetBucket = await tx.hospitalCapacity.findUnique({
            where: {
              hospitalId_resourceType: {
                hospitalId: input.hospitalId,
                resourceType: input.resourceType,
              },
            },
          });
          if (!targetBucket) {
            throw new NotFoundException('Requested hospital capacity bucket not found');
          }

          const existingRes = emergency.hospitalReservations[0];
          const bucketIdsToLock = [targetBucket.id];
          let existingBucketId: string | null = null;

          if (existingRes) {
            const existingBucket = await tx.hospitalCapacity.findUnique({
              where: {
                hospitalId_resourceType: {
                  hospitalId: existingRes.hospitalId,
                  resourceType: existingRes.resourceType,
                },
              },
            });
            if (existingBucket) {
              existingBucketId = existingBucket.id;
              bucketIdsToLock.push(existingBucket.id);
            }
          }

          // Lock all involved HospitalCapacity rows in ascending ID order
          await lockRowsInOrder(tx, 'hospital_capacities', bucketIdsToLock);
          if (existingRes) {
            await lockRowsInOrder(tx, 'hospital_reservations', [existingRes.id]);
          }

          const lockedTarget = await tx.hospitalCapacity.findUniqueOrThrow({
            where: { id: targetBucket.id },
          });
          const available = computeAvailableCapacity(lockedTarget);
          if (available < 1) {
            this.metrics.hospitalReservationConflictsTotal.inc();
            throw new DomainConflictException(
              ApiErrorCode.CAPACITY_EXHAUSTED,
              'Selected hospital has no remaining available capacity for this resource type',
            );
          }

          // Controlled replacement if rerouting an active reservation
          if (existingRes && existingBucketId) {
            assertTransition(
              'HospitalReservation',
              HOSPITAL_RESERVATION_TRANSITIONS,
              existingRes.status as HospitalReservationStatus,
              HospitalReservationStatus.RELEASED,
              actorRole,
            );
            await tx.hospitalReservation.update({
              where: { id: existingRes.id },
              data: {
                status: HospitalReservationStatus.RELEASED,
                releasedAt: new Date(),
                reason: 'Replaced by new hospital selection',
                version: { increment: 1 },
              },
            });
            await tx.hospitalCapacity.update({
              where: { id: existingBucketId },
              data: {
                reservedCapacity: { decrement: 1 },
                version: { increment: 1 },
              },
            });
          }

          if (emergency.status !== EmergencyStatus.HOSPITAL_SELECTION_PENDING && !existingRes) {
            EmergencyStateMachine.assertTransition(
              emergency.status as EmergencyStatus,
              EmergencyStatus.HOSPITAL_RESERVED,
              actorRole,
            );
          }

          await tx.hospitalCapacity.update({
            where: { id: lockedTarget.id },
            data: {
              reservedCapacity: { increment: 1 },
              version: { increment: 1 },
            },
          });

          const expiresAt = new Date(
            Date.now() + this.config.HOSPITAL_ACK_WINDOW_SECONDS * 1000,
          );
          const reservation = await tx.hospitalReservation.create({
            data: {
              emergencyId,
              hospitalId: input.hospitalId,
              resourceType: input.resourceType,
              status: HospitalReservationStatus.PENDING_ACKNOWLEDGMENT,
              expiresAt,
            },
          });

          const updatedEmg = await tx.emergency.update({
            where: { id: emergencyId },
            data: {
              status: EmergencyStatus.HOSPITAL_RESERVED,
              hospitalAckOverdue: false,
              version: { increment: 1 },
            },
          });

          await tx.emergencyStateHistory.create({
            data: {
              emergencyId,
              fromState: emergency.status,
              toState: EmergencyStatus.HOSPITAL_RESERVED,
              actorId: actor.id,
              actorRole,
              version: updatedEmg.version,
            },
          });

          await this.audit.recordInTx(tx, {
            actorId: actor.id,
            actorRole,
            action: 'HOSPITAL_RESERVATION_CREATED',
            resourceType: 'HOSPITAL_RESERVATION',
            resourceId: reservation.id,
            emergencyId,
            correlationId,
            metadata: { hospitalId: input.hospitalId, resourceType: input.resourceType },
          });

          await this.outbox.enqueueInTx(tx, {
            eventType: 'HospitalReserved',
            aggregateType: 'HOSPITAL_RESERVATION',
            aggregateId: reservation.id,
            payload: {
              reservationId: reservation.id,
              emergencyId,
              hospitalId: input.hospitalId,
              expiresAt: expiresAt.toISOString(),
            },
          });

          return reservation;
        },
        { onRetry: () => this.metrics.deadlockRetriesTotal.inc() },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        this.metrics.hospitalReservationConflictsTotal.inc();
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          'Concurrent hospital reservation already exists for this emergency',
        );
      }
      throw err;
    }
  }

  public async acceptReservation(
    reservationId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const pre = await this.prisma.hospitalReservation.findUnique({
      where: { id: reservationId },
    });
    if (!pre) throw new NotFoundException('Hospital reservation not found');

    if (!this.authPolicy.canAccessHospital(actor, pre.hospitalId)) {
      throw new ForbiddenException('Not authorized to confirm reservations for this hospital');
    }

    const actorRole = actor.roles.includes(Role.DISPATCHER)
      ? Role.DISPATCHER
      : Role.HOSPITAL_STAFF;

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      await lockRowsInOrder(tx, 'hospital_reservations', [reservationId]);

      const res = await tx.hospitalReservation.findUniqueOrThrow({ where: { id: reservationId } });
      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: res.emergencyId } });

      if (res.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Reservation version mismatch: expected ${expectedVersion}, actual ${res.version}`,
        );
      }
      if (res.status !== HospitalReservationStatus.PENDING_ACKNOWLEDGMENT) {
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          `Reservation is ${res.status}, cannot confirm`,
        );
      }
      if (res.expiresAt.getTime() <= Date.now()) {
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          'Hospital reservation acknowledgment window expired',
        );
      }

      assertTransition(
        'HospitalReservation',
        HOSPITAL_RESERVATION_TRANSITIONS,
        res.status as HospitalReservationStatus,
        HospitalReservationStatus.CONFIRMED,
        actorRole,
      );
      EmergencyStateMachine.assertTransition(
        emg.status as EmergencyStatus,
        EmergencyStatus.HOSPITAL_CONFIRMED,
        actorRole,
      );

      const updatedRes = await tx.hospitalReservation.update({
        where: { id: res.id },
        data: {
          status: HospitalReservationStatus.CONFIRMED,
          confirmedAt: new Date(),
          version: { increment: 1 },
        },
      });

      const updatedEmg = await tx.emergency.update({
        where: { id: emg.id },
        data: {
          status: EmergencyStatus.HOSPITAL_CONFIRMED,
          hospitalAckOverdue: false,
          escalationRequired: false,
          version: { increment: 1 },
        },
      });

      await tx.emergencyStateHistory.create({
        data: {
          emergencyId: emg.id,
          fromState: emg.status,
          toState: EmergencyStatus.HOSPITAL_CONFIRMED,
          actorId: actor.id,
          actorRole,
          version: updatedEmg.version,
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole,
        action: 'HOSPITAL_RESERVATION_CONFIRMED',
        resourceType: 'HOSPITAL_RESERVATION',
        resourceId: res.id,
        emergencyId: emg.id,
        correlationId,
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'HospitalConfirmed',
        aggregateType: 'HOSPITAL_RESERVATION',
        aggregateId: res.id,
        payload: { reservationId: res.id, emergencyId: emg.id, hospitalId: res.hospitalId },
      });

      return updatedRes;
    });
  }

  public async rejectReservation(
    reservationId: string,
    expectedVersion: number,
    reason: string | undefined,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const pre = await this.prisma.hospitalReservation.findUnique({
      where: { id: reservationId },
    });
    if (!pre) throw new NotFoundException('Hospital reservation not found');
    if (!this.authPolicy.canAccessHospital(actor, pre.hospitalId)) {
      throw new ForbiddenException('Not authorized to reject reservations for this hospital');
    }

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      const bucket = await tx.hospitalCapacity.findUniqueOrThrow({
        where: {
          hospitalId_resourceType: {
            hospitalId: pre.hospitalId,
            resourceType: pre.resourceType,
          },
        },
      });
      await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
      await lockRowsInOrder(tx, 'hospital_reservations', [reservationId]);

      const res = await tx.hospitalReservation.findUniqueOrThrow({ where: { id: reservationId } });
      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: res.emergencyId } });

      if (res.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Reservation version mismatch: expected ${expectedVersion}, actual ${res.version}`,
        );
      }

      assertTransition(
        'HospitalReservation',
        HOSPITAL_RESERVATION_TRANSITIONS,
        res.status as HospitalReservationStatus,
        HospitalReservationStatus.REJECTED,
        Role.HOSPITAL_STAFF,
      );

      const updatedRes = await tx.hospitalReservation.update({
        where: { id: res.id },
        data: {
          status: HospitalReservationStatus.REJECTED,
          releasedAt: new Date(),
          reason: reason ?? 'Hospital rejected reservation',
          version: { increment: 1 },
        },
      });

      await tx.hospitalCapacity.update({
        where: { id: bucket.id },
        data: { reservedCapacity: { decrement: 1 }, version: { increment: 1 } },
      });

      const updatedEmg = await tx.emergency.update({
        where: { id: emg.id },
        data: {
          status: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
          escalationRequired: true,
          escalationReason: `Hospital rejected reservation: ${reason ?? 'capacity unavailable'}`,
          escalatedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await tx.emergencyStateHistory.create({
        data: {
          emergencyId: emg.id,
          fromState: emg.status,
          toState: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
          actorId: actor.id,
          actorRole: Role.HOSPITAL_STAFF,
          reason: reason ?? 'Hospital rejected reservation',
          version: updatedEmg.version,
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: Role.HOSPITAL_STAFF,
        action: 'HOSPITAL_RESERVATION_REJECTED',
        resourceType: 'HOSPITAL_RESERVATION',
        resourceId: res.id,
        emergencyId: emg.id,
        correlationId,
        metadata: { reason: reason ?? null },
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'HospitalRejected',
        aggregateType: 'HOSPITAL_RESERVATION',
        aggregateId: res.id,
        payload: { reservationId: res.id, emergencyId: emg.id, hospitalId: res.hospitalId },
      });

      return updatedRes;
    });
  }

  /**
   * Releases an overdue PENDING_ACKNOWLEDGMENT reservation exactly once.
   * Never expires CONFIRMED reservations while a patient is in transport.
   */
  public async expirePendingReservation(reservationId: string): Promise<{ expired: boolean }> {
    const pre = await this.prisma.hospitalReservation.findUnique({ where: { id: reservationId } });
    if (!pre || pre.status !== HospitalReservationStatus.PENDING_ACKNOWLEDGMENT) {
      return { expired: false };
    }

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      const bucket = await tx.hospitalCapacity.findUniqueOrThrow({
        where: {
          hospitalId_resourceType: {
            hospitalId: pre.hospitalId,
            resourceType: pre.resourceType,
          },
        },
      });
      await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
      await lockRowsInOrder(tx, 'hospital_reservations', [reservationId]);

      const res = await tx.hospitalReservation.findUniqueOrThrow({ where: { id: reservationId } });
      if (
        res.status !== HospitalReservationStatus.PENDING_ACKNOWLEDGMENT ||
        res.expiresAt.getTime() > Date.now()
      ) {
        return { expired: false };
      }

      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: res.emergencyId } });

      await tx.hospitalReservation.update({
        where: { id: res.id },
        data: {
          status: HospitalReservationStatus.EXPIRED,
          releasedAt: new Date(),
          reason: 'Hospital acknowledgment deadline exceeded',
          version: { increment: 1 },
        },
      });

      await tx.hospitalCapacity.update({
        where: { id: bucket.id },
        data: { reservedCapacity: { decrement: 1 }, version: { increment: 1 } },
      });

      const updatedEmg = await tx.emergency.update({
        where: { id: emg.id },
        data: {
          status: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
          hospitalAckOverdue: true,
          escalationRequired: true,
          escalationReason: 'Hospital acknowledgment overdue; reroute or coordinate manually',
          escalatedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await tx.emergencyStateHistory.create({
        data: {
          emergencyId: emg.id,
          fromState: emg.status,
          toState: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
          actorId: null,
          actorRole: 'SYSTEM',
          reason: 'Hospital acknowledgment deadline expired',
          version: updatedEmg.version,
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: null,
        actorRole: 'SYSTEM',
        action: 'HOSPITAL_RESERVATION_EXPIRED',
        resourceType: 'HOSPITAL_RESERVATION',
        resourceId: res.id,
        emergencyId: emg.id,
        correlationId: 'hospital-deadline-worker',
      });

      return { expired: true };
    });
  }
}

@ApiTags('hospital-reservations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class HospitalReservationsController {
  constructor(private readonly service: HospitalReservationsService) {}

  @Post('emergencies/:id/observations')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Record structured patient observations & facility requirements' })
  public recordObservations(
    @Param('id') emergencyId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = patientObservationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.service.recordObservations(
      emergencyId,
      parsed.data,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Get('emergencies/:id/hospital-recommendations')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Compute ranked partner-reported hospital shortlist' })
  public recommend(
    @Param('id') emergencyId: string,
    @Query('strategy') strategy: 'CAPACITY_AWARE' | 'LOWEST_ETA' = 'CAPACITY_AWARE',
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    return this.service.recommendHospitals(
      emergencyId,
      strategy,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post('emergencies/:id/hospital-reservations')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Atomically reserve hospital capacity bed/bay' })
  public reserve(
    @Param('id') emergencyId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = createHospitalReservationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.service.reserveHospital(
      emergencyId,
      parsed.data,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post('hospital-reservations/:id/accept')
  @Roles(Role.HOSPITAL_STAFF, Role.DISPATCHER)
  @ApiOperation({ summary: 'Confirm incoming hospital reservation' })
  public accept(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.service.acceptReservation(
      id,
      parsed.data.expectedVersion,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post('hospital-reservations/:id/reject')
  @Roles(Role.HOSPITAL_STAFF, Role.DISPATCHER)
  @ApiOperation({ summary: 'Reject incoming hospital reservation and release capacity' })
  public reject(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.service.rejectReservation(
      id,
      parsed.data.expectedVersion,
      parsed.data.reason,
      actor,
      req.correlationId ?? 'unknown',
    );
  }
}

@Module({
  imports: [IntegrationsModule],
  controllers: [HospitalReservationsController],
  providers: [HospitalReservationsService],
  exports: [HospitalReservationsService],
})
export class HospitalReservationsModule {}

