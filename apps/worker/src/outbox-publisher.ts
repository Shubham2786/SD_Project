import { PrismaClient } from '@smart-ambulance/database';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import { Logger } from 'pino';
import { QUEUE_NAMES } from './queues';

export interface ClaimedOutboxRow {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
  attempts: number;
}

/**
 * Claims pending or abandoned outbox rows safely across multiple worker replicas
 * using PostgreSQL `FOR UPDATE SKIP LOCKED`, then routes them to BullMQ queues and
 * Redis Pub/Sub for real-time Socket.IO broadcasts.
 */
export class OutboxPublisher {
  private readonly workerId = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly dispatchQueue: Queue,
    private readonly hospitalQueue: Queue,
    private readonly notifQueue: Queue,
    private readonly cacheRedis: Redis,
    private readonly logger: Logger,
  ) {}

  public async pollAndPublishBatch(batchSize = 50): Promise<number> {
    const claimed = await this.prisma.$queryRaw<ClaimedOutboxRow[]>`
      UPDATE outbox_events
      SET status = 'CLAIMED',
          claimed_by = ${this.workerId},
          claim_expires_at = NOW() + INTERVAL '30 seconds',
          attempts = attempts + 1
      WHERE id IN (
        SELECT id FROM outbox_events
        WHERE (
          status = 'PENDING'
          OR (status = 'CLAIMED' AND claim_expires_at < NOW())
        )
        AND available_at <= NOW()
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${batchSize}
      )
      RETURNING id, event_type, aggregate_type, aggregate_id, payload, attempts
    `;

    for (const row of claimed) {
      try {
        await this.routeEvent(row);
        await this.prisma.outboxEvent.update({
          where: { id: row.id },
          data: { status: 'PUBLISHED', publishedAt: new Date(), lastError: null },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const backoffSec = Math.min(60, Math.pow(2, Math.min(row.attempts, 6)));
        await this.prisma.outboxEvent.update({
          where: { id: row.id },
          data: {
            status: row.attempts >= 10 ? 'FAILED' : 'PENDING',
            availableAt: new Date(Date.now() + backoffSec * 1000),
            lastError: message,
          },
        });
        this.logger.error({ outboxId: row.id, eventType: row.event_type, err: message }, 'Outbox publish failed');
      }
    }

    return claimed.length;
  }

  private async routeEvent(row: ClaimedOutboxRow): Promise<void> {
    const payload = row.payload ?? {};

    // 1. Real-time Socket.IO broadcast via Redis Pub/Sub (non-blocking)
    await this.broadcastRealtime(row);

    // 2. Durable BullMQ job scheduling with deterministic jobIds
    switch (row.event_type) {
      case 'EmergencyCreated':
      case 'AssignmentRejected':
      case 'AssignmentExpired': {
        const emergencyId = String(payload.emergencyId ?? row.aggregate_id);
        await this.dispatchQueue.add(
          'allocate-emergency',
          { outboxEventId: row.id, emergencyId },
          {
            jobId: `alloc-${row.id}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 500 },
            removeOnComplete: 500,
          },
        );
        break;
      }

      case 'AmbulanceReserved': {
        const assignmentId = String(payload.assignmentId ?? row.aggregate_id);
        const generation = Number(payload.generation ?? 1);
        const expiresAtMs = new Date(String(payload.expiresAt)).getTime();
        const delayMs = Math.max(0, expiresAtMs - Date.now());
        await this.dispatchQueue.add(
          'expire-assignment',
          { outboxEventId: row.id, assignmentId, generation },
          {
            jobId: `exp-assign-${assignmentId}-g${generation}`,
            delay: delayMs,
            attempts: 3,
            backoff: { type: 'exponential', delay: 500 },
            removeOnComplete: 500,
          },
        );
        break;
      }

      case 'HospitalReserved': {
        const reservationId = String(payload.reservationId ?? row.aggregate_id);
        const expiresAtMs = new Date(String(payload.expiresAt)).getTime();
        const delayMs = Math.max(0, expiresAtMs - Date.now());
        await this.hospitalQueue.add(
          'expire-hospital-reservation',
          { outboxEventId: row.id, reservationId },
          {
            jobId: `exp-hosp-${reservationId}`,
            delay: delayMs,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: 500,
          },
        );
        break;
      }

      default:
        await this.notifQueue.add(
          'domain-notification',
          { outboxEventId: row.id, eventType: row.event_type, payload },
          {
            jobId: `notif-${row.id}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: 500,
          },
        );
        break;
    }
  }

  private async broadcastRealtime(row: ClaimedOutboxRow): Promise<void> {
    try {
      const payload = row.payload ?? {};
      const rooms = ['dispatcher:DEFAULT'];
      if (typeof payload.emergencyId === 'string') {
        rooms.push(`emergency:${payload.emergencyId}`);
      }
      if (typeof payload.ambulanceId === 'string') {
        rooms.push(`ambulance:${payload.ambulanceId}`);
      }
      if (typeof payload.hospitalId === 'string') {
        rooms.push(`hospital:${payload.hospitalId}`);
      }

      await this.cacheRedis.publish(
        'realtime:domain_events',
        JSON.stringify({
          rooms,
          envelope: {
            eventId: row.id,
            eventType: `domain.${row.event_type}`,
            resourceType: row.aggregate_type,
            resourceId: row.aggregate_id,
            version: Number(payload.version ?? payload.emergencyVersion ?? 1),
            serverTimestamp: new Date().toISOString(),
            payload,
          },
        }),
      );
    } catch {
      // Redis unavailability must not fail durable BullMQ outbox publication
    }
  }
}

export { QUEUE_NAMES };

