import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { executeInTransaction, lockRowsInOrder } from '@smart-ambulance/database';
import {
  AmbulanceStateMachine,
  ASSIGNMENT_TRANSITIONS,
  assertTransition,
  EmergencyStateMachine,
  HOSPITAL_RESERVATION_TRANSITIONS,
} from '@smart-ambulance/domain';
import {
  AmbulanceStatus,
  ApiErrorCode,
  AssignmentStatus,
  EmergencyStatus,
  HospitalReservationStatus,
  Role,
  TripStatus,
} from '@smart-ambulance/types';
import { versionedActionSchema } from '@smart-ambulance/validation';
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
export class TripsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly authPolicy: AuthorizationPolicyService,
    private readonly metrics: MetricsService,
  ) {}

  public async arrivePickup(
    tripId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    return this.transitionTripStep(
      tripId,
      expectedVersion,
      actor,
      correlationId,
      EmergencyStatus.ARRIVED_AT_PICKUP,
      AmbulanceStatus.AT_PICKUP,
      TripStatus.AT_PICKUP,
      'arrivedPickupAt',
      'TRIP_ARRIVED_AT_PICKUP',
    );
  }

  public async confirmPickup(
    tripId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    return this.transitionTripStep(
      tripId,
      expectedVersion,
      actor,
      correlationId,
      EmergencyStatus.PATIENT_PICKED_UP,
      AmbulanceStatus.TRANSPORTING,
      TripStatus.PATIENT_PICKED_UP,
      'pickedUpAt',
      'TRIP_PATIENT_PICKED_UP',
    );
  }

  public async arriveHospital(
    tripId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    return this.transitionTripStep(
      tripId,
      expectedVersion,
      actor,
      correlationId,
      EmergencyStatus.ARRIVED_AT_HOSPITAL,
      AmbulanceStatus.AT_HOSPITAL,
      TripStatus.AT_HOSPITAL,
      'arrivedHospitalAt',
      'TRIP_ARRIVED_AT_HOSPITAL',
    );
  }

  public async recordHandover(
    tripId: string,
    expectedVersion: number,
    notes: string | undefined,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const pre = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!pre) throw new NotFoundException('Trip not found');

    const allowed = await this.authPolicy.canAccessEmergency(actor, pre.emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this trip');

    const isHospital = actor.roles.includes(Role.HOSPITAL_STAFF);
    const isDispatcher = actor.roles.includes(Role.DISPATCHER);
    const actorRole = isDispatcher ? Role.DISPATCHER : isHospital ? Role.HOSPITAL_STAFF : Role.CREW;

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      await lockRowsInOrder(tx, 'ambulances', [pre.ambulanceId]);
      await lockRowsInOrder(tx, 'trips', [tripId]);

      const trip = await tx.trip.findUniqueOrThrow({ where: { id: tripId } });
      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: trip.emergencyId } });
      const amb = await tx.ambulance.findUniqueOrThrow({ where: { id: trip.ambulanceId } });

      if (trip.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Trip version mismatch: expected ${expectedVersion}, actual ${trip.version}`,
        );
      }

      if (emg.status === EmergencyStatus.ARRIVED_AT_HOSPITAL) {
        EmergencyStateMachine.assertTransition(
          EmergencyStatus.ARRIVED_AT_HOSPITAL,
          EmergencyStatus.HANDOVER_PENDING,
          actorRole,
        );
        AmbulanceStateMachine.assertTransition(
          amb.status as AmbulanceStatus,
          AmbulanceStatus.HANDOVER_PENDING,
          actorRole,
        );
        const updatedEmg = await tx.emergency.update({
          where: { id: emg.id },
          data: { status: EmergencyStatus.HANDOVER_PENDING, version: { increment: 1 } },
        });
        await tx.ambulance.update({
          where: { id: amb.id },
          data: { status: AmbulanceStatus.HANDOVER_PENDING, version: { increment: 1 } },
        });
        await tx.emergencyStateHistory.create({
          data: {
            emergencyId: emg.id,
            fromState: emg.status,
            toState: EmergencyStatus.HANDOVER_PENDING,
            actorId: actor.id,
            actorRole,
            version: updatedEmg.version,
          },
        });
      }

      const existingHandover = await tx.handover.findUnique({ where: { tripId } });
      const now = new Date();
      const handover = existingHandover
        ? await tx.handover.update({
            where: { id: existingHandover.id },
            data: {
              hospitalStaffUserId: isHospital ? actor.id : existingHandover.hospitalStaffUserId,
              hospitalAcknowledgedAt: isHospital ? now : existingHandover.hospitalAcknowledgedAt,
              crewConfirmedAt: actorRole === Role.CREW ? now : existingHandover.crewConfirmedAt,
              dispatcherOverrideBy: isDispatcher ? actor.id : existingHandover.dispatcherOverrideBy,
              notes: notes ?? existingHandover.notes,
            },
          })
        : await tx.handover.create({
            data: {
              tripId,
              crewUserId: actor.id,
              hospitalStaffUserId: isHospital ? actor.id : null,
              hospitalAcknowledgedAt: isHospital ? now : null,
              crewConfirmedAt: actorRole === Role.CREW ? now : null,
              dispatcherOverrideBy: isDispatcher ? actor.id : null,
              notes: notes ?? null,
            },
          });

      const updatedTrip = await tx.trip.update({
        where: { id: tripId },
        data: {
          status: TripStatus.HANDOVER_PENDING,
          handoverAt: trip.handoverAt ?? now,
          version: { increment: 1 },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole,
        action: 'TRIP_HANDOVER_RECORDED',
        resourceType: 'HANDOVER',
        resourceId: handover.id,
        emergencyId: emg.id,
        correlationId,
      });

      return { trip: updatedTrip, handover };
    });
  }

  /**
   * Idempotent atomic trip completion.
   * Converts hospital reservation into occupancy exactly once, releases ambulance if ready,
   * closes assignment, revokes tracking tokens, and writes Audit + Outbox.
   */
  public async completeTrip(
    tripId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const pre = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!pre) throw new NotFoundException('Trip not found');

    const allowed = await this.authPolicy.canAccessEmergency(actor, pre.emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized to complete this trip');

    const actorRole = actor.roles.includes(Role.DISPATCHER) ? Role.DISPATCHER : Role.CREW;

    return executeInTransaction(
      this.prisma,
      async (tx) => {
        await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
        await lockRowsInOrder(tx, 'ambulances', [pre.ambulanceId]);
        await lockRowsInOrder(tx, 'ambulance_assignments', [pre.assignmentId]);
        await lockRowsInOrder(tx, 'trips', [tripId]);

        const trip = await tx.trip.findUniqueOrThrow({
          where: { id: tripId },
          include: { handover: true },
        });

        // Idempotent replay: repeated completion requests do not duplicate side effects
        if (trip.status === TripStatus.COMPLETED) {
          return { trip, alreadyCompleted: true };
        }

        if (trip.version !== expectedVersion) {
          throw new DomainConflictException(
            ApiErrorCode.VERSION_CONFLICT,
            `Trip version mismatch: expected ${expectedVersion}, actual ${trip.version}`,
          );
        }

        const emg = await tx.emergency.findUniqueOrThrow({ where: { id: trip.emergencyId } });
        const amb = await tx.ambulance.findUniqueOrThrow({
          where: { id: trip.ambulanceId },
          include: { crew: { where: { endedAt: null, isReady: true } } },
        });
        const assign = await tx.ambulanceAssignment.findUniqueOrThrow({
          where: { id: trip.assignmentId },
        });

        if (
          !trip.handover ||
          (!trip.handover.hospitalAcknowledgedAt && !trip.handover.dispatcherOverrideBy)
        ) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            'Hospital acknowledgment (or dispatcher handover override) is required before trip completion',
          );
        }

        const activeRes = await tx.hospitalReservation.findFirst({
          where: {
            emergencyId: emg.id,
            status: { in: [HospitalReservationStatus.CONFIRMED, HospitalReservationStatus.PENDING_ACKNOWLEDGMENT] },
          },
        });

        if (activeRes) {
          const bucket = await tx.hospitalCapacity.findUniqueOrThrow({
            where: {
              hospitalId_resourceType: {
                hospitalId: activeRes.hospitalId,
                resourceType: activeRes.resourceType,
              },
            },
          });
          await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
          await lockRowsInOrder(tx, 'hospital_reservations', [activeRes.id]);

          assertTransition(
            'HospitalReservation',
            HOSPITAL_RESERVATION_TRANSITIONS,
            activeRes.status as HospitalReservationStatus,
            HospitalReservationStatus.CONSUMED,
            actorRole,
          );

          await tx.hospitalReservation.update({
            where: { id: activeRes.id },
            data: {
              status: HospitalReservationStatus.CONSUMED,
              consumedAt: new Date(),
              version: { increment: 1 },
            },
          });

          // Convert reserved bed into occupied bed exactly once
          await tx.hospitalCapacity.update({
            where: { id: bucket.id },
            data: {
              reservedCapacity: { decrement: 1 },
              occupiedCapacity: { increment: 1 },
              lastUpdatedAt: new Date(),
              version: { increment: 1 },
            },
          });
        }

        EmergencyStateMachine.assertTransition(
          emg.status as EmergencyStatus,
          EmergencyStatus.COMPLETED,
          actorRole,
        );
        assertTransition(
          'Assignment',
          ASSIGNMENT_TRANSITIONS,
          assign.status as AssignmentStatus,
          AssignmentStatus.COMPLETED,
          actorRole,
        );

        const nextAmbStatus =
          amb.crew.length > 0 ? AmbulanceStatus.AVAILABLE : AmbulanceStatus.OFFLINE;
        AmbulanceStateMachine.assertTransition(
          amb.status as AmbulanceStatus,
          nextAmbStatus,
          actorRole,
        );

        const now = new Date();
        const completedTrip = await tx.trip.update({
          where: { id: tripId },
          data: {
            status: TripStatus.COMPLETED,
            completedAt: now,
            version: { increment: 1 },
          },
        });

        await tx.ambulanceAssignment.update({
          where: { id: assign.id },
          data: {
            status: AssignmentStatus.COMPLETED,
            releasedAt: now,
            version: { increment: 1 },
          },
        });

        await tx.ambulance.update({
          where: { id: amb.id },
          data: { status: nextAmbStatus, version: { increment: 1 } },
        });

        const updatedEmg = await tx.emergency.update({
          where: { id: emg.id },
          data: {
            status: EmergencyStatus.COMPLETED,
            completedAt: now,
            escalationRequired: false,
            version: { increment: 1 },
          },
        });

        await tx.emergencyStateHistory.create({
          data: {
            emergencyId: emg.id,
            fromState: emg.status,
            toState: EmergencyStatus.COMPLETED,
            actorId: actor.id,
            actorRole,
            version: updatedEmg.version,
          },
        });

        // Revoke active tracking links once trip closes
        await tx.trackingToken.updateMany({
          where: { emergencyId: emg.id, revokedAt: null },
          data: { revokedAt: now },
        });

        await this.audit.recordInTx(tx, {
          actorId: actor.id,
          actorRole,
          action: 'TRIP_COMPLETED',
          resourceType: 'TRIP',
          resourceId: tripId,
          emergencyId: emg.id,
          correlationId,
        });

        await this.outbox.enqueueInTx(tx, {
          eventType: 'TripCompleted',
          aggregateType: 'TRIP',
          aggregateId: tripId,
          payload: {
            tripId,
            emergencyId: emg.id,
            ambulanceId: amb.id,
            nextAmbulanceStatus: nextAmbStatus,
          },
        });

        return { trip: completedTrip, alreadyCompleted: false };
      },
      { onRetry: () => this.metrics.deadlockRetriesTotal.inc() },
    );
  }

  /**
   * Audited crew report when patient cannot be located at pickup site.
   * Escalates case to dispatcher for verified closure (`CLOSE_PATIENT_NOT_FOUND`).
   */
  public async reportPatientNotFound(
    tripId: string,
    expectedVersion: number,
    reason: string,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    if (!reason || reason.trim().length < 5) {
      throw new BadRequestException('A clear reason (min 5 characters) is required');
    }
    const pre = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!pre) throw new NotFoundException('Trip not found');
    const allowed = await this.authPolicy.canAccessEmergency(actor, pre.emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this trip');

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      await lockRowsInOrder(tx, 'trips', [tripId]);

      const trip = await tx.trip.findUniqueOrThrow({ where: { id: tripId } });
      if (trip.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Trip version mismatch: expected ${expectedVersion}, actual ${trip.version}`,
        );
      }
      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: trip.emergencyId } });
      if (emg.status !== EmergencyStatus.ARRIVED_AT_PICKUP) {
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          `Patient not found can only be reported when ARRIVED_AT_PICKUP (current: ${emg.status})`,
        );
      }

      const updatedEmg = await tx.emergency.update({
        where: { id: emg.id },
        data: {
          patientNotFoundReported: true,
          patientNotFoundReason: reason.trim(),
          escalationRequired: true,
          manualCoordinationRequired: true,
          escalationReason: `PATIENT_NOT_FOUND reported by crew: ${reason.trim()}`,
          escalatedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: Role.CREW,
        action: 'TRIP_PATIENT_NOT_FOUND_REPORTED',
        resourceType: 'TRIP',
        resourceId: tripId,
        emergencyId: emg.id,
        correlationId,
        overrideReason: reason.trim(),
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'PatientNotFoundReported',
        aggregateType: 'EMERGENCY',
        aggregateId: emg.id,
        payload: { emergencyId: emg.id, tripId, reason: reason.trim(), version: updatedEmg.version },
      });

      return { emergencyId: emg.id, patientNotFoundReported: true };
    });
  }

  /**
   * Audited breakdown workflow during an active trip.
   * Marks ambulance OUT_OF_SERVICE, aborts assignment, and safely re-queues (pre-pickup) or escalates (post-pickup).
   */
  public async reportBreakdown(
    tripId: string,
    expectedVersion: number,
    reason: string,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    if (!reason || reason.trim().length < 5) {
      throw new BadRequestException('A breakdown reason (min 5 characters) is required');
    }
    const pre = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!pre) throw new NotFoundException('Trip not found');
    const allowed = await this.authPolicy.canAccessEmergency(actor, pre.emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this trip');

    const actorRole = actor.roles.includes(Role.DISPATCHER) ? Role.DISPATCHER : Role.CREW;

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      await lockRowsInOrder(tx, 'ambulances', [pre.ambulanceId]);
      await lockRowsInOrder(tx, 'ambulance_assignments', [pre.assignmentId]);
      await lockRowsInOrder(tx, 'trips', [tripId]);

      const trip = await tx.trip.findUniqueOrThrow({ where: { id: tripId } });
      if (trip.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Trip version mismatch: expected ${expectedVersion}, actual ${trip.version}`,
        );
      }

      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: trip.emergencyId } });
      const amb = await tx.ambulance.findUniqueOrThrow({ where: { id: trip.ambulanceId } });
      const assign = await tx.ambulanceAssignment.findUniqueOrThrow({ where: { id: trip.assignmentId } });

      AmbulanceStateMachine.assertTransition(
        amb.status as AmbulanceStatus,
        AmbulanceStatus.OUT_OF_SERVICE,
        actorRole,
      );
      await tx.ambulance.update({
        where: { id: amb.id },
        data: { status: AmbulanceStatus.OUT_OF_SERVICE, version: { increment: 1 } },
      });

      const now = new Date();
      const afterPickup = EmergencyStateMachine.isAfterPickup(emg.status as EmergencyStatus);

      if (!afterPickup && !EmergencyStateMachine.isTerminal(emg.status as EmergencyStatus)) {
        assertTransition(
          'Assignment',
          ASSIGNMENT_TRANSITIONS,
          assign.status as AssignmentStatus,
          AssignmentStatus.ABORTED_BREAKDOWN,
          actorRole,
        );
        await tx.ambulanceAssignment.update({
          where: { id: assign.id },
          data: {
            status: AssignmentStatus.ABORTED_BREAKDOWN,
            releasedAt: now,
            reason: reason.trim(),
            version: { increment: 1 },
          },
        });
        EmergencyStateMachine.assertTransition(
          emg.status as EmergencyStatus,
          EmergencyStatus.QUEUED,
          'SYSTEM',
        );
        const updatedEmg = await tx.emergency.update({
          where: { id: emg.id },
          data: {
            status: EmergencyStatus.QUEUED,
            escalationRequired: true,
            escalationReason: `Vehicle breakdown reported before pickup (${amb.callSign}): ${reason.trim()}`,
            escalatedAt: now,
            version: { increment: 1 },
          },
        });
        await tx.emergencyStateHistory.create({
          data: {
            emergencyId: emg.id,
            fromState: emg.status,
            toState: EmergencyStatus.QUEUED,
            actorId: actor.id,
            actorRole,
            reason: `Breakdown: ${reason.trim()}`,
            version: updatedEmg.version,
          },
        });
      } else {
        await tx.emergency.update({
          where: { id: emg.id },
          data: {
            escalationRequired: true,
            manualCoordinationRequired: true,
            escalationReason: `Vehicle breakdown reported after pickup (${amb.callSign}): ${reason.trim()}`,
            escalatedAt: now,
            version: { increment: 1 },
          },
        });
      }

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole,
        action: 'TRIP_VEHICLE_BREAKDOWN',
        resourceType: 'TRIP',
        resourceId: tripId,
        emergencyId: emg.id,
        correlationId,
        overrideReason: reason.trim(),
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'VehicleBreakdownReported',
        aggregateType: 'EMERGENCY',
        aggregateId: emg.id,
        payload: { emergencyId: emg.id, tripId, ambulanceId: amb.id, afterPickup },
      });

      return { emergencyId: emg.id, ambulanceStatus: AmbulanceStatus.OUT_OF_SERVICE, afterPickup };
    });
  }

  private async transitionTripStep(
    tripId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
    targetEmergencyStatus: EmergencyStatus,
    targetAmbulanceStatus: AmbulanceStatus,
    targetTripStatus: TripStatus,
    timestampField: 'arrivedPickupAt' | 'pickedUpAt' | 'arrivedHospitalAt',
    auditAction: string,
  ) {
    const pre = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!pre) throw new NotFoundException('Trip not found');

    const allowed = await this.authPolicy.canAccessEmergency(actor, pre.emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized for this trip');

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      await lockRowsInOrder(tx, 'ambulances', [pre.ambulanceId]);
      await lockRowsInOrder(tx, 'ambulance_assignments', [pre.assignmentId]);
      await lockRowsInOrder(tx, 'trips', [tripId]);

      const trip = await tx.trip.findUniqueOrThrow({ where: { id: tripId } });
      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: trip.emergencyId } });
      const amb = await tx.ambulance.findUniqueOrThrow({ where: { id: trip.ambulanceId } });
      const assign = await tx.ambulanceAssignment.findUniqueOrThrow({
        where: { id: trip.assignmentId },
      });

      if (trip.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Trip version mismatch: expected ${expectedVersion}, actual ${trip.version}`,
        );
      }

      EmergencyStateMachine.assertTransition(
        emg.status as EmergencyStatus,
        targetEmergencyStatus,
        Role.CREW,
      );
      AmbulanceStateMachine.assertTransition(
        amb.status as AmbulanceStatus,
        targetAmbulanceStatus,
        Role.CREW,
      );

      if (assign.status === AssignmentStatus.ACCEPTED) {
        await tx.ambulanceAssignment.update({
          where: { id: assign.id },
          data: { status: AssignmentStatus.ACTIVE, version: { increment: 1 } },
        });
      }

      const now = new Date();
      const updatedTrip = await tx.trip.update({
        where: { id: tripId },
        data: {
          status: targetTripStatus,
          [timestampField]: now,
          version: { increment: 1 },
        },
      });

      await tx.ambulance.update({
        where: { id: amb.id },
        data: { status: targetAmbulanceStatus, version: { increment: 1 } },
      });

      const updatedEmg = await tx.emergency.update({
        where: { id: emg.id },
        data: { status: targetEmergencyStatus, version: { increment: 1 } },
      });

      await tx.emergencyStateHistory.create({
        data: {
          emergencyId: emg.id,
          fromState: emg.status,
          toState: targetEmergencyStatus,
          actorId: actor.id,
          actorRole: Role.CREW,
          version: updatedEmg.version,
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: Role.CREW,
        action: auditAction,
        resourceType: 'TRIP',
        resourceId: tripId,
        emergencyId: emg.id,
        correlationId,
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: auditAction,
        aggregateType: 'TRIP',
        aggregateId: tripId,
        payload: {
          tripId,
          emergencyId: emg.id,
          ambulanceId: amb.id,
          emergencyStatus: targetEmergencyStatus,
          emergencyVersion: updatedEmg.version,
        },
      });

      return updatedTrip;
    });
  }
}

@ApiTags('trips')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('trips')
export class TripsController {
  constructor(private readonly tripsService: TripsService) {}

  @Post(':id/arrive-pickup')
  @Roles(Role.CREW)
  @ApiOperation({ summary: 'Explicitly mark arrival at pickup site' })
  public arrivePickup(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.message);
    return this.tripsService.arrivePickup(
      id,
      parsed.data.expectedVersion,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/pickup')
  @Roles(Role.CREW)
  @ApiOperation({ summary: 'Explicitly confirm patient pickup' })
  public pickup(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.message);
    return this.tripsService.confirmPickup(
      id,
      parsed.data.expectedVersion,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/arrive-hospital')
  @Roles(Role.CREW)
  @ApiOperation({ summary: 'Explicitly mark arrival at destination hospital' })
  public arriveHospital(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.message);
    return this.tripsService.arriveHospital(
      id,
      parsed.data.expectedVersion,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/handover')
  @Roles(Role.CREW, Role.HOSPITAL_STAFF, Role.DISPATCHER)
  @ApiOperation({ summary: 'Record crew/hospital/dispatcher handover acknowledgment' })
  public handover(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.message);
    return this.tripsService.recordHandover(
      id,
      parsed.data.expectedVersion,
      parsed.data.reason,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/complete')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Idempotently complete trip, consume hospital bed, release ambulance' })
  public complete(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.message);
    return this.tripsService.completeTrip(
      id,
      parsed.data.expectedVersion,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/report-patient-not-found')
  @Roles(Role.CREW)
  @ApiOperation({ summary: 'Report patient not found at pickup site (escalates to dispatcher)' })
  public reportPatientNotFound(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success || !parsed.data.reason) {
      throw new BadRequestException('expectedVersion and reason (min 3 chars) are required');
    }
    return this.tripsService.reportPatientNotFound(
      id,
      parsed.data.expectedVersion,
      parsed.data.reason,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @Post(':id/report-breakdown')
  @Roles(Role.CREW, Role.DISPATCHER)
  @ApiOperation({ summary: 'Report ambulance breakdown during trip and release/escalate safely' })
  public reportBreakdown(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = versionedActionSchema.safeParse(body);
    if (!parsed.success || !parsed.data.reason) {
      throw new BadRequestException('expectedVersion and reason (min 3 chars) are required');
    }
    return this.tripsService.reportBreakdown(
      id,
      parsed.data.expectedVersion,
      parsed.data.reason,
      actor,
      req.correlationId ?? 'unknown',
    );
  }
}

@Module({
  controllers: [TripsController],
  providers: [TripsService],
  exports: [TripsService],
})
export class TripsModule {}

