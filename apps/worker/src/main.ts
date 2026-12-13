import { loadEnvConfig } from '@smart-ambulance/config';
import { createPrismaClient } from '@smart-ambulance/database';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import pino from 'pino';
import { WorkerDomainProcessor } from './dispatch-processor';
import { OutboxPublisher } from './outbox-publisher';
import { QUEUE_NAMES } from './queues';

const logger = pino({ name: 'smart-ambulance-worker' });

async function bootstrap(): Promise<void> {
  const config = loadEnvConfig();
  const prisma = createPrismaClient(config.DATABASE_URL);
  await prisma.$connect();

  const queueConnection = new Redis(config.REDIS_QUEUE_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });
  const cacheConnection = new Redis(config.REDIS_CACHE_URL, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
  });

  const dispatchQueue = new Queue(QUEUE_NAMES.DISPATCH_CRITICAL, { connection: queueConnection });
  const hospitalQueue = new Queue(QUEUE_NAMES.HOSPITAL_DEADLINES, { connection: queueConnection });
  const notifQueue = new Queue(QUEUE_NAMES.NOTIFICATIONS, { connection: queueConnection });

  const outboxPublisher = new OutboxPublisher(
    prisma,
    dispatchQueue,
    hospitalQueue,
    notifQueue,
    cacheConnection,
    logger,
  );
  const processor = new WorkerDomainProcessor(prisma, config, logger);

  const dispatchWorker = new Worker(
    QUEUE_NAMES.DISPATCH_CRITICAL,
    async (job) => {
      if (job.name === 'allocate-emergency') {
        const shouldRun = await processor.markEventProcessedOrSkip(
          'dispatch-allocate',
          String(job.data.outboxEventId ?? job.id),
        );
        if (!shouldRun) return;
        await processor.allocateQueuedEmergency(String(job.data.emergencyId));
      } else if (job.name === 'expire-assignment') {
        await processor.expireAssignment(
          String(job.data.assignmentId),
          Number(job.data.generation),
        );
      }
    },
    { connection: queueConnection, concurrency: 5 },
  );

  const hospitalWorker = new Worker(
    QUEUE_NAMES.HOSPITAL_DEADLINES,
    async (job) => {
      if (job.name === 'expire-hospital-reservation') {
        await processor.expireHospitalReservation(String(job.data.reservationId));
      }
    },
    { connection: queueConnection, concurrency: 3 },
  );

  const notifWorker = new Worker(
    QUEUE_NAMES.NOTIFICATIONS,
    async (job) => {
      logger.debug({ jobId: job.id, eventType: job.data?.eventType }, 'Processed notification domain event');
    },
    { connection: queueConnection, concurrency: 4 },
  );

  // Outbox poller & periodic recovery scanner
  const outboxTimer = setInterval(() => {
    void outboxPublisher.pollAndPublishBatch().catch((err) => {
      logger.error({ err: err instanceof Error ? err.message : String(err) }, 'Outbox poll error');
    });
  }, 500);

  const recoveryTimer = setInterval(() => {
    void processor.runRecoveryScan().catch((err) => {
      logger.error({ err: err instanceof Error ? err.message : String(err) }, 'Recovery scan error');
    });
  }, 10000);

  logger.info('Smart Ambulance worker process started (Outbox, Dispatch, Hospital Deadlines, Recovery)');

  const shutdown = async () => {
    clearInterval(outboxTimer);
    clearInterval(recoveryTimer);
    await Promise.allSettled([
      dispatchWorker.close(),
      hospitalWorker.close(),
      notifWorker.close(),
      dispatchQueue.close(),
      hospitalQueue.close(),
      notifQueue.close(),
      queueConnection.quit(),
      cacheConnection.quit(),
      prisma.$disconnect(),
    ]);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

if (require.main === module) {
  void bootstrap();
}
