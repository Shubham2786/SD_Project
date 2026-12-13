import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { io as ioClient, Socket } from 'socket.io-client';
import { randomUUID } from 'crypto';
import { AppModule } from '../../apps/api/src/app.module';
import { RedisIoAdapter } from '../../apps/api/src/modules/tracking/redis-io.adapter';
import { loadEnvConfig } from '@smart-ambulance/config';
import { loadLocalEnv } from '../../scripts/seed/env-loader';
import { EmergencyCategory, HospitalResourceType, LocationSource } from '@smart-ambulance/types';

loadLocalEnv();

const runE2E = process.env.RUN_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

runE2E('Full HTTP + Socket.IO Lifecycle E2E (All Roles)', () => {
  let app: INestApplication;
  let redisAdapter: RedisIoAdapter;
  let baseUrl: string;

  beforeAll(async () => {
    const config = loadEnvConfig();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser(config.COOKIE_SECRET));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    redisAdapter = new RedisIoAdapter(app, config.REDIS_CACHE_URL, ['http://localhost:3000']);
    await redisAdapter.connectToRedis();
    app.useWebSocketAdapter(redisAdapter);

    await app.listen(0);
    const addr = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Refresh seeded HOSP-CITY-GEN capacity timestamps cleanly without deleting data
    const hospToken = await loginAs('hospital@demo.local');
    const hospsRes = await request(app.getHttpServer())
      .get('/api/v1/hospitals')
      .set('Authorization', `Bearer ${hospToken}`)
      .expect(200);
    const cityGen = (hospsRes.body as Array<{
      id: string;
      code: string;
      capacities: Array<{
        resourceType: string;
        totalCapacity: number;
        occupiedCapacity: number;
        unavailableCapacity: number;
        version: number;
      }>;
    }>).find((h) => h.code === 'HOSP-CITY-GEN');
    if (cityGen) {
      for (const cap of cityGen.capacities) {
        if (cap.resourceType === HospitalResourceType.EMERGENCY_BED) {
          await request(app.getHttpServer())
            .patch(`/api/v1/hospitals/${cityGen.id}/capacity`)
            .set('Authorization', `Bearer ${hospToken}`)
            .send({
              expectedVersion: cap.version,
              resourceType: cap.resourceType,
              totalCapacity: Math.max(cap.totalCapacity, cap.occupiedCapacity + 6),
              occupiedCapacity: cap.occupiedCapacity,
              unavailableCapacity: cap.unavailableCapacity,
            });
        }
      }
    }
  });

  afterAll(async () => {
    await Promise.allSettled([redisAdapter?.close(), app?.close()]);
  });

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'DemoPass123!', clientType: 'mobile' })
      .expect(200);
    return res.body.accessToken as string;
  }

  it('executes full workflow: SOS -> Allocate -> Accept -> GPS + Socket.IO -> Pickup -> Hospital -> Handover -> Complete -> Family Link', async () => {
    const [patientToken, dispatcherToken, crew1Token, hospitalToken, adminToken] =
      await Promise.all([
        loginAs('patient@demo.local'),
        loginAs('dispatcher@demo.local'),
        loginAs('crew1@demo.local'),
        loginAs('hospital@demo.local'),
        loginAs('admin@demo.local'),
      ]);

    // Health & Metrics check
    await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    await request(app.getHttpServer()).get('/api/v1/metrics').expect(200);

    // Ensure AMB-ALPHA-01 has no leftover interrupted-run emergency and is AVAILABLE + fresh GPS
    const ambListRes = await request(app.getHttpServer())
      .get('/api/v1/ambulances')
      .set('Authorization', `Bearer ${crew1Token}`)
      .expect(200);
    const ambAlpha = (
      ambListRes.body.items as Array<{
        id: string;
        callSign: string;
        status: string;
        version: number;
        activeEmergencyId: string | null;
      }>
    ).find((a) => a.callSign === 'AMB-ALPHA-01')!;
    if (ambAlpha.activeEmergencyId) {
      const staleEmg = await request(app.getHttpServer())
        .get(`/api/v1/emergencies/${ambAlpha.activeEmergencyId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const st = staleEmg.body;
      if (['PATIENT_PICKED_UP', 'HOSPITAL_SELECTION_PENDING', 'HOSPITAL_RESERVED', 'HOSPITAL_CONFIRMED', 'EN_ROUTE_TO_HOSPITAL', 'ARRIVED_AT_HOSPITAL', 'HANDOVER_PENDING'].includes(st.status)) {
        await request(app.getHttpServer())
          .post(`/api/v1/emergencies/${ambAlpha.activeEmergencyId}/override`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({
            expectedVersion: st.version,
            action: 'FORCE_HANDOVER_CLOSURE',
            reason: 'Recover interrupted post-pickup test emergency safely',
          });
      } else {
        await request(app.getHttpServer())
          .post(`/api/v1/emergencies/${ambAlpha.activeEmergencyId}/override`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({
            expectedVersion: st.version,
            action: 'CLOSE_UNFULFILLED',
            reason: 'Clean up interrupted prior E2E test emergency safely',
          });
      }
    }
    const postCleanAmbList = await request(app.getHttpServer())
      .get('/api/v1/ambulances')
      .set('Authorization', `Bearer ${crew1Token}`)
      .expect(200);
    const freshAlpha = (
      postCleanAmbList.body.items as Array<{
        id: string;
        callSign: string;
        status: string;
        version: number;
      }>
    ).find((a) => a.callSign === 'AMB-ALPHA-01')!;
    if (freshAlpha.status === 'OFFLINE') {
      await request(app.getHttpServer())
        .post(`/api/v1/ambulances/${freshAlpha.id}/availability`)
        .set('Authorization', `Bearer ${crew1Token}`)
        .send({ status: 'AVAILABLE', expectedVersion: freshAlpha.version, reason: 'E2E crew ready' });
    }
    await request(app.getHttpServer())
      .post(`/api/v1/ambulances/${ambAlpha.id}/location`)
      .set('Authorization', `Bearer ${crew1Token}`)
      .send({
        trackingSessionId: `e2e-heartbeat-${randomUUID()}`,
        sequenceNumber: 1,
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: 5,
        deviceTimestamp: new Date().toISOString(),
      })
      .expect(201);

    // 1. Patient submits SOS
    const sosRes = await request(app.getHttpServer())
      .post('/api/v1/emergencies')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        emergencyType: EmergencyCategory.CARDIAC,
        latitude: 12.9716,
        longitude: 77.5946,
        locationSource: LocationSource.GPS,
        addressOrLandmark: 'MG Road E2E',
        requiredCapabilities: [],
        idempotencyKey: `e2e-sos-${randomUUID()}`,
      })
      .expect(201);

    const emergencyId = sosRes.body.emergency.id as string;
    expect(sosRes.body.emergency.status).toBe('QUEUED');

    // Admin must NOT be able to access clinical emergency directly (RBAC/IDOR guard)
    await request(app.getHttpServer())
      .get(`/api/v1/emergencies/${emergencyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    // 2. Patient creates family tracking link
    const linkRes = await request(app.getHttpServer())
      .post('/api/v1/tracking-links')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ emergencyId, ttlMinutes: 60 })
      .expect(201);
    const trackingToken = linkRes.body.token as string;

    // 3. Dispatcher connects via Socket.IO & verifies authorized room subscription
    const wsClient: Socket = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { token: dispatcherToken },
    });
    try {
      await new Promise<void>((resolve, reject) => {
        wsClient.on('connect', () => resolve());
        wsClient.on('connect_error', (err: Error) => reject(err));
      });
      const subAck = await new Promise<{ ok: boolean }>((resolve) => {
        wsClient.emit('room:subscribe', { room: 'dispatcher:DEFAULT' }, resolve);
      });
      expect(subAck.ok).toBe(true);

      // 4. Dispatcher triggers allocation
      const allocRes = await request(app.getHttpServer())
        .post(`/api/v1/emergencies/${emergencyId}/allocate`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ strategy: 'LOWEST_ETA' })
        .expect(201);
      expect(allocRes.body.allocated).toBe(true);
      const assignmentId = allocRes.body.assignmentId as string;

      // Determine which crew was assigned (crew1 or crew2)
      const emgDetail = await request(app.getHttpServer())
        .get(`/api/v1/emergencies/${emergencyId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const assignedCallSign = emgDetail.body.activeAssignment.ambulanceCallSign as string;
      const assignedAmbId = emgDetail.body.activeAssignment.ambulanceId as string;
      const activeCrewToken =
        assignedCallSign === 'AMB-ALPHA-01' ? crew1Token : await loginAs('crew2@demo.local');

      // 5. Crew accepts assignment
      const accRes = await request(app.getHttpServer())
        .post(`/api/v1/assignments/${assignmentId}/accept`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({ expectedVersion: 1 })
        .expect(201);
      const tripId = accRes.body.trip.id as string;

      // 6. Crew sends GPS update and Socket.IO receives it
      const gpsEventPromise = new Promise<Record<string, unknown>>((resolve) => {
        wsClient.once('ambulance.location', (evt: Record<string, unknown>) => resolve(evt));
      });
      await request(app.getHttpServer())
        .post(`/api/v1/ambulances/${assignedAmbId}/location`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({
          trackingSessionId: `e2e-sess-${randomUUID()}`,
          sequenceNumber: 1,
          latitude: 12.973,
          longitude: 77.596,
          accuracyMeters: 5,
          deviceTimestamp: new Date().toISOString(),
        })
        .expect(201);
      const receivedGps = await gpsEventPromise;
      expect(receivedGps.resourceId).toBe(assignedAmbId);

      // Family public tracking view returns minimized progress
      const pubTrack = await request(app.getHttpServer())
        .get(`/api/v1/public/tracking/${trackingToken}`)
        .expect(200);
      expect(pubTrack.body.ambulanceCallSign).toBe(assignedCallSign);

      // 7. Arrive pickup -> Pickup -> Record observation -> Recommend hospitals
      const arrP = await request(app.getHttpServer())
        .post(`/api/v1/trips/${tripId}/arrive-pickup`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({ expectedVersion: 1 })
        .expect(201);

      const pickRes = await request(app.getHttpServer())
        .post(`/api/v1/trips/${tripId}/pickup`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({ expectedVersion: arrP.body.version })
        .expect(201);

      const emgPick = await request(app.getHttpServer())
        .get(`/api/v1/emergencies/${emergencyId}`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/emergencies/${emergencyId}/observations`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({
          expectedVersion: emgPick.body.version,
          observedSymptoms: ['Chest pain'],
          requiredFacilities: ['ED'],
          requiredResourceType: HospitalResourceType.EMERGENCY_BED,
        })
        .expect(201);

      const recsRes = await request(app.getHttpServer())
        .get(`/api/v1/emergencies/${emergencyId}/hospital-recommendations`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .expect(200);
      expect(recsRes.body.status).toBe('OK');
      expect(recsRes.body.recommendations.length).toBeGreaterThan(0);

      // Reserve City General Hospital (so hospital@demo.local can confirm)
      const hospitalsList = await request(app.getHttpServer())
        .get('/api/v1/hospitals')
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .expect(200);
      const cityGeneral = (hospitalsList.body as Array<{ id: string; code: string }>).find(
        (h) => h.code === 'HOSP-CITY-GEN',
      )!;

      const emgPreHosp = await request(app.getHttpServer())
        .get(`/api/v1/emergencies/${emergencyId}`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .expect(200);

      const resHosp = await request(app.getHttpServer())
        .post(`/api/v1/emergencies/${emergencyId}/hospital-reservations`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({
          expectedVersion: emgPreHosp.body.version,
          hospitalId: cityGeneral.id,
          resourceType: HospitalResourceType.EMERGENCY_BED,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/hospital-reservations/${resHosp.body.id}/accept`)
        .set('Authorization', `Bearer ${hospitalToken}`)
        .send({ expectedVersion: resHosp.body.version })
        .expect(201);

      // 8. Arrive hospital -> Handover -> Complete trip
      const arrH = await request(app.getHttpServer())
        .post(`/api/v1/trips/${tripId}/arrive-hospital`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({ expectedVersion: pickRes.body.version })
        .expect(201);

      const handRes = await request(app.getHttpServer())
        .post(`/api/v1/trips/${tripId}/handover`)
        .set('Authorization', `Bearer ${hospitalToken}`)
        .send({ expectedVersion: arrH.body.version, reason: 'Handed over to ER bay 2' })
        .expect(201);

      const compRes = await request(app.getHttpServer())
        .post(`/api/v1/trips/${tripId}/complete`)
        .set('Authorization', `Bearer ${activeCrewToken}`)
        .send({ expectedVersion: handRes.body.trip.version })
        .expect(201);
      expect(compRes.body.trip.status).toBe('COMPLETED');

      // Family link is automatically revoked upon trip completion
      await request(app.getHttpServer()).get(`/api/v1/public/tracking/${trackingToken}`).expect(404);

      // Simulation controls must be disabled in non-development environments (NODE_ENV=test -> 403)
      await request(app.getHttpServer())
        .get('/api/v1/simulation/invariants')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(403);
    } finally {
      wsClient.disconnect();
    }
  });

  it('supports phone OTP verification, cancellation token revocation, and patient-not-found closure', async () => {
    const dispatcherToken = await loginAs('dispatcher@demo.local');
    const otpPhone = `+919800${Math.floor(100000 + Math.random() * 899999)}`;

    // Request OTP (dev preview omitted in NODE_ENV=test by security requirement)
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ phone: otpPhone, purpose: 'CALLER_AUTH' })
      .expect(200);
    expect(reqRes.body.devOtpPreview).toBeUndefined();

    // Dispatcher phone SOS creation + family tracking link revocation on cancel
    const callSos = await request(app.getHttpServer())
      .post('/api/v1/emergencies')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        emergencyType: EmergencyCategory.GENERAL_MEDICAL,
        latitude: 12.972,
        longitude: 77.595,
        locationSource: LocationSource.DISPATCHER_CALL,
        callerPhone: '+919900112233',
        patientNameHint: 'Bystander Report',
        idempotencyKey: `e2e-phone-${randomUUID()}`,
      })
      .expect(201);

    const emgId = callSos.body.emergency.id as string;
    const emgVer = callSos.body.emergency.version as number;

    const shareRes = await request(app.getHttpServer())
      .post('/api/v1/tracking-links')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ emergencyId: emgId, ttlMinutes: 60 })
      .expect(201);
    const tok = shareRes.body.token as string;
    await request(app.getHttpServer()).get(`/api/v1/public/tracking/${tok}`).expect(200);

    // Dispatcher Force Cancel revokes tracking token atomically
    await request(app.getHttpServer())
      .post(`/api/v1/emergencies/${emgId}/override`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        expectedVersion: emgVer,
        action: 'CLOSE_UNFULFILLED',
        reason: 'Caller withdrew phone report before dispatch',
      })
      .expect(201);

    await request(app.getHttpServer()).get(`/api/v1/public/tracking/${tok}`).expect(404);

    // Audit filters work as expected
    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit?emergencyId=${emgId}&outcome=UNFULFILLED`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);
    expect(auditRes.body.items.length).toBeGreaterThan(0);
  });
});

