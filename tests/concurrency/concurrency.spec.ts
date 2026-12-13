import { loadLocalEnv } from '../../scripts/seed/env-loader';
loadLocalEnv();
import {
  createPrismaClient,
  executeInTransaction,
  PrismaClient,
} from '@smart-ambulance/database';
import {
  AmbulanceStatus,
  EmergencyCategory,
  HospitalResourceType,
  LocationSource,
  Role,
} from '@smart-ambulance/types';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import pino from 'pino';
import { AuditService } from '../../apps/api/src/modules/audit/audit.module';
import { AuthenticatedUser, AuthorizationPolicyService } from '../../apps/api/src/modules/authorization/authorization.module';
import { DispatchService } from '../../apps/api/src/modules/dispatch/dispatch.service';
import { EmergenciesService } from '../../apps/api/src/modules/emergencies/emergencies.service';
import { HospitalReservationsService } from '../../apps/api/src/modules/hospital-reservations/hospital-reservations.module';
import { HospitalsService } from '../../apps/api/src/modules/hospitals/hospitals.module';
import { MockRoutingAdapter, ResilientRoutingProxy } from '../../apps/api/src/modules/integrations/integrations.module';
import { MetricsService } from '../../apps/api/src/modules/metrics/metrics.module';
import { OutboxService } from '../../apps/api/src/modules/outbox/outbox.module';
import { AmbulancesService } from '../../apps/api/src/modules/ambulances/ambulances.module';
import { TripsService } from '../../apps/api/src/modules/trips/trips.module';
import { WorkerDomainProcessor } from '../../apps/worker/src/dispatch-processor';
import { loadEnvConfig } from '@smart-ambulance/config';

/**
 * Mandatory Real-PostgreSQL & Real-Redis Concurrency Test Suite (12 Scenarios).
 * Requires PostgreSQL and Redis running (skipped gracefully only if RUN_INTEGRATION_TESTS !== 'true').
 */
const runSuite = process.env.RUN_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

runSuite('Mandatory Concurrency & Invariant Suite (Real PostgreSQL + Redis)', () => {
  let prisma: PrismaClient;
  let prisma2: PrismaClient;
  let cacheRedis: Redis;
  let config: ReturnType<typeof loadEnvConfig>;
  let emergenciesService: EmergenciesService;
  let dispatchService: DispatchService;
  let ambulancesService: AmbulancesService;
  let hospitalsService: HospitalsService;
  let hospitalResService: HospitalReservationsService;
  let tripsService: TripsService;
  let workerProcessor: WorkerDomainProcessor;

  let patientActor: AuthenticatedUser;
  let crewActor: AuthenticatedUser;
  let dispatcherActor: AuthenticatedUser;
  let hospitalActor: AuthenticatedUser;
  let testAmbulanceId: string;
  let testHospitalId: string;

  beforeAll(async () => {
    config = loadEnvConfig();
    prisma = createPrismaClient(config.DATABASE_URL);
    prisma2 = createPrismaClient(config.DATABASE_URL);
    await Promise.all([prisma.$connect(), prisma2.$connect()]);

    cacheRedis = new Redis(config.REDIS_CACHE_URL, { maxRetriesPerRequest: 2 });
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
    ambulancesService = new AmbulancesService(
      prisma as never,
      audit,
      outbox,
      metrics,
      config,
      cacheRedis,
    );
    hospitalsService = new HospitalsService(prisma as never, audit, outbox, metrics);
    hospitalResService = new HospitalReservationsService(
      prisma as never,
      audit,
      outbox,
      authPolicy,
      metrics,
      config,
      routing,
    );
    tripsService = new TripsService(prisma as never, audit, outbox, authPolicy, metrics);
    workerProcessor = new WorkerDomainProcessor(prisma, config, pino({ level: 'silent' }));

    // Ensure clean test fixtures
    const suffix = randomUUID().slice(0, 8);
    const hosp = await prisma.hospital.create({
      data: {
        code: `TEST-HOSP-${suffix}`,
        name: `Test Hospital ${suffix}`,
        address: 'Test Rd',
        latitude: 12.976,
        longitude: 77.601,
        facilities: { create: [{ facility: 'ED' }, { facility: 'ICU' }] },
        capacities: {
          create: [
            {
              resourceType: HospitalResourceType.EMERGENCY_BED,
              totalCapacity: 1,
              occupiedCapacity: 0,
              reservedCapacity: 0,
              unavailableCapacity: 0,
            },
          ],
        },
      },
    });
    testHospitalId = hosp.id;

    const [pUser, cUser, dUser, hUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: `pat-${suffix}@test.local`,
          passwordHash: 'hash',
          fullName: 'Test Patient',
          roles: { create: [{ role: Role.PATIENT }] },
          patientProfile: { create: {} },
        },
      }),
      prisma.user.create({
        data: {
          email: `crew-${suffix}@test.local`,
          passwordHash: 'hash',
          fullName: 'Test Crew',
          roles: { create: [{ role: Role.CREW }] },
        },
      }),
      prisma.user.create({
        data: {
          email: `disp-${suffix}@test.local`,
          passwordHash: 'hash',
          fullName: 'Test Dispatcher',
          roles: { create: [{ role: Role.DISPATCHER }] },
        },
      }),
      prisma.user.create({
        data: {
          email: `hosp-${suffix}@test.local`,
          passwordHash: 'hash',
          fullName: 'Test Hosp Staff',
          hospitalId: testHospitalId,
          roles: { create: [{ role: Role.HOSPITAL_STAFF }] },
        },
      }),
    ]);

    // Isolate test so exactly 1 ambulance (testAmbulanceId) is AVAILABLE
    await prisma.ambulance.updateMany({
      where: { status: { in: [AmbulanceStatus.AVAILABLE, AmbulanceStatus.RESERVED] } },
      data: { status: AmbulanceStatus.OFFLINE },
    });

    const amb = await prisma.ambulance.create({
      data: {
        callSign: `AMB-TEST-${suffix}`,
        plateNumber: `KA-TEST-${suffix}`,
        status: AmbulanceStatus.AVAILABLE,
        baseLatitude: 12.9716,
        baseLongitude: 77.5946,
        lastLatitude: 12.9716,
        lastLongitude: 77.5946,
        lastAccuracyMeters: 5,
        lastLocationAt: new Date(),
        lastTrackingSession: `init-${suffix}`,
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
    crewActor = {
      id: cUser.id,
      email: cUser.email,
      fullName: cUser.fullName,
      roles: [Role.CREW],
      hospitalId: null,
      ambulanceId: testAmbulanceId,
      authMode: 'bearer',
    };
    dispatcherActor = {
      id: dUser.id,
      email: dUser.email,
      fullName: dUser.fullName,
      roles: [Role.DISPATCHER],
      hospitalId: null,
      ambulanceId: null,
      authMode: 'bearer',
    };
    hospitalActor = {
      id: hUser.id,
      email: hUser.email,
      fullName: hUser.fullName,
      roles: [Role.HOSPITAL_STAFF],
      hospitalId: testHospitalId,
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
    await Promise.allSettled([prisma.$disconnect(), prisma2.$disconnect(), cacheRedis.quit()]);
  });

  it('1 & 12. 100 simultaneous SOS requests competing for 1 ambulance across processes create at most 1 active assignment', async () => {
    const sosList = await Promise.all(
      Array.from({ length: 100 }).map((_, idx) =>
        emergenciesService.createSos(
          {
            emergencyType: EmergencyCategory.CARDIAC,
            latitude: 12.9716,
            longitude: 77.5946,
            locationSource: LocationSource.GPS,
            requiredCapabilities: [],
            idempotencyKey: `conc-100-${idx}-${randomUUID()}`,
          },
          patientActor,
          `corr-${idx}`,
        ),
      ),
    );

    const allocResults = await Promise.all(
      sosList.map((s, idx) =>
        idx % 2 === 0
          ? dispatchService.allocateEmergency(s.emergency.id, 'LOWEST_ETA')
          : workerProcessor.allocateQueuedEmergency(s.emergency.id).then((allocated) => ({ allocated })),
      ),
    );

    const reservedCount = allocResults.filter((r) => r.allocated).length;
    expect(reservedCount).toBe(1);

    const activeAssignments = await prisma.ambulanceAssignment.count({
      where: {
        ambulanceId: testAmbulanceId,
        status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] },
      },
    });
    expect(activeAssignments).toBe(1);
  });

  it('2. Concurrent SOS requests with identical idempotency key create exactly 1 emergency', async () => {
    const key = `same-idem-${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 10 }).map(() =>
        emergenciesService.createSos(
          {
            emergencyType: EmergencyCategory.TRAUMA,
            latitude: 12.9716,
            longitude: 77.5946,
            locationSource: LocationSource.GPS,
            requiredCapabilities: [],
            idempotencyKey: key,
          },
          patientActor,
          'idem-race',
        ),
      ),
    );
    const ids = new Set(results.map((r) => r.emergency.id));
    expect(ids.size).toBe(1);

    // Differing payload with same key must conflict
    await expect(
      emergenciesService.createSos(
        {
          emergencyType: EmergencyCategory.CARDIAC,
          latitude: 12.9716,
          longitude: 77.5946,
          locationSource: LocationSource.GPS,
          requiredCapabilities: [],
          idempotencyKey: key,
        },
        patientActor,
        'idem-conflict',
      ),
    ).rejects.toThrow();
  });

  it('3. Driver accept vs reservation expiry are mutually exclusive', async () => {
    const activeAssign = await prisma.ambulanceAssignment.findFirstOrThrow({
      where: { ambulanceId: testAmbulanceId, status: 'RESERVED' },
    });

    // Force expiresAt into the past to race expiry against accept
    await prisma.ambulanceAssignment.update({
      where: { id: activeAssign.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const [acceptRes, expireRes] = await Promise.allSettled([
      dispatchService.acceptAssignment(activeAssign.id, activeAssign.version, crewActor, 'race-accept'),
      dispatchService.expireAssignmentIfPending(activeAssign.id, activeAssign.generation, 'race-expire'),
    ]);

    const acceptSucceeded = acceptRes.status === 'fulfilled';
    const expireSucceeded = expireRes.status === 'fulfilled' && expireRes.value.expired;
    expect(acceptSucceeded && expireSucceeded).toBe(false);
    expect(expireSucceeded).toBe(true);
  });

  it('5. Dispatcher override racing against driver acceptance is mutually exclusive', async () => {
    await prisma.ambulance.update({
      where: { id: testAmbulanceId },
      data: { status: AmbulanceStatus.AVAILABLE, lastLocationAt: new Date() },
    });
    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.CARDIAC,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `override-race-${randomUUID()}`,
      },
      patientActor,
      'override-race',
    );
    const alloc = await dispatchService.manualAllocate(
      sos.emergency.id,
      testAmbulanceId,
      sos.emergency.version,
      dispatcherActor,
      'override-alloc',
    );
    const assign = await prisma.ambulanceAssignment.findUniqueOrThrow({
      where: { id: alloc.assignmentId },
    });
    const emg = await prisma.emergency.findUniqueOrThrow({
      where: { id: sos.emergency.id },
    });

    const [accRes, ovrRes] = await Promise.allSettled([
      dispatchService.acceptAssignment(assign.id, assign.version, crewActor, 'race-acc'),
      emergenciesService.dispatcherOverride(
        emg.id,
        {
          expectedVersion: emg.version,
          reason: 'Unit needed for higher priority dispatch',
          action: 'REASSIGN_AMBULANCE',
        },
        dispatcherActor,
        'race-ovr',
      ),
    ]);

    const accWon = accRes.status === 'fulfilled';
    const ovrWon = ovrRes.status === 'fulfilled';
    expect(accWon !== ovrWon).toBe(true);

    // Clean up if accepted so subsequent tests have ambulance free
    if (accWon) {
      await emergenciesService.dispatcherOverride(
        emg.id,
        {
          expectedVersion: emg.version + 1,
          reason: 'Cleanup after accept win',
          action: 'FORCE_CANCEL',
        },
        dispatcherActor,
        'cleanup-ovr',
      );
    }
  });

  it('4. Race cancellation against ambulance allocation never leaves active assignment on cancelled emergency', async () => {
    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.ACCIDENT,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `cancel-race-${randomUUID()}`,
      },
      patientActor,
      'cancel-race',
    );

    await Promise.allSettled([
      emergenciesService.requestCancellation(sos.emergency.id, sos.emergency.version, 'Mistake', patientActor, 'cancel'),
      dispatchService.allocateEmergency(sos.emergency.id),
    ]);

    const finalEmg = await prisma.emergency.findUniqueOrThrow({ where: { id: sos.emergency.id } });
    const activeAssign = await prisma.ambulanceAssignment.count({
      where: { emergencyId: sos.emergency.id, status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
    });
    if (finalEmg.status === 'CANCELLED') {
      expect(activeAssign).toBe(0);
    }
  });

  it('6 & 7. Two hospital reservations racing for 1 remaining bed allow at most 1 reservation and preserve capacity invariants', async () => {
    const [e1, e2] = await Promise.all([
      emergenciesService.createSos(
        {
          emergencyType: EmergencyCategory.CARDIAC,
          latitude: 12.9716,
          longitude: 77.5946,
          locationSource: LocationSource.GPS,
          requiredCapabilities: [],
          idempotencyKey: `hosp-race-1-${randomUUID()}`,
        },
        patientActor,
        'hr1',
      ),
      emergenciesService.createSos(
        {
          emergencyType: EmergencyCategory.CARDIAC,
          latitude: 12.9716,
          longitude: 77.5946,
          locationSource: LocationSource.GPS,
          requiredCapabilities: [],
          idempotencyKey: `hosp-race-2-${randomUUID()}`,
        },
        patientActor,
        'hr2',
      ),
    ]);

    await Promise.all([
      prisma.emergency.update({ where: { id: e1.emergency.id }, data: { status: 'HOSPITAL_SELECTION_PENDING' } }),
      prisma.emergency.update({ where: { id: e2.emergency.id }, data: { status: 'HOSPITAL_SELECTION_PENDING' } }),
    ]);

    const results = await Promise.allSettled([
      hospitalResService.reserveHospital(
        e1.emergency.id,
        { expectedVersion: e1.emergency.version, hospitalId: testHospitalId, resourceType: HospitalResourceType.EMERGENCY_BED },
        dispatcherActor,
        'hr1',
      ),
      hospitalResService.reserveHospital(
        e2.emergency.id,
        { expectedVersion: e2.emergency.version, hospitalId: testHospitalId, resourceType: HospitalResourceType.EMERGENCY_BED },
        dispatcherActor,
        'hr2',
      ),
    ]);

    const successes = results.filter((r) => r.status === 'fulfilled').length;
    expect(successes).toBe(1);

    const bucket = await prisma.hospitalCapacity.findUniqueOrThrow({
      where: {
        hospitalId_resourceType: {
          hospitalId: testHospitalId,
          resourceType: HospitalResourceType.EMERGENCY_BED,
        },
      },
    });
    expect(bucket.reservedCapacity).toBe(1);

    // Reducing total capacity below active reservation triggers reconciliation conflict
    await expect(
      hospitalsService.updateCapacity(
        testHospitalId,
        {
          expectedVersion: bucket.version,
          resourceType: HospitalResourceType.EMERGENCY_BED,
          totalCapacity: 0,
          occupiedCapacity: 0,
          unavailableCapacity: 0,
        },
        hospitalActor,
        'cap-conflict',
      ),
    ).rejects.toThrow();
  });

  it('8. Repeated background job execution is idempotent via ProcessedEvent', async () => {
    const evtId = `evt-${randomUUID()}`;
    const first = await workerProcessor.markEventProcessedOrSkip('test-consumer', evtId);
    const second = await workerProcessor.markEventProcessedOrSkip('test-consumer', evtId);
    expect(first).toBe(true);
    expect(second).toBe(false);
  });

  it('9. Stale GPS updates are rejected without overwriting newer sequence numbers', async () => {
    const session = `sess-${randomUUID()}`;
    const r1 = await ambulancesService.ingestGpsLocation(testAmbulanceId, {
      trackingSessionId: session,
      sequenceNumber: 10,
      latitude: 12.98,
      longitude: 77.6,
      accuracyMeters: 5,
      deviceTimestamp: new Date().toISOString(),
    });
    const stale = await ambulancesService.ingestGpsLocation(testAmbulanceId, {
      trackingSessionId: session,
      sequenceNumber: 5,
      latitude: 12.91,
      longitude: 77.51,
      accuracyMeters: 5,
      deviceTimestamp: new Date().toISOString(),
    });
    expect(r1.accepted).toBe(true);
    expect(stale.accepted).toBe(false);
  });

  it('10. Repeated handover completion requests do not duplicate bed consumption', async () => {
    // Release any leftover reservation on testHospitalId & ensure testAmbulanceId is AVAILABLE
    await prisma.hospitalReservation.updateMany({
      where: { hospitalId: testHospitalId, status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] } },
      data: { status: 'RELEASED', releasedAt: new Date() },
    });
    await prisma.hospitalCapacity.updateMany({
      where: { hospitalId: testHospitalId, resourceType: HospitalResourceType.EMERGENCY_BED },
      data: { totalCapacity: 2, occupiedCapacity: 0, reservedCapacity: 0, unavailableCapacity: 0 },
    });
    await prisma.ambulanceAssignment.updateMany({
      where: { ambulanceId: testAmbulanceId, status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
      data: { status: 'CANCELLED', releasedAt: new Date() },
    });
    await prisma.ambulance.update({
      where: { id: testAmbulanceId },
      data: { status: AmbulanceStatus.AVAILABLE, lastLocationAt: new Date() },
    });

    const sos = await emergenciesService.createSos(
      {
        emergencyType: EmergencyCategory.CARDIAC,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        requiredCapabilities: [],
        idempotencyKey: `trip-complete-${randomUUID()}`,
      },
      patientActor,
      'trip-complete',
    );

    const alloc = await dispatchService.manualAllocate(
      sos.emergency.id,
      testAmbulanceId,
      sos.emergency.version,
      dispatcherActor,
      'trip-alloc',
    );
    const assign = await prisma.ambulanceAssignment.findUniqueOrThrow({ where: { id: alloc.assignmentId } });
    const accepted = await dispatchService.acceptAssignment(assign.id, assign.version, crewActor, 'trip-acc');
    const trip1 = await tripsService.arrivePickup(accepted.trip.id, accepted.trip.version, crewActor, 'arr-p');
    const trip2 = await tripsService.confirmPickup(trip1.id, trip1.version, crewActor, 'pick');

    const emgAfterPick = await prisma.emergency.findUniqueOrThrow({ where: { id: sos.emergency.id } });
    await prisma.emergency.update({
      where: { id: emgAfterPick.id },
      data: { status: 'HOSPITAL_SELECTION_PENDING' },
    });
    const hospRes = await hospitalResService.reserveHospital(
      emgAfterPick.id,
      { expectedVersion: emgAfterPick.version, hospitalId: testHospitalId, resourceType: HospitalResourceType.EMERGENCY_BED },
      crewActor,
      'hosp-res',
    );
    await hospitalResService.acceptReservation(hospRes.id, hospRes.version, hospitalActor, 'hosp-acc');
    const trip3 = await tripsService.arriveHospital(trip2.id, trip2.version, crewActor, 'arr-h');
    const handed = await tripsService.recordHandover(trip3.id, trip3.version, 'Stable handover', hospitalActor, 'hand');

    const comp1 = await tripsService.completeTrip(handed.trip.id, handed.trip.version, crewActor, 'comp-1');
    const comp2 = await tripsService.completeTrip(handed.trip.id, handed.trip.version, crewActor, 'comp-2');

    expect(comp1.alreadyCompleted).toBe(false);
    expect(comp2.alreadyCompleted).toBe(true);

    const finalBucket = await prisma.hospitalCapacity.findUniqueOrThrow({
      where: {
        hospitalId_resourceType: {
          hospitalId: testHospitalId,
          resourceType: HospitalResourceType.EMERGENCY_BED,
        },
      },
    });
    expect(finalBucket.occupiedCapacity).toBe(1);
    expect(finalBucket.reservedCapacity).toBe(0);
  });

  it('11. Bounded transaction retry handles simulated 40P01 deadlock error cleanly', async () => {
    let attempts = 0;
    const val = await executeInTransaction(
      prisma,
      async () => {
        attempts += 1;
        if (attempts < 2) {
          const err = new Error('deadlock detected') as Error & { code: string };
          err.code = '40P01';
          throw err;
        }
        return 'recovered';
      },
      { maxAttempts: 3, baseDelayMs: 5 },
    );
    expect(val).toBe('recovered');
    expect(attempts).toBe(2);
  });
});

