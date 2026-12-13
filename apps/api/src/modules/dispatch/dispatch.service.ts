import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AppEnvConfig } from '@smart-ambulance/config';
import { executeInTransaction, lockRowsInOrder, Prisma } from '@smart-ambulance/database';
import {
  AmbulanceRankingStrategy,
  AmbulanceStateMachine,
  ASSIGNMENT_TRANSITIONS,
  assertTransition,
  CapabilityAwareAllocationStrategy,
  EmergencyStateMachine,
  evaluateAmbulanceEligibility,
  haversineDistanceKm,
  LowestEtaAmbulanceStrategy,
  NearestEligibleAmbulanceStrategy,
  RankableAmbulanceCandidate,
} from '@smart-ambulance/domain';
import {
  AmbulanceStatus,
  ApiErrorCode,
  AssignmentStatus,
  EmergencyStatus,
  Role,
  TripStatus,
} from '@smart-ambulance/types';
import Redis from 'ioredis';
import { DomainConflictException } from '../../common/filters/global-exception.filter';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../authorization/authorization.module';
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService, REDIS_CACHE } from '../database/persistence.module';
import { ROUTING_PROVIDER, ResilientRoutingProxy } from '../integrations/integrations.module';
import { MetricsService } from '../metrics/metrics.module';
import { OutboxService } from '../outbox/outbox.module';

export type AllocationStrategyName = 'LOWEST_ETA' | 'NEAREST_DISTANCE' | 'CAPABILITY_AWARE';

@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name);
  private readonly strategies: Record<AllocationStrategyName, AmbulanceRankingStrategy> = {
    LOWEST_ETA: new LowestEtaAmbulanceStrategy(),
    NEAREST_DISTANCE: new NearestEligibleAmbulanceStrategy(),
    CAPABILITY_AWARE: new CapabilityAwareAllocationStrategy(),
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
    @Inject(REDIS_CACHE) private readonly cacheRedis: Redis,
    @Inject(ROUTING_PROVIDER) private readonly routing: ResilientRoutingProxy,
  ) {}

  /**
   * Two-stage ambulance allocation:
   * - Stage 1 (no DB TX): Candidate discovery via Redis GEO / Postgres fallback,
   *   Specification eligibility filtering, OSRM/fallback ETA, and Strategy ranking.
   * - Stage 2 (short atomic TX): Lock Emergency, conditional UPDATE ambulance WHERE status='AVAILABLE',
   *   create Assignment with generation & persisted expiresAt, write Audit + Outbox.
   */
  public async allocateEmergency(
    emergencyId: string,
    strategyName: AllocationStrategyName = 'LOWEST_ETA',
    correlationId = 'system-dispatch',
  ): Promise<{ allocated: boolean; assignmentId?: string; ambulanceId?: string; reason?: string }> {
    const emergency = await this.prisma.emergency.findUnique({ where: { id: emergencyId } });
    if (!emergency) throw new NotFoundException('Emergency not found');

    if (emergency.status !== EmergencyStatus.QUEUED) {
      return {
        allocated: false,
        reason: `Emergency is in ${emergency.status}, not QUEUED`,
      };
    }

    // Stage 1: Candidate discovery (Redis GEO hint + PostgreSQL authoritative fallback)
    const candidateIds = await this.discoverCandidateIds(emergency.longitude, emergency.latitude);
    let dbCandidates = await this.prisma.ambulance.findMany({
      where:
        candidateIds.length > 0
          ? { id: { in: candidateIds }, status: AmbulanceStatus.AVAILABLE }
          : { status: AmbulanceStatus.AVAILABLE },
      include: {
        capabilities: true,
        crew: { where: { endedAt: null, isReady: true } },
        assignments: {
          where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
          select: { id: true },
        },
      },
      take: 50,
    });

    if (candidateIds.length > 0 && dbCandidates.length === 0) {
      dbCandidates = await this.prisma.ambulance.findMany({
        where: { status: AmbulanceStatus.AVAILABLE },
        include: {
          capabilities: true,
          crew: { where: { endedAt: null, isReady: true } },
          assignments: {
            where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
            select: { id: true },
          },
        },
        take: 50,
      });
    }

    const now = new Date();
    const eligibleCandidates: RankableAmbulanceCandidate[] = [];

    for (const amb of dbCandidates) {
      const eligibility = evaluateAmbulanceEligibility(
        {
          id: amb.id,
          status: amb.status as AmbulanceStatus,
          hasActiveAssignment: amb.assignments.length > 0,
          hasReadyCrew: amb.crew.length > 0,
          capabilities: amb.capabilities.map((c) => c.capability),
          latitude: amb.lastLatitude,
          longitude: amb.lastLongitude,
          lastLocationAt: amb.lastLocationAt,
          serviceRadiusKm: amb.serviceRadiusKm,
          baseLatitude: amb.baseLatitude,
          baseLongitude: amb.baseLongitude,
        },
        {
          now,
          staleThresholdSeconds: this.config.GPS_STALE_THRESHOLD_SECONDS,
          requiredCapabilities: emergency.requiredCapabilities,
          emergencyLatitude: emergency.latitude,
          emergencyLongitude: emergency.longitude,
        },
      );

      if (!eligibility.eligible || amb.lastLatitude === null || amb.lastLongitude === null) {
        continue;
      }

      const route = await this.routing.estimateRoute(
        { latitude: amb.lastLatitude, longitude: amb.lastLongitude },
        { latitude: emergency.latitude, longitude: emergency.longitude },
      );

      eligibleCandidates.push({
        id: amb.id,
        callSign: amb.callSign,
        distanceKm: route.distanceKm,
        etaSeconds: route.durationSeconds,
        etaApproximate: route.approximate,
        capabilities: amb.capabilities.map((c) => c.capability),
      });
    }

    const strategy = this.strategies[strategyName] ?? this.strategies.LOWEST_ETA;
    const ranked = strategy.rank(eligibleCandidates, emergency.requiredCapabilities);

    // Stage 2: Attempt atomic reservation across ranked candidates
    const maxCandidatesToTry = Math.min(ranked.length, 5);
    for (let i = 0; i < maxCandidatesToTry; i++) {
      const candidate = ranked[i];
      this.metrics.allocationAttemptsTotal.inc({ outcome: 'attempt' });

      const reserved = await this.tryReserveCandidate(
        emergencyId,
        candidate.id,
        candidate.etaSeconds,
        candidate.etaApproximate,
        'SYSTEM',
        null,
        `Strategy:${strategy.name}`,
        correlationId,
      );

      if (reserved) {
        this.metrics.allocationAttemptsTotal.inc({ outcome: 'reserved' });
        await this.removeFromRedisGeo(candidate.id);
        return {
          allocated: true,
          assignmentId: reserved.assignmentId,
          ambulanceId: candidate.id,
        };
      }
      this.metrics.reservationConflictsTotal.inc();
    }

    // No candidate reserved — increment attempts and escalate if budget exhausted
    await executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
      const locked = await tx.emergency.findUnique({ where: { id: emergencyId } });
      if (!locked || locked.status !== EmergencyStatus.QUEUED) return;

      const nextAttempts = locked.allocationAttempts + 1;
      const exhausted = nextAttempts >= this.config.ALLOCATION_MAX_ATTEMPTS || ranked.length === 0;
      await tx.emergency.update({
        where: { id: emergencyId },
        data: {
          allocationAttempts: nextAttempts,
          noAmbulanceAvailable: true,
          escalationRequired: exhausted ? true : locked.escalationRequired,
          escalationReason: exhausted
            ? 'No eligible ambulance could be reserved; manual dispatcher coordination required'
            : locked.escalationReason,
          escalatedAt: exhausted ? new Date() : locked.escalatedAt,
          version: { increment: 1 },
        },
      });

      await this.audit.recordInTx(tx, {
        actorId: null,
        actorRole: 'SYSTEM',
        action: exhausted ? 'ALLOCATION_ESCALATED' : 'ALLOCATION_NO_CANDIDATE',
        resourceType: 'EMERGENCY',
        resourceId: emergencyId,
        emergencyId,
        correlationId,
        metadata: { candidateCount: ranked.length, attempt: nextAttempts },
      });

      if (exhausted) {
        await this.outbox.enqueueInTx(tx, {
          eventType: 'EmergencyEscalated',
          aggregateType: 'EMERGENCY',
          aggregateId: emergencyId,
          payload: { emergencyId, reason: 'NO_AMBULANCE_AVAILABLE' },
        });
      }
    });

    this.metrics.allocationAttemptsTotal.inc({ outcome: 'exhausted' });
    return { allocated: false, reason: 'No eligible ambulance available' };
  }

  /**
   * Dispatcher manual allocation with version check and strict atomic conditional reservation.
   */
  public async manualAllocate(
    emergencyId: string,
    ambulanceId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
    reason?: string,
  ) {
    const emergency = await this.prisma.emergency.findUnique({ where: { id: emergencyId } });
    if (!emergency) throw new NotFoundException('Emergency not found');
    if (emergency.version !== expectedVersion) {
      throw new DomainConflictException(
        ApiErrorCode.VERSION_CONFLICT,
        `Emergency version mismatch: expected ${expectedVersion}, actual ${emergency.version}`,
      );
    }

    const amb = await this.prisma.ambulance.findUnique({ where: { id: ambulanceId } });
    if (!amb) throw new NotFoundException('Ambulance not found');

    const dist =
      amb.lastLatitude !== null && amb.lastLongitude !== null
        ? haversineDistanceKm(
            { latitude: amb.lastLatitude, longitude: amb.lastLongitude },
            { latitude: emergency.latitude, longitude: emergency.longitude },
          )
        : haversineDistanceKm(
            { latitude: amb.baseLatitude, longitude: amb.baseLongitude },
            { latitude: emergency.latitude, longitude: emergency.longitude },
          );
    const route = await this.routing.estimateRoute(
      {
        latitude: amb.lastLatitude ?? amb.baseLatitude,
        longitude: amb.lastLongitude ?? amb.baseLongitude,
      },
      { latitude: emergency.latitude, longitude: emergency.longitude },
    );

    const reserved = await this.tryReserveCandidate(
      emergencyId,
      ambulanceId,
      route.durationSeconds,
      route.approximate || dist >= 0,
      Role.DISPATCHER,
      actor.id,
      reason ?? 'Manual dispatcher allocation',
      correlationId,
    );

    if (!reserved) {
      throw new DomainConflictException(
        ApiErrorCode.RESOURCE_UNAVAILABLE,
        'Selected ambulance is no longer AVAILABLE or emergency is not QUEUED',
      );
    }

    await this.removeFromRedisGeo(ambulanceId);
    return reserved;
  }

  /**
   * Crew accepts a pending reservation. Mutually exclusive with reservation expiry.
   */
  public async acceptAssignment(
    assignmentId: string,
    expectedVersion: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const preCheck = await this.prisma.ambulanceAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!preCheck) throw new NotFoundException('Assignment not found');

    if (
      !actor.roles.includes(Role.DISPATCHER) &&
      (!actor.roles.includes(Role.CREW) || actor.ambulanceId !== preCheck.ambulanceId)
    ) {
      throw new ForbiddenException('Not authorized to accept this ambulance assignment');
    }

    const actorRole = actor.roles.includes(Role.DISPATCHER) ? Role.DISPATCHER : Role.CREW;

    return executeInTransaction(
      this.prisma,
      async (tx) => {
        // Strict Global Lock Order: Emergency -> Ambulance -> AmbulanceAssignment
        await lockRowsInOrder(tx, 'emergencies', [preCheck.emergencyId]);
        await lockRowsInOrder(tx, 'ambulances', [preCheck.ambulanceId]);
        await lockRowsInOrder(tx, 'ambulance_assignments', [assignmentId]);

        const assignment = await tx.ambulanceAssignment.findUniqueOrThrow({
          where: { id: assignmentId },
        });
        const emergency = await tx.emergency.findUniqueOrThrow({
          where: { id: assignment.emergencyId },
        });
        const ambulance = await tx.ambulance.findUniqueOrThrow({
          where: { id: assignment.ambulanceId },
        });

        if (assignment.version !== expectedVersion) {
          throw new DomainConflictException(
            ApiErrorCode.VERSION_CONFLICT,
            `Assignment version mismatch: expected ${expectedVersion}, actual ${assignment.version}`,
          );
        }

        if (assignment.status !== AssignmentStatus.RESERVED) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            `Assignment is ${assignment.status}, cannot accept`,
          );
        }

        const now = new Date();
        if (assignment.expiresAt.getTime() <= now.getTime()) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            'Reservation has expired and cannot be accepted',
          );
        }

        assertTransition(
          'Assignment',
          ASSIGNMENT_TRANSITIONS,
          assignment.status as AssignmentStatus,
          AssignmentStatus.ACCEPTED,
          actorRole,
        );
        EmergencyStateMachine.assertTransition(
          emergency.status as EmergencyStatus,
          EmergencyStatus.DRIVER_ACCEPTED,
          actorRole,
        );
        AmbulanceStateMachine.assertTransition(
          ambulance.status as AmbulanceStatus,
          AmbulanceStatus.ASSIGNED,
          actorRole,
        );

        const updatedAssignment = await tx.ambulanceAssignment.update({
          where: { id: assignment.id },
          data: {
            status: AssignmentStatus.ACCEPTED,
            acceptedAt: now,
            version: { increment: 1 },
          },
        });

        await tx.ambulance.update({
          where: { id: ambulance.id },
          data: {
            status: AmbulanceStatus.ASSIGNED,
            version: { increment: 1 },
          },
        });

        const updatedEmergency = await tx.emergency.update({
          where: { id: emergency.id },
          data: {
            status: EmergencyStatus.DRIVER_ACCEPTED,
            noAmbulanceAvailable: false,
            escalationRequired: false,
            version: { increment: 1 },
          },
        });

        await tx.emergencyStateHistory.create({
          data: {
            emergencyId: emergency.id,
            fromState: emergency.status,
            toState: EmergencyStatus.DRIVER_ACCEPTED,
            actorId: actor.id,
            actorRole,
            version: updatedEmergency.version,
          },
        });

        const existingTrip = await tx.trip.findUnique({ where: { emergencyId: emergency.id } });
        const trip = existingTrip
          ? await (async () => {
              await lockRowsInOrder(tx, 'trips', [existingTrip.id]);
              return tx.trip.update({
                where: { id: existingTrip.id },
                data: {
                  ambulanceId: ambulance.id,
                  assignmentId: assignment.id,
                  status: TripStatus.CREATED,
                  arrivedPickupAt: null,
                  pickedUpAt: null,
                  arrivedHospitalAt: null,
                  handoverAt: null,
                  completedAt: null,
                  version: { increment: 1 },
                },
              });
            })()
          : await tx.trip.create({
              data: {
                emergencyId: emergency.id,
                ambulanceId: ambulance.id,
                assignmentId: assignment.id,
                status: TripStatus.CREATED,
              },
            });

        await this.audit.recordInTx(tx, {
          actorId: actor.id,
          actorRole,
          action: 'ASSIGNMENT_ACCEPTED',
          resourceType: 'AMBULANCE_ASSIGNMENT',
          resourceId: assignment.id,
          emergencyId: emergency.id,
          correlationId,
          metadata: { ambulanceId: ambulance.id, tripId: trip.id },
        });

        await this.outbox.enqueueInTx(tx, {
          eventType: 'AssignmentAccepted',
          aggregateType: 'ASSIGNMENT',
          aggregateId: assignment.id,
          payload: {
            assignmentId: assignment.id,
            emergencyId: emergency.id,
            ambulanceId: ambulance.id,
            tripId: trip.id,
            emergencyVersion: updatedEmergency.version,
          },
        });

        return { assignment: updatedAssignment, trip };
      },
      { onRetry: () => this.metrics.deadlockRetriesTotal.inc() },
    );
  }

  /**
   * Crew rejects a pending reservation. Safely releases ambulance and re-queues emergency.
   */
  public async rejectAssignment(
    assignmentId: string,
    expectedVersion: number,
    reason: string | undefined,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const preCheck = await this.prisma.ambulanceAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!preCheck) throw new NotFoundException('Assignment not found');

    if (
      !actor.roles.includes(Role.DISPATCHER) &&
      (!actor.roles.includes(Role.CREW) || actor.ambulanceId !== preCheck.ambulanceId)
    ) {
      throw new ForbiddenException('Not authorized to reject this ambulance assignment');
    }

    const result = await executeInTransaction(
      this.prisma,
      async (tx) => {
        await lockRowsInOrder(tx, 'emergencies', [preCheck.emergencyId]);
        await lockRowsInOrder(tx, 'ambulances', [preCheck.ambulanceId]);
        await lockRowsInOrder(tx, 'ambulance_assignments', [assignmentId]);

        const assignment = await tx.ambulanceAssignment.findUniqueOrThrow({
          where: { id: assignmentId },
        });
        const emergency = await tx.emergency.findUniqueOrThrow({
          where: { id: assignment.emergencyId },
        });
        const ambulance = await tx.ambulance.findUniqueOrThrow({
          where: { id: assignment.ambulanceId },
          include: { crew: { where: { endedAt: null, isReady: true } } },
        });

        if (assignment.version !== expectedVersion) {
          throw new DomainConflictException(
            ApiErrorCode.VERSION_CONFLICT,
            `Assignment version mismatch: expected ${expectedVersion}, actual ${assignment.version}`,
          );
        }

        if (assignment.status !== AssignmentStatus.RESERVED) {
          throw new DomainConflictException(
            ApiErrorCode.STATE_TRANSITION_CONFLICT,
            `Assignment is ${assignment.status}, cannot reject`,
          );
        }

        assertTransition(
          'Assignment',
          ASSIGNMENT_TRANSITIONS,
          assignment.status as AssignmentStatus,
          AssignmentStatus.REJECTED,
          Role.CREW,
        );
        EmergencyStateMachine.assertTransition(
          emergency.status as EmergencyStatus,
          EmergencyStatus.QUEUED,
          Role.CREW,
        );

        const nextAmbStatus =
          ambulance.crew.length > 0 ? AmbulanceStatus.AVAILABLE : AmbulanceStatus.OFFLINE;
        AmbulanceStateMachine.assertTransition(
          ambulance.status as AmbulanceStatus,
          nextAmbStatus,
          Role.CREW,
        );

        const updatedAssign = await tx.ambulanceAssignment.update({
          where: { id: assignment.id },
          data: {
            status: AssignmentStatus.REJECTED,
            releasedAt: new Date(),
            reason: reason ?? 'Driver rejected offer',
            version: { increment: 1 },
          },
        });

        await tx.ambulance.update({
          where: { id: ambulance.id },
          data: { status: nextAmbStatus, version: { increment: 1 } },
        });

        const updatedEmg = await tx.emergency.update({
          where: { id: emergency.id },
          data: { status: EmergencyStatus.QUEUED, version: { increment: 1 } },
        });

        await tx.emergencyStateHistory.create({
          data: {
            emergencyId: emergency.id,
            fromState: emergency.status,
            toState: EmergencyStatus.QUEUED,
            actorId: actor.id,
            actorRole: Role.CREW,
            reason: reason ?? 'Driver rejected offer',
            version: updatedEmg.version,
          },
        });

        await this.audit.recordInTx(tx, {
          actorId: actor.id,
          actorRole: Role.CREW,
          action: 'ASSIGNMENT_REJECTED',
          resourceType: 'AMBULANCE_ASSIGNMENT',
          resourceId: assignment.id,
          emergencyId: emergency.id,
          correlationId,
          metadata: { reason: reason ?? null },
        });

        await this.outbox.enqueueInTx(tx, {
          eventType: 'AssignmentRejected',
          aggregateType: 'ASSIGNMENT',
          aggregateId: assignment.id,
          payload: {
            assignmentId: assignment.id,
            emergencyId: emergency.id,
            ambulanceId: ambulance.id,
          },
        });

        return { updatedAssign, ambulance };
      },
      { onRetry: () => this.metrics.deadlockRetriesTotal.inc() },
    );

    if (
      result.ambulance.lastLatitude !== null &&
      result.ambulance.lastLongitude !== null &&
      result.ambulance.crew.length > 0
    ) {
      await this.syncRedisGeo(
        result.ambulance.id,
        result.ambulance.lastLongitude,
        result.ambulance.lastLatitude,
      );
    }

    return result.updatedAssign;
  }

  /**
   * Guarded expiration release called by BullMQ timeout worker and periodic recovery scanner.
   * Strictly checks reservationId, generation, RESERVED status, and server expiresAt <= NOW().
   */
  public async expireAssignmentIfPending(
    assignmentId: string,
    expectedGeneration: number,
    correlationId = 'timeout-worker',
  ): Promise<{ expired: boolean; reason?: string }> {
    const preCheck = await this.prisma.ambulanceAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!preCheck) return { expired: false, reason: 'Assignment not found' };
    if (preCheck.generation !== expectedGeneration) {
      return { expired: false, reason: 'Stale generation job ignored' };
    }
    if (preCheck.status !== AssignmentStatus.RESERVED) {
      return { expired: false, reason: `Already in ${preCheck.status}` };
    }

    const result = await executeInTransaction(
      this.prisma,
      async (tx) => {
        await lockRowsInOrder(tx, 'emergencies', [preCheck.emergencyId]);
        await lockRowsInOrder(tx, 'ambulances', [preCheck.ambulanceId]);
        await lockRowsInOrder(tx, 'ambulance_assignments', [assignmentId]);

        const assignment = await tx.ambulanceAssignment.findUniqueOrThrow({
          where: { id: assignmentId },
        });

        if (
          assignment.generation !== expectedGeneration ||
          assignment.status !== AssignmentStatus.RESERVED
        ) {
          return { expired: false as const, reason: 'State or generation changed' };
        }

        const now = new Date();
        if (assignment.expiresAt.getTime() > now.getTime()) {
          return { expired: false as const, reason: 'Expiration deadline not yet reached' };
        }

        const emergency = await tx.emergency.findUniqueOrThrow({
          where: { id: assignment.emergencyId },
        });
        const ambulance = await tx.ambulance.findUniqueOrThrow({
          where: { id: assignment.ambulanceId },
          include: { crew: { where: { endedAt: null, isReady: true } } },
        });

        assertTransition(
          'Assignment',
          ASSIGNMENT_TRANSITIONS,
          assignment.status as AssignmentStatus,
          AssignmentStatus.EXPIRED,
          'SYSTEM',
        );

        await tx.ambulanceAssignment.update({
          where: { id: assignment.id },
          data: {
            status: AssignmentStatus.EXPIRED,
            releasedAt: now,
            reason: 'Acceptance window expired',
            version: { increment: 1 },
          },
        });

        const nextAmbStatus =
          ambulance.crew.length > 0 ? AmbulanceStatus.AVAILABLE : AmbulanceStatus.OFFLINE;
        if (ambulance.status === AmbulanceStatus.RESERVED) {
          await tx.ambulance.update({
            where: { id: ambulance.id },
            data: { status: nextAmbStatus, version: { increment: 1 } },
          });
        }

        if (emergency.status === EmergencyStatus.AMBULANCE_RESERVED) {
          const nextEmg = await tx.emergency.update({
            where: { id: emergency.id },
            data: { status: EmergencyStatus.QUEUED, version: { increment: 1 } },
          });
          await tx.emergencyStateHistory.create({
            data: {
              emergencyId: emergency.id,
              fromState: emergency.status,
              toState: EmergencyStatus.QUEUED,
              actorId: null,
              actorRole: 'SYSTEM',
              reason: 'Assignment reservation expired',
              version: nextEmg.version,
            },
          });
        }

        await this.audit.recordInTx(tx, {
          actorId: null,
          actorRole: 'SYSTEM',
          action: 'ASSIGNMENT_EXPIRED',
          resourceType: 'AMBULANCE_ASSIGNMENT',
          resourceId: assignment.id,
          emergencyId: emergency.id,
          correlationId,
          metadata: { generation: assignment.generation },
        });

        await this.outbox.enqueueInTx(tx, {
          eventType: 'AssignmentExpired',
          aggregateType: 'ASSIGNMENT',
          aggregateId: assignment.id,
          payload: {
            assignmentId: assignment.id,
            emergencyId: emergency.id,
            ambulanceId: ambulance.id,
          },
        });

        this.metrics.expiredReservationsTotal.inc();
        return { expired: true as const, ambulance };
      },
      { onRetry: () => this.metrics.deadlockRetriesTotal.inc() },
    );

    if (
      result.expired &&
      result.ambulance.lastLatitude !== null &&
      result.ambulance.lastLongitude !== null &&
      result.ambulance.crew.length > 0
    ) {
      await this.syncRedisGeo(
        result.ambulance.id,
        result.ambulance.lastLongitude,
        result.ambulance.lastLatitude,
      );
    }

    return { expired: result.expired, reason: result.expired ? undefined : result.reason };
  }

  private async tryReserveCandidate(
    emergencyId: string,
    ambulanceId: string,
    etaSeconds: number,
    etaApprox: boolean,
    actorRole: Role | 'SYSTEM',
    actorId: string | null,
    reason: string,
    correlationId: string,
  ): Promise<{ assignmentId: string; generation: number; expiresAt: string } | null> {
    try {
      return await executeInTransaction(
        this.prisma,
        async (tx) => {
          // Global lock order: Emergency first
          await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
          const emergency = await tx.emergency.findUnique({ where: { id: emergencyId } });
          if (!emergency || emergency.status !== EmergencyStatus.QUEUED) {
            return null;
          }

          EmergencyStateMachine.assertTransition(
            EmergencyStatus.QUEUED,
            EmergencyStatus.AMBULANCE_RESERVED,
            actorRole,
          );

          // Atomic conditional reservation on Ambulance
          const reservedRows = await tx.$queryRaw<Array<{ id: string; version: number }>>`
            UPDATE ambulances
            SET status = 'RESERVED',
                version = version + 1,
                updated_at = NOW()
            WHERE id = ${ambulanceId}::uuid
              AND status = 'AVAILABLE'
            RETURNING id, version
          `;

          if (reservedRows.length === 0) {
            return null;
          }

          const latestGen = await tx.ambulanceAssignment.aggregate({
            where: { emergencyId },
            _max: { generation: true },
          });
          const generation = (latestGen._max.generation ?? 0) + 1;
          const expiresAt = new Date(
            Date.now() + this.config.ACCEPTANCE_WINDOW_SECONDS * 1000,
          );

          const assignment = await tx.ambulanceAssignment.create({
            data: {
              emergencyId,
              ambulanceId,
              generation,
              status: AssignmentStatus.RESERVED,
              etaSeconds,
              etaApprox,
              expiresAt,
              reason,
            },
          });

          const updatedEmergency = await tx.emergency.update({
            where: { id: emergencyId },
            data: {
              status: EmergencyStatus.AMBULANCE_RESERVED,
              allocationAttempts: { increment: 1 },
              noAmbulanceAvailable: false,
              version: { increment: 1 },
            },
          });

          await tx.emergencyStateHistory.create({
            data: {
              emergencyId,
              fromState: EmergencyStatus.QUEUED,
              toState: EmergencyStatus.AMBULANCE_RESERVED,
              actorId,
              actorRole,
              reason,
              version: updatedEmergency.version,
            },
          });

          await this.audit.recordInTx(tx, {
            actorId,
            actorRole,
            action: 'AMBULANCE_RESERVED',
            resourceType: 'AMBULANCE_ASSIGNMENT',
            resourceId: assignment.id,
            emergencyId,
            correlationId,
            metadata: { ambulanceId, generation, expiresAt: expiresAt.toISOString(), reason },
          });

          await this.outbox.enqueueInTx(tx, {
            eventType: 'AmbulanceReserved',
            aggregateType: 'ASSIGNMENT',
            aggregateId: assignment.id,
            payload: {
              assignmentId: assignment.id,
              emergencyId,
              ambulanceId,
              generation,
              expiresAt: expiresAt.toISOString(),
              emergencyVersion: updatedEmergency.version,
            },
          });

          return {
            assignmentId: assignment.id,
            generation,
            expiresAt: expiresAt.toISOString(),
          };
        },
        { onRetry: () => this.metrics.deadlockRetriesTotal.inc() },
      );
    } catch (err) {
      // Partial unique index violation (e.g. concurrent reservation on same emergency or ambulance)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return null;
      }
      throw err;
    }
  }

  private async discoverCandidateIds(longitude: number, latitude: number): Promise<string[]> {
    try {
      const results = await this.cacheRedis.geosearch(
        'ambulances:geo:available',
        'FROMLONLAT',
        longitude,
        latitude,
        'BYRADIUS',
        50,
        'km',
        'ASC',
        'COUNT',
        25,
      );
      return Array.isArray(results) ? (results as string[]) : [];
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'Redis GEO unavailable; falling back to PostgreSQL candidate discovery',
      );
      return [];
    }
  }

  private async syncRedisGeo(ambulanceId: string, longitude: number, latitude: number): Promise<void> {
    try {
      await this.cacheRedis.geoadd('ambulances:geo:available', longitude, latitude, ambulanceId);
    } catch {
      // Hint only
    }
  }

  private async removeFromRedisGeo(ambulanceId: string): Promise<void> {
    try {
      await this.cacheRedis.zrem('ambulances:geo:available', ambulanceId);
    } catch {
      // Hint only
    }
  }
}

