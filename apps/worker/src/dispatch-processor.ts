import { AppEnvConfig } from '@smart-ambulance/config';
import { executeInTransaction, lockRowsInOrder, Prisma, PrismaClient } from '@smart-ambulance/database';
import {
  AmbulanceRankingStrategy,
  ASSIGNMENT_TRANSITIONS,
  assertTransition,
  EmergencyStateMachine,
  estimateApproximateEtaSeconds,
  evaluateAmbulanceEligibility,
  haversineDistanceKm,
  LowestEtaAmbulanceStrategy,
  RankableAmbulanceCandidate,
} from '@smart-ambulance/domain';
import {
  AmbulanceStatus,
  AssignmentStatus,
  EmergencyStatus,
  HospitalReservationStatus,
} from '@smart-ambulance/types';
import { Logger } from 'pino';

/**
 * Worker-side transactional processor executing idempotent allocation,
 * guarded reservation expiry, hospital acknowledgment expiry, and recovery scans.
 */
export class WorkerDomainProcessor {
  private readonly strategy: AmbulanceRankingStrategy = new LowestEtaAmbulanceStrategy();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: AppEnvConfig,
    private readonly logger: Logger,
  ) {}

  public async markEventProcessedOrSkip(consumerName: string, eventId: string): Promise<boolean> {
    try {
      await this.prisma.processedEvent.create({
        data: { consumerName, eventId },
      });
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return false;
      }
      throw err;
    }
  }

  public async allocateQueuedEmergency(emergencyId: string): Promise<boolean> {
    const emergency = await this.prisma.emergency.findUnique({ where: { id: emergencyId } });
    if (!emergency || emergency.status !== EmergencyStatus.QUEUED) return false;

    const candidates = await this.prisma.ambulance.findMany({
      where: { status: AmbulanceStatus.AVAILABLE },
      include: {
        capabilities: true,
        crew: { where: { endedAt: null, isReady: true } },
        assignments: { where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } }, select: { id: true } },
      },
      take: 50,
    });

    const now = new Date();
    const eligible: RankableAmbulanceCandidate[] = [];
    for (const amb of candidates) {
      const check = evaluateAmbulanceEligibility(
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
      if (!check.eligible || amb.lastLatitude === null || amb.lastLongitude === null) continue;
      const distKm = haversineDistanceKm(
        { latitude: amb.lastLatitude, longitude: amb.lastLongitude },
        { latitude: emergency.latitude, longitude: emergency.longitude },
      );
      eligible.push({
        id: amb.id,
        callSign: amb.callSign,
        distanceKm: distKm,
        etaSeconds: estimateApproximateEtaSeconds(distKm),
        etaApproximate: true,
        capabilities: amb.capabilities.map((c) => c.capability),
      });
    }

    const ranked = this.strategy.rank(eligible, emergency.requiredCapabilities);
    for (const cand of ranked.slice(0, 5)) {
      const reserved = await this.tryReserveInTx(emergencyId, cand.id, cand.etaSeconds);
      if (reserved) return true;
    }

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
          escalationReason: exhausted ? 'Worker allocation exhausted; dispatcher coordination required' : locked.escalationReason,
          escalatedAt: exhausted ? new Date() : locked.escalatedAt,
          version: { increment: 1 },
        },
      });
    });

    return false;
  }

  public async expireAssignment(assignmentId: string, expectedGeneration: number): Promise<boolean> {
    const pre = await this.prisma.ambulanceAssignment.findUnique({ where: { id: assignmentId } });
    if (!pre || pre.generation !== expectedGeneration || pre.status !== AssignmentStatus.RESERVED) {
      return false;
    }

    const expired = await executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      await lockRowsInOrder(tx, 'ambulances', [pre.ambulanceId]);
      await lockRowsInOrder(tx, 'ambulance_assignments', [assignmentId]);

      const assign = await tx.ambulanceAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
      if (
        assign.generation !== expectedGeneration ||
        assign.status !== AssignmentStatus.RESERVED ||
        assign.expiresAt.getTime() > Date.now()
      ) {
        return false;
      }

      assertTransition('Assignment', ASSIGNMENT_TRANSITIONS, AssignmentStatus.RESERVED, AssignmentStatus.EXPIRED, 'SYSTEM');
      await tx.ambulanceAssignment.update({
        where: { id: assign.id },
        data: { status: AssignmentStatus.EXPIRED, releasedAt: new Date(), reason: 'Worker timeout expiry', version: { increment: 1 } },
      });

      const amb = await tx.ambulance.findUniqueOrThrow({
        where: { id: assign.ambulanceId },
        include: { crew: { where: { endedAt: null, isReady: true } } },
      });
      if (amb.status === AmbulanceStatus.RESERVED) {
        await tx.ambulance.update({
          where: { id: amb.id },
          data: { status: amb.crew.length > 0 ? AmbulanceStatus.AVAILABLE : AmbulanceStatus.OFFLINE, version: { increment: 1 } },
        });
      }

      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: assign.emergencyId } });
      if (emg.status === EmergencyStatus.AMBULANCE_RESERVED) {
        const updatedEmg = await tx.emergency.update({
          where: { id: emg.id },
          data: { status: EmergencyStatus.QUEUED, version: { increment: 1 } },
        });
        await tx.emergencyStateHistory.create({
          data: {
            emergencyId: emg.id,
            fromState: emg.status,
            toState: EmergencyStatus.QUEUED,
            actorId: null,
            actorRole: 'SYSTEM',
            reason: 'Acceptance window expired',
            version: updatedEmg.version,
          },
        });
        await tx.outboxEvent.create({
          data: {
            eventType: 'AssignmentExpired',
            aggregateType: 'ASSIGNMENT',
            aggregateId: assign.id,
            payload: { assignmentId: assign.id, emergencyId: emg.id, ambulanceId: amb.id },
          },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorId: null,
          actorRole: 'SYSTEM',
          action: 'ASSIGNMENT_EXPIRED',
          resourceType: 'AMBULANCE_ASSIGNMENT',
          resourceId: assign.id,
          emergencyId: emg.id,
          correlationId: 'worker-expiry',
        },
      });
      return true;
    });

    if (expired) {
      this.logger.info({ assignmentId, expectedGeneration }, 'Expired stale ambulance reservation');
    }
    return expired;
  }

  public async expireHospitalReservation(reservationId: string): Promise<boolean> {
    const pre = await this.prisma.hospitalReservation.findUnique({ where: { id: reservationId } });
    if (!pre || pre.status !== HospitalReservationStatus.PENDING_ACKNOWLEDGMENT) return false;

    return executeInTransaction(this.prisma, async (tx) => {
      await lockRowsInOrder(tx, 'emergencies', [pre.emergencyId]);
      const bucket = await tx.hospitalCapacity.findUniqueOrThrow({
        where: { hospitalId_resourceType: { hospitalId: pre.hospitalId, resourceType: pre.resourceType } },
      });
      await lockRowsInOrder(tx, 'hospital_capacities', [bucket.id]);
      await lockRowsInOrder(tx, 'hospital_reservations', [reservationId]);

      const res = await tx.hospitalReservation.findUniqueOrThrow({ where: { id: reservationId } });
      if (res.status !== HospitalReservationStatus.PENDING_ACKNOWLEDGMENT || res.expiresAt.getTime() > Date.now()) {
        return false;
      }

      await tx.hospitalReservation.update({
        where: { id: res.id },
        data: { status: HospitalReservationStatus.EXPIRED, releasedAt: new Date(), version: { increment: 1 } },
      });
      await tx.hospitalCapacity.update({
        where: { id: bucket.id },
        data: { reservedCapacity: { decrement: 1 }, version: { increment: 1 } },
      });

      const emg = await tx.emergency.findUniqueOrThrow({ where: { id: res.emergencyId } });
      const updated = await tx.emergency.update({
        where: { id: emg.id },
        data: {
          status: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
          hospitalAckOverdue: true,
          escalationRequired: true,
          escalationReason: 'Hospital acknowledgment deadline expired',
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
          reason: 'Hospital reservation deadline expired',
          version: updated.version,
        },
      });
      return true;
    });
  }

  /**
   * Periodic recovery scan catching expired reservations even if delayed BullMQ jobs were lost.
   */
  public async runRecoveryScan(): Promise<{ expiredAssignments: number; expiredHospitals: number }> {
    const now = new Date();
    const staleAssignments = await this.prisma.ambulanceAssignment.findMany({
      where: { status: AssignmentStatus.RESERVED, expiresAt: { lte: now } },
      take: 25,
    });
    let expiredAssignments = 0;
    for (const a of staleAssignments) {
      if (await this.expireAssignment(a.id, a.generation)) expiredAssignments++;
    }

    const staleHosp = await this.prisma.hospitalReservation.findMany({
      where: { status: HospitalReservationStatus.PENDING_ACKNOWLEDGMENT, expiresAt: { lte: now } },
      take: 25,
    });
    let expiredHospitals = 0;
    for (const h of staleHosp) {
      if (await this.expireHospitalReservation(h.id)) expiredHospitals++;
    }

    return { expiredAssignments, expiredHospitals };
  }

  private async tryReserveInTx(emergencyId: string, ambulanceId: string, etaSeconds: number): Promise<boolean> {
    try {
      return await executeInTransaction(this.prisma, async (tx) => {
        await lockRowsInOrder(tx, 'emergencies', [emergencyId]);
        const emergency = await tx.emergency.findUnique({ where: { id: emergencyId } });
        if (!emergency || emergency.status !== EmergencyStatus.QUEUED) return false;
        EmergencyStateMachine.assertTransition(EmergencyStatus.QUEUED, EmergencyStatus.AMBULANCE_RESERVED, 'SYSTEM');

        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          UPDATE ambulances SET status = 'RESERVED', version = version + 1, updated_at = NOW()
          WHERE id = ${ambulanceId}::uuid AND status = 'AVAILABLE'
          RETURNING id
        `;
        if (rows.length === 0) return false;

        const latestGen = await tx.ambulanceAssignment.aggregate({
          where: { emergencyId },
          _max: { generation: true },
        });
        const generation = (latestGen._max.generation ?? 0) + 1;
        const expiresAt = new Date(Date.now() + this.config.ACCEPTANCE_WINDOW_SECONDS * 1000);

        const assign = await tx.ambulanceAssignment.create({
          data: {
            emergencyId,
            ambulanceId,
            generation,
            status: AssignmentStatus.RESERVED,
            etaSeconds,
            etaApprox: true,
            expiresAt,
            reason: 'Worker automatic allocation',
          },
        });
        const updatedEmg = await tx.emergency.update({
          where: { id: emergencyId },
          data: { status: EmergencyStatus.AMBULANCE_RESERVED, allocationAttempts: { increment: 1 }, noAmbulanceAvailable: false, version: { increment: 1 } },
        });
        await tx.emergencyStateHistory.create({
          data: {
            emergencyId,
            fromState: EmergencyStatus.QUEUED,
            toState: EmergencyStatus.AMBULANCE_RESERVED,
            actorId: null,
            actorRole: 'SYSTEM',
            reason: 'Worker automatic allocation',
            version: updatedEmg.version,
          },
        });
        await tx.outboxEvent.create({
          data: {
            eventType: 'AmbulanceReserved',
            aggregateType: 'ASSIGNMENT',
            aggregateId: assign.id,
            payload: {
              assignmentId: assign.id,
              emergencyId,
              ambulanceId,
              generation,
              expiresAt: expiresAt.toISOString(),
              emergencyVersion: updatedEmg.version,
            },
          },
        });
        return true;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return false;
      }
      throw err;
    }
  }
}

