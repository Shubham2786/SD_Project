import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EmergencyView } from '@smart-ambulance/contracts';
import {
  executeInTransaction,
  lockRowsInOrder,
  Prisma,
} from '@smart-ambulance/database';
import {
  AmbulanceStateMachine,
  ASSIGNMENT_TRANSITIONS,
  assertTransition,
  calculateEffectivePriority,
  EmergencyStateMachine,
  getBasePriorityForCategory,
  haversineDistanceKm,
} from '@smart-ambulance/domain';
import {
  AmbulanceStatus,
  ApiErrorCode,
  AssignmentStatus,
  EmergencyCategory,
  EmergencyStatus,
  LocationSource,
  Role,
} from '@smart-ambulance/types';
import { CreateSosInput, DispatcherOverrideInput } from '@smart-ambulance/validation';
import { createHash } from 'crypto';
import { DomainConflictException } from '../../common/filters/global-exception.filter';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser, AuthorizationPolicyService } from '../authorization/authorization.module';
import { PrismaService } from '../database/persistence.module';
import { MetricsService } from '../metrics/metrics.module';
import { OutboxService } from '../outbox/outbox.module';

function computeSosPayloadHash(input: CreateSosInput): string {
  const canonical = JSON.stringify({
    emergencyType: input.emergencyType,
    latitude: input.latitude,
    longitude: input.longitude,
    locationAccuracyMeters: input.locationAccuracyMeters ?? null,
    locationSource: input.locationSource,
    addressOrLandmark: input.addressOrLandmark ?? null,
    description: input.description ?? null,
    patientId: input.patientId ?? null,
    patientNameHint: input.patientNameHint ?? null,
    callerPhone: input.callerPhone ?? null,
    familyContactPhone: input.familyContactPhone ?? null,
    forSomeoneElse: Boolean(input.forSomeoneElse),
    requiredCapabilities: [...input.requiredCapabilities].sort(),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

@Injectable()
export class EmergenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly authPolicy: AuthorizationPolicyService,
    private readonly metrics: MetricsService,
  ) {}

  /**
   * Durable, idempotent SOS registration.
   * Guarantees concurrent duplicate idempotency keys produce at most one Emergency.
   */
  public async createSos(
    input: CreateSosInput,
    actor: AuthenticatedUser,
    correlationId: string,
  ): Promise<{ emergency: EmergencyView; idempotentReplay: boolean }> {
    const startMs = Date.now();
    const payloadHash = computeSosPayloadHash(input);
    const operation = 'CREATE_SOS';

    const existingIdem = await this.prisma.idempotencyRecord.findUnique({
      where: {
        actorId_operation_key: {
          actorId: actor.id,
          operation,
          key: input.idempotencyKey,
        },
      },
    });

    if (existingIdem) {
      if (existingIdem.payloadHash !== payloadHash) {
        this.metrics.sosRequestsTotal.inc({ category: input.emergencyType, outcome: 'idempotency_conflict' });
        throw new DomainConflictException(
          ApiErrorCode.IDEMPOTENCY_CONFLICT,
          'Idempotency key already used with a different SOS payload',
        );
      }
      const existingEmergency = await this.loadEmergencyView(existingIdem.resourceId);
      this.metrics.sosRequestsTotal.inc({ category: input.emergencyType, outcome: 'idempotent_replay' });
      return { emergency: existingEmergency, idempotentReplay: true };
    }

    const basePriority = getBasePriorityForCategory(input.emergencyType);
    const callerRecord = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { phone: true },
    });
    let patientProfileId: string | null = null;
    if (actor.roles.includes(Role.PATIENT)) {
      const profile = await this.prisma.patientProfile.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      patientProfileId = profile?.id ?? null;
    }

    try {
      const createdEmergency = await executeInTransaction(this.prisma, async (tx) => {
        // Check proximity duplicates from OTHER callers in the last 15 minutes (flag, never discard)
        const recentActive = await tx.emergency.findMany({
          where: {
            callerId: { not: actor.id },
            status: { notIn: [EmergencyStatus.COMPLETED, EmergencyStatus.CANCELLED] },
            createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
          },
          select: { id: true, latitude: true, longitude: true },
          take: 20,
        });

        const suspectedDuplicate = recentActive.find(
          (e) =>
            haversineDistanceKm(
              { latitude: e.latitude, longitude: e.longitude },
              { latitude: input.latitude, longitude: input.longitude },
            ) <= 0.25,
        );

        EmergencyStateMachine.assertTransition(
          EmergencyStatus.RECEIVED,
          EmergencyStatus.QUEUED,
          'SYSTEM',
        );

        const emergency = await tx.emergency.create({
          data: {
            callerId: actor.id,
            patientProfileId,
            emergencyType: input.emergencyType,
            basePriority,
            status: EmergencyStatus.QUEUED,
            version: 2,
            latitude: input.latitude,
            longitude: input.longitude,
            locationAccuracyMeters: input.locationAccuracyMeters ?? null,
            locationSource: input.locationSource,
            addressOrLandmark: input.addressOrLandmark ?? null,
            description: input.description ?? null,
            patientNameHint: input.patientNameHint ?? null,
            callerPhone: input.callerPhone ?? callerRecord?.phone ?? null,
            familyContactPhone: input.familyContactPhone ?? null,
            forSomeoneElse: Boolean(input.forSomeoneElse),
            requiredCapabilities: input.requiredCapabilities,
            suspectedDuplicateOfId: suspectedDuplicate?.id ?? null,
          },
        });

        await Promise.all([
          tx.emergencyStateHistory.createMany({
            data: [
              {
                emergencyId: emergency.id,
                fromState: null,
                toState: EmergencyStatus.RECEIVED,
                actorId: actor.id,
                actorRole: actor.roles[0] ?? Role.PATIENT,
                version: 1,
              },
              {
                emergencyId: emergency.id,
                fromState: EmergencyStatus.RECEIVED,
                toState: EmergencyStatus.QUEUED,
                actorId: null,
                actorRole: 'SYSTEM',
                version: 2,
              },
            ],
          }),
          tx.idempotencyRecord.create({
            data: {
              actorId: actor.id,
              operation,
              key: input.idempotencyKey,
              payloadHash,
              resourceId: emergency.id,
              responseCode: 201,
              responseBody: { emergencyId: emergency.id },
            },
          }),
          this.audit.recordInTx(tx, {
            actorId: actor.id,
            actorRole: actor.roles[0] ?? Role.PATIENT,
            action: 'SOS_CREATED',
            resourceType: 'EMERGENCY',
            resourceId: emergency.id,
            emergencyId: emergency.id,
            correlationId,
            metadata: {
              category: input.emergencyType,
              suspectedDuplicateOfId: suspectedDuplicate?.id ?? null,
            },
          }),
          this.outbox.enqueueInTx(tx, {
            eventType: 'EmergencyCreated',
            aggregateType: 'EMERGENCY',
            aggregateId: emergency.id,
            payload: {
              emergencyId: emergency.id,
              emergencyType: emergency.emergencyType,
              basePriority: emergency.basePriority,
              latitude: emergency.latitude,
              longitude: emergency.longitude,
              requiredCapabilities: emergency.requiredCapabilities,
              version: emergency.version,
            },
          }),
        ]);

        return emergency;
      });

      const view = this.mapToView({
        ...createdEmergency,
        assignments: [],
        hospitalReservations: [],
        trip: null,
      });
      this.metrics.sosRequestsTotal.inc({ category: input.emergencyType, outcome: 'created' });
      this.metrics.sosLatencyMs.observe(Date.now() - startMs);
      return { emergency: view, idempotentReplay: false };
    } catch (err) {
      // Handle concurrent race on unique (actorId, operation, key)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const winner = await this.prisma.idempotencyRecord.findUnique({
          where: {
            actorId_operation_key: { actorId: actor.id, operation, key: input.idempotencyKey },
          },
        });
        if (winner) {
          if (winner.payloadHash !== payloadHash) {
            throw new DomainConflictException(
              ApiErrorCode.IDEMPOTENCY_CONFLICT,
              'Idempotency key already used with a different SOS payload',
            );
          }
          const view = await this.loadEmergencyView(winner.resourceId);
          return { emergency: view, idempotentReplay: true };
        }
      }
      throw err;
    }
  }

  public async listEmergencies(actor: AuthenticatedUser, page = 1, pageSize = 25, status?: string) {
    const safePage = Math.max(1, page);
    const safeSize = Math.min(100, Math.max(1, pageSize));
    const skip = (safePage - 1) * safeSize;

    const where: Prisma.EmergencyWhereInput = {};
    if (status) where.status = status;

    if (actor.roles.includes(Role.DISPATCHER)) {
      // Operational scope: all matching emergencies
    } else if (actor.roles.includes(Role.CREW) && actor.ambulanceId) {
      where.assignments = {
        some: {
          ambulanceId: actor.ambulanceId,
          status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] },
        },
      };
    } else if (actor.roles.includes(Role.HOSPITAL_STAFF) && actor.hospitalId) {
      where.hospitalReservations = {
        some: {
          hospitalId: actor.hospitalId,
          status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] },
        },
      };
    } else if (actor.roles.includes(Role.PATIENT)) {
      where.OR = [
        { callerId: actor.id },
        { patientProfile: { userId: actor.id } },
      ];
    } else {
      return { items: [], total: 0, page: safePage, pageSize: safeSize };
    }

    const [rows, total] = await Promise.all([
      this.prisma.emergency.findMany({
        where,
        skip,
        take: safeSize,
        orderBy: [{ basePriority: 'desc' }, { createdAt: 'asc' }],
        include: {
          assignments: {
            where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
            include: { ambulance: { select: { callSign: true } } },
            take: 1,
          },
          hospitalReservations: {
            where: { status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] } },
            include: { hospital: { select: { name: true } } },
            take: 1,
          },
          trip: true,
          observations: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.emergency.count({ where }),
    ]);

    const includeSensitive = !actor.roles.includes(Role.ADMIN) || actor.roles.includes(Role.DISPATCHER);
    const now = new Date();
    const items = rows
      .map((r) => ({
        view: this.mapToView(r, includeSensitive),
        effectivePriority:
          r.status === EmergencyStatus.QUEUED
            ? calculateEffectivePriority(r.basePriority, r.createdAt, now)
            : r.basePriority,
      }))
      .sort((a, b) => b.effectivePriority - a.effectivePriority)
      .map((x) => x.view);

    return { items, total, page: safePage, pageSize: safeSize };
  }

  public async getEmergencyForActor(id: string, actor: AuthenticatedUser): Promise<EmergencyView> {
    const allowed = await this.authPolicy.canAccessEmergency(actor, id);
    if (!allowed) {
      throw new ForbiddenException('Not authorized to access this emergency');
    }
    return this.loadEmergencyView(id);
  }

  public async getHistoryForActor(id: string, actor: AuthenticatedUser) {
    const allowed = await this.authPolicy.canAccessEmergency(actor, id);
    if (!allowed) {
      throw new ForbiddenException('Not authorized to access this emergency history');
    }
    return this.prisma.emergencyStateHistory.findMany({
      where: { emergencyId: id },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * State-dependent cancellation policy:
   * - Before acceptance: atomically cancels and releases any active reservation.
   * - After acceptance & before pickup: records cancellation request and escalates to dispatcher.
   * - After pickup: disallows patient cancellation and escalates to human coordination.
   */
  public async requestCancellation(
    emergencyId: string,
    expectedVersion: number,
    reason: string | undefined,
    actor: AuthenticatedUser,
    correlationId: string,
  ): Promise<EmergencyView> {
    const allowed = await this.authPolicy.canAccessEmergency(actor, emergencyId);
    if (!allowed) {
      throw new ForbiddenException('Not authorized to cancel this emergency');
    }

    await executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
      const emergency = await tx.emergency.findUnique({
        where: { id: emergencyId },
        include: {
          assignments: {
            where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
          },
        },
      });
      if (!emergency) throw new NotFoundException('Emergency not found');
      if (emergency.version !== expectedVersion) {
        throw new DomainConflictException(
          ApiErrorCode.VERSION_CONFLICT,
          `Emergency version mismatch: expected ${expectedVersion}, actual ${emergency.version}`,
        );
      }

      const currentStatus = emergency.status as EmergencyStatus;
      if (EmergencyStateMachine.isTerminal(currentStatus)) {
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          `Emergency is already ${currentStatus}`,
        );
      }

      const actorRole = actor.roles.includes(Role.DISPATCHER) ? Role.DISPATCHER : Role.PATIENT;

      if (EmergencyStateMachine.isAfterPickup(currentStatus)) {
        await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            cancellationRequested: true,
            cancellationReason: reason ?? 'Post-pickup cancellation attempt',
            cancellationRequestedAt: new Date(),
            escalationRequired: true,
            escalationReason: 'Cancellation requested after patient pickup; requires human coordination',
            escalatedAt: new Date(),
            version: { increment: 1 },
          },
        });
        await this.audit.recordInTx(tx, {
          actorId: actor.id,
          actorRole,
          action: 'CANCELLATION_BLOCKED_POST_PICKUP',
          resourceType: 'EMERGENCY',
          resourceId: emergencyId,
          emergencyId,
          correlationId,
          metadata: { reason: reason ?? null },
        });
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          'Cannot cancel after patient pickup; case escalated for human coordination',
        );
      }

      if (EmergencyStateMachine.isBeforeAcceptance(currentStatus)) {
        EmergencyStateMachine.assertTransition(currentStatus, EmergencyStatus.CANCELLED, actorRole);

        // Lock Ambulance -> Assignment in strict global lock order if a reservation exists
        const activeAssign = emergency.assignments[0];
        if (activeAssign) {
          await lockRowsInOrder(tx, 'ambulances', [activeAssign.ambulanceId]);
          await lockRowsInOrder(tx, 'ambulance_assignments', [activeAssign.id]);

          const amb = await tx.ambulance.findUniqueOrThrow({
            where: { id: activeAssign.ambulanceId },
            include: { crew: { where: { endedAt: null, isReady: true } } },
          });
          assertTransition(
            'Assignment',
            ASSIGNMENT_TRANSITIONS,
            activeAssign.status as AssignmentStatus,
            AssignmentStatus.CANCELLED,
            actorRole,
          );
          await tx.ambulanceAssignment.update({
            where: { id: activeAssign.id },
            data: {
              status: AssignmentStatus.CANCELLED,
              releasedAt: new Date(),
              reason: reason ?? 'Cancelled prior to driver acceptance',
              version: { increment: 1 },
            },
          });

          const nextAmbStatus =
            amb.crew.length > 0 ? AmbulanceStatus.AVAILABLE : AmbulanceStatus.OFFLINE;
          AmbulanceStateMachine.assertTransition(
            amb.status as AmbulanceStatus,
            nextAmbStatus,
            'SYSTEM',
          );
          await tx.ambulance.update({
            where: { id: amb.id },
            data: { status: nextAmbStatus, version: { increment: 1 } },
          });
        }

        const updated = await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            status: EmergencyStatus.CANCELLED,
            cancelledAt: new Date(),
            cancellationReason: reason ?? 'Cancelled prior to acceptance',
            version: { increment: 1 },
          },
        });

        await tx.trackingToken.updateMany({
          where: { emergencyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });

        await tx.emergencyStateHistory.create({
          data: {
            emergencyId,
            fromState: currentStatus,
            toState: EmergencyStatus.CANCELLED,
            actorId: actor.id,
            actorRole,
            reason: reason ?? null,
            version: updated.version,
          },
        });

        await this.audit.recordInTx(tx, {
          actorId: actor.id,
          actorRole,
          action: 'EMERGENCY_CANCELLED',
          resourceType: 'EMERGENCY',
          resourceId: emergencyId,
          emergencyId,
          correlationId,
          metadata: { reason: reason ?? null },
        });

        await this.outbox.enqueueInTx(tx, {
          eventType: 'EmergencyCancelled',
          aggregateType: 'EMERGENCY',
          aggregateId: emergencyId,
          payload: { emergencyId, version: updated.version },
        });
        return;
      }

      // Between DRIVER_ACCEPTED and ARRIVED_AT_PICKUP: record request for dispatcher resolution
      await tx.emergency.update({
        where: { id: emergencyId },
        data: {
          cancellationRequested: true,
          cancellationReason: reason ?? 'Caller requested cancellation after acceptance',
          cancellationRequestedAt: new Date(),
          escalationRequired: true,
          escalationReason: 'Pending dispatcher resolution for post-acceptance cancellation request',
          escalatedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole,
        action: 'EMERGENCY_CANCELLATION_REQUESTED',
        resourceType: 'EMERGENCY',
        resourceId: emergencyId,
        emergencyId,
        correlationId,
        metadata: { reason: reason ?? null },
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'CancellationRequested',
        aggregateType: 'EMERGENCY',
        aggregateId: emergencyId,
        payload: { emergencyId, reason: reason ?? null },
      });
    });

    return this.loadEmergencyView(emergencyId);
  }

  /**
   * Audited dispatcher override preserving global lock order and version invariants.
   */
  public async dispatcherOverride(
    emergencyId: string,
    input: DispatcherOverrideInput,
    actor: AuthenticatedUser,
    correlationId: string,
  ): Promise<EmergencyView> {
    await executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
      const emergency = await tx.emergency.findUnique({
        where: { id: emergencyId },
        include: {
          assignments: {
            where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
          },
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

      const currentStatus = emergency.status as EmergencyStatus;
      if (EmergencyStateMachine.isTerminal(currentStatus)) {
        throw new DomainConflictException(
          ApiErrorCode.STATE_TRANSITION_CONFLICT,
          `Cannot override terminal emergency in ${currentStatus}`,
        );
      }

      if (input.action === 'RESOLVE_DUPLICATE') {
        if (!input.duplicateOfEmergencyId) {
          throw new BadRequestException('duplicateOfEmergencyId is required');
        }
        await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            suspectedDuplicateOfId: input.duplicateOfEmergencyId,
            status: EmergencyStatus.CANCELLED,
            cancelledAt: new Date(),
            cancellationReason: `Duplicate of ${input.duplicateOfEmergencyId}: ${input.reason}`,
            version: { increment: 1 },
          },
        });
        await tx.trackingToken.updateMany({
          where: { emergencyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else if (
        input.action === 'FORCE_CANCEL' ||
        (input.action === 'RESOLVE_CANCELLATION_REQUEST' && input.approveCancellation) ||
        input.action === 'CLOSE_PATIENT_NOT_FOUND' ||
        input.action === 'CLOSE_UNFULFILLED'
      ) {
        EmergencyStateMachine.assertTransition(currentStatus, EmergencyStatus.CANCELLED, Role.DISPATCHER);
        const now = new Date();
        const activeAssign = emergency.assignments[0];
        if (activeAssign) {
          await lockRowsInOrder(tx, 'ambulances', [activeAssign.ambulanceId]);
          await lockRowsInOrder(tx, 'ambulance_assignments', [activeAssign.id]);
          await tx.ambulanceAssignment.update({
            where: { id: activeAssign.id },
            data: {
              status: AssignmentStatus.OVERRIDDEN,
              releasedAt: now,
              reason: input.reason,
              version: { increment: 1 },
            },
          });
          await tx.ambulance.update({
            where: { id: activeAssign.ambulanceId },
            data: { status: AmbulanceStatus.AVAILABLE, version: { increment: 1 } },
          });
        }
        const activeTrip = await tx.trip.findUnique({ where: { emergencyId } });
        if (activeTrip && !['COMPLETED', 'CANCELLED'].includes(activeTrip.status)) {
          await lockRowsInOrder(tx, 'trips', [activeTrip.id]);
          await tx.trip.update({
            where: { id: activeTrip.id },
            data: { status: 'CANCELLED', version: { increment: 1 } },
          });
        }
        const activeHospRes = emergency.hospitalReservations[0];
        if (activeHospRes) {
          const bucket = await tx.hospitalCapacity.findUnique({
            where: {
              hospitalId_resourceType: {
                hospitalId: activeHospRes.hospitalId,
                resourceType: activeHospRes.resourceType,
              },
            },
          });
          if (bucket) {
            await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
            await tx.hospitalCapacity.update({
              where: { id: bucket.id },
              data: { reservedCapacity: { decrement: 1 }, version: { increment: 1 } },
            });
          }
          await lockRowsInOrder(tx, 'hospital_reservations', [activeHospRes.id]);
          await tx.hospitalReservation.update({
            where: { id: activeHospRes.id },
            data: { status: 'RELEASED', releasedAt: now, reason: input.reason, version: { increment: 1 } },
          });
        }
        const reasonPrefix =
          input.action === 'CLOSE_PATIENT_NOT_FOUND'
            ? 'PATIENT_NOT_FOUND: '
            : input.action === 'CLOSE_UNFULFILLED'
              ? 'UNFULFILLED: '
              : '';
        await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            status: EmergencyStatus.CANCELLED,
            cancelledAt: now,
            cancellationRequested: false,
            escalationRequired: false,
            cancellationReason: `${reasonPrefix}${input.reason}`,
            version: { increment: 1 },
          },
        });
        await tx.trackingToken.updateMany({
          where: { emergencyId, revokedAt: null },
          data: { revokedAt: now },
        });
      } else if (input.action === 'REASSIGN_AMBULANCE') {
        const activeAssign = emergency.assignments[0];
        if (activeAssign) {
          await lockRowsInOrder(tx, 'ambulances', [activeAssign.ambulanceId]);
          await lockRowsInOrder(tx, 'ambulance_assignments', [activeAssign.id]);
          await tx.ambulanceAssignment.update({
            where: { id: activeAssign.id },
            data: {
              status: AssignmentStatus.OVERRIDDEN,
              releasedAt: new Date(),
              reason: input.reason,
              version: { increment: 1 },
            },
          });
          await tx.ambulance.update({
            where: { id: activeAssign.ambulanceId },
            data: { status: AmbulanceStatus.AVAILABLE, version: { increment: 1 } },
          });
        }
        EmergencyStateMachine.assertTransition(currentStatus, EmergencyStatus.QUEUED, Role.DISPATCHER);
        await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            status: EmergencyStatus.QUEUED,
            escalationRequired: false,
            version: { increment: 1 },
          },
        });
      } else if (input.action === 'FORCE_HANDOVER_CLOSURE') {
        if (!EmergencyStateMachine.isAfterPickup(currentStatus)) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            'FORCE_HANDOVER_CLOSURE applies only to post-pickup emergencies',
          );
        }
        const now = new Date();
        const activeAssign = emergency.assignments[0];
        if (activeAssign) {
          await lockRowsInOrder(tx, 'ambulances', [activeAssign.ambulanceId]);
          await lockRowsInOrder(tx, 'ambulance_assignments', [activeAssign.id]);
          const amb = await tx.ambulance.findUniqueOrThrow({
            where: { id: activeAssign.ambulanceId },
            include: { crew: { where: { endedAt: null, isReady: true } } },
          });
          await tx.ambulanceAssignment.update({
            where: { id: activeAssign.id },
            data: {
              status: AssignmentStatus.COMPLETED,
              releasedAt: now,
              reason: input.reason,
              version: { increment: 1 },
            },
          });
          await tx.ambulance.update({
            where: { id: activeAssign.ambulanceId },
            data: {
              status: amb.crew.length > 0 ? AmbulanceStatus.AVAILABLE : AmbulanceStatus.OFFLINE,
              version: { increment: 1 },
            },
          });
        }
        const activeTrip = await tx.trip.findUnique({ where: { emergencyId } });
        if (activeTrip) {
          await lockRowsInOrder(tx, 'trips', [activeTrip.id]);
          await tx.trip.update({
            where: { id: activeTrip.id },
            data: {
              status: 'COMPLETED',
              handoverAt: activeTrip.handoverAt ?? now,
              completedAt: activeTrip.completedAt ?? now,
              version: { increment: 1 },
            },
          });
          const existingHandover = await tx.handover.findUnique({ where: { tripId: activeTrip.id } });
          if (!existingHandover) {
            await tx.handover.create({
              data: {
                tripId: activeTrip.id,
                crewUserId: actor.id,
                dispatcherOverrideBy: actor.id,
                notes: `Dispatcher force handover closure: ${input.reason}`,
              },
            });
          } else {
            await tx.handover.update({
              where: { id: existingHandover.id },
              data: { dispatcherOverrideBy: actor.id },
            });
          }
        }
        const activeHospRes = emergency.hospitalReservations[0];
        if (activeHospRes) {
          const bucket = await tx.hospitalCapacity.findUnique({
            where: {
              hospitalId_resourceType: {
                hospitalId: activeHospRes.hospitalId,
                resourceType: activeHospRes.resourceType,
              },
            },
          });
          if (bucket) {
            await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
            await tx.hospitalCapacity.update({
              where: { id: bucket.id },
              data: { reservedCapacity: { decrement: 1 }, version: { increment: 1 } },
            });
          }
          await lockRowsInOrder(tx, 'hospital_reservations', [activeHospRes.id]);
          await tx.hospitalReservation.update({
            where: { id: activeHospRes.id },
            data: { status: 'RELEASED', releasedAt: now, reason: input.reason, version: { increment: 1 } },
          });
        }
        const updated = await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            status: EmergencyStatus.COMPLETED,
            completedAt: now,
            escalationRequired: false,
            cancellationRequested: false,
            version: { increment: 1 },
          },
        });
        await tx.emergencyStateHistory.create({
          data: {
            emergencyId,
            fromState: currentStatus,
            toState: EmergencyStatus.COMPLETED,
            actorId: actor.id,
            actorRole: Role.DISPATCHER,
            reason: `Force handover closure: ${input.reason}`,
            version: updated.version,
          },
        });
        await tx.trackingToken.updateMany({
          where: { emergencyId, revokedAt: null },
          data: { revokedAt: now },
        });
      } else if (input.action === 'RESOLVE_CANCELLATION_REQUEST' && !input.approveCancellation) {
        await tx.emergency.update({
          where: { id: emergencyId },
          data: {
            cancellationRequested: false,
            escalationRequired: false,
            version: { increment: 1 },
          },
        });
      }

      await this.audit.recordInTx(tx, {
        actorId: actor.id,
        actorRole: Role.DISPATCHER,
        action: `DISPATCHER_OVERRIDE_${input.action}`,
        resourceType: 'EMERGENCY',
        resourceId: emergencyId,
        emergencyId,
        correlationId,
        overrideReason: input.reason,
        metadata: { action: input.action },
      });

      await this.outbox.enqueueInTx(tx, {
        eventType: 'DispatcherOverrideApplied',
        aggregateType: 'EMERGENCY',
        aggregateId: emergencyId,
        payload: { emergencyId, action: input.action, reason: input.reason },
      });
    });

    return this.loadEmergencyView(emergencyId);
  }

  public async loadEmergencyView(id: string): Promise<EmergencyView> {
    const row = await this.prisma.emergency.findUnique({
      where: { id },
      include: {
        assignments: {
          where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
          include: { ambulance: { select: { callSign: true } } },
          take: 1,
        },
        hospitalReservations: {
          where: { status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] } },
          include: { hospital: { select: { name: true } } },
          take: 1,
        },
        trip: true,
        observations: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!row) throw new NotFoundException('Emergency not found');
    return this.mapToView(row, true);
  }

  private mapToView(row: {
    id: string;
    callerId: string;
    patientProfileId: string | null;
    emergencyType: string;
    basePriority: number;
    status: string;
    version: number;
    latitude: number;
    longitude: number;
    locationAccuracyMeters: number | null;
    locationSource: string;
    addressOrLandmark: string | null;
    description: string | null;
    patientNameHint: string | null;
    callerPhone: string | null;
    familyContactPhone: string | null;
    forSomeoneElse: boolean;
    patientNotFoundReported: boolean;
    patientNotFoundReason: string | null;
    requiredCapabilities: string[];
    escalationRequired: boolean;
    escalationReason: string | null;
    cancellationRequested: boolean;
    noAmbulanceAvailable: boolean;
    hospitalAckOverdue: boolean;
    suspectedDuplicateOfId: string | null;
    createdAt: Date;
    updatedAt: Date;
    assignments: Array<{
      id: string;
      emergencyId: string;
      ambulanceId: string;
      generation: number;
      status: string;
      expiresAt: Date;
      acceptedAt: Date | null;
      version: number;
      ambulance: { callSign: string };
    }>;
    hospitalReservations: Array<{
      id: string;
      emergencyId: string;
      hospitalId: string;
      resourceType: string;
      status: string;
      expiresAt: Date;
      version: number;
      createdAt: Date;
      hospital: { name: string };
    }>;
    trip: {
      id: string;
      emergencyId: string;
      ambulanceId: string;
      status: string;
      version: number;
      arrivedPickupAt: Date | null;
      pickedUpAt: Date | null;
      arrivedHospitalAt: Date | null;
      handoverAt: Date | null;
      completedAt: Date | null;
    } | null;
    observations?: Array<{
      patientAgeEstimate: number | null;
      patientGenderHint: string | null;
      observedSymptoms: string[];
      requiredFacilities: string[];
      requiredResourceType: string;
      notes: string | null;
      createdAt: Date;
    }>;
  }, includeSensitive = true): EmergencyView {
    const activeAssign = row.assignments[0];
    const activeRes = row.hospitalReservations[0];
    const obs = row.observations?.[0];
    return {
      id: row.id,
      callerId: row.callerId,
      patientId: row.patientProfileId,
      emergencyType: row.emergencyType as EmergencyCategory,
      basePriority: row.basePriority,
      status: row.status as EmergencyStatus,
      version: row.version,
      latitude: row.latitude,
      longitude: row.longitude,
      locationAccuracyMeters: row.locationAccuracyMeters,
      locationSource: row.locationSource as LocationSource,
      addressOrLandmark: row.addressOrLandmark,
      description: row.description,
      patientNameHint: includeSensitive ? row.patientNameHint : null,
      callerPhone: includeSensitive ? row.callerPhone : null,
      familyContactPhone: includeSensitive ? row.familyContactPhone : null,
      forSomeoneElse: row.forSomeoneElse,
      patientNotFoundReported: row.patientNotFoundReported,
      patientNotFoundReason: row.patientNotFoundReason,
      requiredCapabilities: row.requiredCapabilities,
      escalationRequired: row.escalationRequired,
      escalationReason: row.escalationReason,
      cancellationRequested: row.cancellationRequested,
      noAmbulanceAvailable: row.noAmbulanceAvailable,
      hospitalAckOverdue: row.hospitalAckOverdue,
      suspectedDuplicateOfId: row.suspectedDuplicateOfId,
      latestObservation:
        includeSensitive && obs
          ? {
              patientAgeEstimate: obs.patientAgeEstimate,
              patientGenderHint: obs.patientGenderHint,
              observedSymptoms: obs.observedSymptoms,
              requiredFacilities: obs.requiredFacilities,
              requiredResourceType: obs.requiredResourceType,
              notes: obs.notes,
              createdAt: obs.createdAt.toISOString(),
            }
          : null,
      activeAssignment: activeAssign
        ? {
            id: activeAssign.id,
            emergencyId: activeAssign.emergencyId,
            ambulanceId: activeAssign.ambulanceId,
            ambulanceCallSign: activeAssign.ambulance.callSign,
            generation: activeAssign.generation,
            status: activeAssign.status as AssignmentStatus,
            expiresAt: activeAssign.expiresAt.toISOString(),
            acceptedAt: activeAssign.acceptedAt ? activeAssign.acceptedAt.toISOString() : null,
            version: activeAssign.version,
          }
        : null,
      activeHospitalReservation: activeRes
        ? {
            id: activeRes.id,
            emergencyId: activeRes.emergencyId,
            hospitalId: activeRes.hospitalId,
            hospitalName: activeRes.hospital.name,
            resourceType: activeRes.resourceType as never,
            status: activeRes.status as never,
            expiresAt: activeRes.expiresAt.toISOString(),
            version: activeRes.version,
            createdAt: activeRes.createdAt.toISOString(),
          }
        : null,
      trip: row.trip
        ? {
            id: row.trip.id,
            emergencyId: row.trip.emergencyId,
            ambulanceId: row.trip.ambulanceId,
            status: row.trip.status as never,
            version: row.trip.version,
            arrivedPickupAt: row.trip.arrivedPickupAt?.toISOString() ?? null,
            pickedUpAt: row.trip.pickedUpAt?.toISOString() ?? null,
            arrivedHospitalAt: row.trip.arrivedHospitalAt?.toISOString() ?? null,
            handoverAt: row.trip.handoverAt?.toISOString() ?? null,
            completedAt: row.trip.completedAt?.toISOString() ?? null,
          }
        : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

