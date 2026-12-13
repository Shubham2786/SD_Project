import { loadLocalEnv } from '../../scripts/seed/env-loader';
loadLocalEnv();
import { loadEnvConfig } from '@smart-ambulance/config';
import { createPrismaClient, PrismaClient } from '@smart-ambulance/database';
import {
  AmbulanceStatus,
  AssignmentStatus,
  EmergencyCategory,
  EmergencyStatus,
  HospitalResourceType,
  LocationSource,
  Role,
} from '@smart-ambulance/types';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import pino from 'pino';
import { AuditService } from '../../apps/api/src/modules/audit/audit.module';
import { AuthenticatedUser, AuthorizationPolicyService } from '../../apps/api/src/modules/authorization/authorization.module';
import { DispatchService } from '../../apps/api/src/modules/dispatch/dispatch.service';
import { EmergenciesService } from '../../apps/api/src/modules/emergencies/emergencies.service';
import { MockRoutingAdapter, ResilientRoutingProxy } from '../../apps/api/src/modules/integrations/integrations.module';
import { MetricsService } from '../../apps/api/src/modules/metrics/metrics.module';
import { OutboxService } from '../../apps/api/src/modules/outbox/outbox.module';
import { WorkerDomainProcessor } from '../../apps/worker/src/dispatch-processor';
import { OutboxPublisher } from '../../apps/worker/src/outbox-publisher';
import { QUEUE_NAMES } from '../../apps/worker/src/queues';

const runSuite = process.env.RUN_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

runSuite('Failure Recovery & Outbox Integration Suite', () => {
  let prisma: PrismaClient;
  let cacheRedis: Redis;
  let queueRedis: Redis;
  let dispatchQueue: Queue;
  let hospitalQueue: Queue;
  let notifQueue: Queue;
  let config: ReturnType<typeof loadEnvConfig>;
  let emergenciesService: EmergenciesService;
  let dispatchService: DispatchService;
  let workerProcessor: WorkerDomainProcessor;
  let outboxPublisher: OutboxPublisher;
  let patientActor: AuthenticatedUser;
  let testAmbulanceId: string;

  beforeAll(async () => {
    config = loadEnvConfig();
    prisma = createPrismaClient(config.DATABASE_URL);
    await prisma.$connect();

    cacheRedis = new Redis(config.REDIS_CACHE_URL, { maxRetriesPerRequest: 2 });
    queueRedis = new Redis(config.REDIS_QUEUE_URL, { maxRetriesPerRequest: null });
    dispatchQueue = new Queue(QUEUE_NAMES.DISPATCH_CRITICAL, { connection: queueRedis });
    hospitalQueue = new Queue(QUEUE_NAMES.HOSPITAL_DEADLINES, { connection: queueRedis });
    notifQueue = new Queue(QUEUE_NAMES.NOTIFICATIONS, { connection: queueRedis });

    const logger = pino({ level: 'silent' });
    const metrics = new MetricsService();
    const audit = new AuditService(prisma as never);
    const outbox = new OutboxService();
    const authPolicy = new AuthorizationPolicyService(prisma as never);
    const routing = new ResilientRoutingProxy(new MockRoutingAdapter());

    emergenciesService = new EmergenciesService(prisma as never, audit, outbox, authPolicy, metrics);
    dispatchService = new DispatchService(
      prisma as never,
      audit,
      outbox,
      metrics,
      config,
      cacheRedis,
      routing,
    );
    workerProcessor = new WorkerDomainProcessor(prisma, config, logger);
    outboxPublisher = new OutboxPublisher(
      prisma,
      dispatchQueue,
      hospitalQueue,
      notifQueue,
      cacheRedis,
      logger,
    );

    const suffix = randomUUID().slice(0, 8);
    const pUser = await prisma.user.create({
      data: {
        email: `rec-pat-${suffix}@test.local`,
        passwordHash: 'hash',
        fullName: 'Recovery Patient',
        roles: { create: [{ role: Role.PATIENT }] },
        patientProfile: { create: {} },
      },
    });
    const cUser = await prisma.user.create({
      data: {
        email: `rec-crew-${suffix}@test.local`,
        passwordHash: 'hash',
        fullName: 'Recovery Crew',
        roles: { create: [{ role: Role.CREW }] },
      },
    });
    await prisma.ambulance.updateMany({
      where: { status: { in: [AmbulanceStatus.AVAILABLE, AmbulanceStatus.RESERVED] } },
      data: { status: AmbulanceStatus.OFFLINE },
    });

    const amb = await prisma.ambulance.create({
      data: {
        callSign: `AMB-REC-${suffix}`,
        plateNumber: `KA-REC-${suffix}`,
        status: AmbulanceStatus.AVAILABLE,
        baseLatitude: 12.9716,
        baseLongitude: 77.5946,
        lastLatitude: 12.9716,
        lastLongitude: 77.5946,
        lastAccuracyMeters: 5,
        lastLocationAt: new Date(),
        lastTrackingSession: `rec-${suffix}`,
        lastSequenceNumber: 1,
        capabilities: { create: [{ capability: 'BLS' }] },
        crew: { create: [{ userId: cUser.id, isReady: true }] },
      },
    });
    testAmbulanceId = amb.id;

    patientActor = {
      id: pUser.id,
      email: pUser.email,
      fullName: pUser.fullName,
      roles: [Role.PATIENT],
      hospitalId: null,
      ambulanceId: null,
      authMode: 'bearer',
    };
  });

  afterAll(async () => {
    await prisma.ambulance.updateMany({
      where: { callSign: { in: ['AMB-ALPHA-01', 'AMB-BRAVO-02'] } },
      data: { status: AmbulanceStatus.AVAILABLE, lastLocationAt: new Date() },
    });
    await prisma.ambulance.update({
      where: { id: testAmbulanceId },
      data: { status: AmbulanceStatus.OFFLINE },
    });
    await Promise.allSettled([
      dispatchQueue.close(),
      hospitalQueue.close(),
      notifQueue.close(),
      queueRedis.quit(),
      cacheRedis.quit(),
      prisma.$disconnect(),
    ]);
  });

  it('1. Crash after DB commit: OutboxPublisher recovers and publishes pending OutboxEvent to BullMQ', async () => {
    // Clean up older test outbox backlog so our test event is processed immediately
    await prisma.outboxEvent.updateMany({
      where: { status: { in: ['PENDING', 'CLAIMED'] } },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });

    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.CARDIAC,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `outbox-rec-${randomUUID()}`,
      },
      patientActor,
      'outbox-recovery',
    );

    // OutboxEvent is PENDING immediately after SOS commit
    const pendingBefore = await prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: sos.emergency.id, eventType: 'EmergencyCreated' },
    });
    expect(pendingBefore.status).toBe('PENDING');

    // Simulate worker crash mid-claim (abandoned claim with expired lease)
    await prisma.outboxEvent.update({
      where: { id: pendingBefore.id },
      data: {
        status: 'CLAIMED',
        claimedBy: 'dead-worker',
        claimExpiresAt: new Date(Date.now() - 5000),
      },
    });

    const publishedCount = await outboxPublisher.pollAndPublishBatch(50);
    expect(publishedCount).toBeGreaterThanOrEqual(1);

    const publishedAfter = await prisma.outboxEvent.findUniqueOrThrow({
      where: { id: pendingBefore.id },
    });
    expect(publishedAfter.status).toBe('PUBLISHED');
  });

  it('2. Periodic recovery scan catches expired ambulance reservation when BullMQ delayed job was lost', async () => {
    // Clean up older test outbox backlog so our test event is processed immediately
    await prisma.outboxEvent.updateMany({
      where: { status: { in: ['PENDING', 'CLAIMED'] } },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });

    // Ensure our test ambulance has a fresh GPS timestamp and is AVAILABLE
    await prisma.ambulance.update({
      where: { id: testAmbulanceId },
      data: { status: AmbulanceStatus.AVAILABLE, lastLocationAt: new Date() },
    });
    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.TRAUMA,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `scan-rec-${randomUUID()}`,
      },
      patientActor,
      'scan-recovery',
    );

    const alloc = await dispatchService.allocateEmergency(sos.emergency.id, 'LOWEST_ETA');
    expect(alloc.allocated).toBe(true);

    // Simulate lost BullMQ delayed job by backdating expiresAt in PostgreSQL
    await prisma.ambulanceAssignment.update({
      where: { id: alloc.assignmentId! },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    const scanResult = await workerProcessor.runRecoveryScan();
    expect(scanResult.expiredAssignments).toBeGreaterThanOrEqual(1);

    const assignAfter = await prisma.ambulanceAssignment.findUniqueOrThrow({
      where: { id: alloc.assignmentId! },
    });
    expect(assignAfter.status).toBe(AssignmentStatus.EXPIRED);

    const emgAfter = await prisma.emergency.findUniqueOrThrow({
      where: { id: sos.emergency.id },
    });
    expect(emgAfter.status).toBe(EmergencyStatus.QUEUED);
  });

  it('3. Redis outage degrades gracefully without breaking PostgreSQL allocation', async () => {
    const brokenRedis = new Redis({ host: '127.0.0.1', port: 63999, maxRetriesPerRequest: 0, lazyConnect: true });
    const metrics = new MetricsService();
    const audit = new AuditService(prisma as never);
    const outbox = new OutboxService();
    const routing = new ResilientRoutingProxy(new MockRoutingAdapter());
    const degradedDispatch = new DispatchService(
      prisma as never,
      audit,
      outbox,
      metrics,
      config,
      brokenRedis,
      routing,
    );

    // Clean up older test outbox backlog so our test event is processed immediately
    await prisma.outboxEvent.updateMany({
      where: { status: { in: ['PENDING', 'CLAIMED'] } },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });

    await prisma.ambulance.update({
      where: { id: testAmbulanceId },
      data: { status: AmbulanceStatus.AVAILABLE, lastLocationAt: new Date() },
    });
    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.RESPIRATORY,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `redis-down-${randomUUID()}`,
      },
      patientActor,
      'redis-outage',
    );

    // Falls back to PostgreSQL candidate discovery when Redis GEO errors
    const alloc = await degradedDispatch.allocateEmergency(sos.emergency.id, 'LOWEST_ETA');
    expect(alloc.allocated).toBe(true);
    expect(alloc.ambulanceId).toBe(testAmbulanceId);

    // Clean up reservation for subsequent runs
    await prisma.ambulanceAssignment.update({
      where: { id: alloc.assignmentId! },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await workerProcessor.runRecoveryScan();
    await brokenRedis.quit().catch(() => undefined);
  });

  it('4. Stale worker job (older generation) cannot release a newer accepted assignment', async () => {
    // Clean up older test outbox backlog so our test event is processed immediately
    await prisma.outboxEvent.updateMany({
      where: { status: { in: ['PENDING', 'CLAIMED'] } },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });

    await prisma.ambulance.update({
      where: { id: testAmbulanceId },
      data: { status: AmbulanceStatus.AVAILABLE, lastLocationAt: new Date() },
    });
    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.GENERAL_MEDICAL,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `stale-job-${randomUUID()}`,
      },
      patientActor,
      'stale-gen',
    );

    const alloc = await dispatchService.allocateEmergency(sos.emergency.id, 'LOWEST_ETA');
    expect(alloc.allocated).toBe(true);

    // Try expiring with wrong (older) generation 0
    const res = await dispatchService.expireAssignmentIfPending(alloc.assignmentId!, 0, 'stale-job');
    expect(res.expired).toBe(false);

    const assign = await prisma.ambulanceAssignment.findUniqueOrThrow({
      where: { id: alloc.assignmentId! },
    });
    expect(assign.status).toBe(AssignmentStatus.RESERVED);

    // Ensure HospitalResourceType imported cleanly
    expect(HospitalResourceType.EMERGENCY_BED).toBe('EMERGENCY_BED');
  });
});
