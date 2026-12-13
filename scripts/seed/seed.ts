import { createPrismaClient } from '@smart-ambulance/database';
import { loadLocalEnv } from './env-loader';

loadLocalEnv();
import {
  AmbulanceStatus,
  HospitalResourceType,
  Role,
} from '@smart-ambulance/types';
import * as argon2 from 'argon2';

async function main(): Promise<void> {
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  await prisma.$connect();

  const demoPasswordHash = await argon2.hash('DemoPass123!', { type: argon2.argon2id });

  // 1. Seed Hospitals & Capacities
  const hospitalData = [
    {
      code: 'HOSP-CITY-GEN',
      name: 'City General Trauma & Emergency Hospital',
      address: '100 Central Ave, Bengaluru',
      latitude: 12.976,
      longitude: 77.601,
      facilities: ['ED', 'ICU', 'TRAUMA', 'CT_SCAN'],
      capacities: [
        { resourceType: HospitalResourceType.EMERGENCY_BED, totalCapacity: 12, occupiedCapacity: 4 },
        { resourceType: HospitalResourceType.ICU_BED, totalCapacity: 5, occupiedCapacity: 2 },
        { resourceType: HospitalResourceType.TRAUMA_BAY, totalCapacity: 3, occupiedCapacity: 1 },
      ],
    },
    {
      code: 'HOSP-METRO-HEART',
      name: 'Metro Cardiac & Critical Care Institute',
      address: '24 Residency Rd, Bengaluru',
      latitude: 12.968,
      longitude: 77.612,
      facilities: ['ED', 'ICU', 'CARDIAC_CATH'],
      capacities: [
        { resourceType: HospitalResourceType.EMERGENCY_BED, totalCapacity: 8, occupiedCapacity: 2 },
        { resourceType: HospitalResourceType.ICU_BED, totalCapacity: 6, occupiedCapacity: 1 },
      ],
    },
    {
      code: 'HOSP-ST-MARY',
      name: 'St. Mary Maternal & General Hospital',
      address: '88 Richmond Circle, Bengaluru',
      latitude: 12.961,
      longitude: 77.595,
      facilities: ['ED', 'MATERNITY', 'ICU'],
      capacities: [
        { resourceType: HospitalResourceType.EMERGENCY_BED, totalCapacity: 10, occupiedCapacity: 5 },
        { resourceType: HospitalResourceType.MATERNITY_BED, totalCapacity: 6, occupiedCapacity: 2 },
        { resourceType: HospitalResourceType.ICU_BED, totalCapacity: 2, occupiedCapacity: 1 },
      ],
    },
  ];

  const hospitals: Array<{ id: string; code: string }> = [];
  for (const h of hospitalData) {
    const existing = await prisma.hospital.findUnique({ where: { code: h.code } });
    if (existing) {
      hospitals.push({ id: existing.id, code: existing.code });
      continue;
    }
    const created = await prisma.hospital.create({
      data: {
        code: h.code,
        name: h.name,
        address: h.address,
        latitude: h.latitude,
        longitude: h.longitude,
        facilities: { create: h.facilities.map((f) => ({ facility: f })) },
        capacities: {
          create: h.capacities.map((c) => ({
            resourceType: c.resourceType,
            totalCapacity: c.totalCapacity,
            occupiedCapacity: c.occupiedCapacity,
            reservedCapacity: 0,
            unavailableCapacity: 0,
          })),
        },
      },
    });
    hospitals.push({ id: created.id, code: created.code });
  }

  // 2. Seed Demo Users across all roles
  const usersToSeed = [
    { email: 'patient@demo.local', fullName: 'Aarav Patient', role: Role.PATIENT },
    { email: 'crew1@demo.local', fullName: 'Vikram Crew-1', role: Role.CREW },
    { email: 'crew2@demo.local', fullName: 'Meera Crew-2', role: Role.CREW },
    { email: 'dispatcher@demo.local', fullName: 'Priya Dispatcher', role: Role.DISPATCHER },
    {
      email: 'hospital@demo.local',
      fullName: 'Dr. Nair Hospital Staff',
      role: Role.HOSPITAL_STAFF,
      hospitalId: hospitals[0].id,
    },
    { email: 'admin@demo.local', fullName: 'Rohan System Admin', role: Role.ADMIN },
  ];

  const userMap = new Map<string, string>();
  for (const u of usersToSeed) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    if (existing) {
      userMap.set(u.email, existing.id);
      continue;
    }
    const created = await prisma.user.create({
      data: {
        email: u.email,
        passwordHash: demoPasswordHash,
        fullName: u.fullName,
        hospitalId: u.hospitalId ?? null,
        roles: { create: [{ role: u.role }] },
        patientProfile: u.role === Role.PATIENT ? { create: { bloodGroup: 'O+' } } : undefined,
      },
    });
    userMap.set(u.email, created.id);
  }

  // 3. Seed Ambulances + Capabilities + Crew Assignments
  const ambulances = [
    {
      callSign: 'AMB-ALPHA-01',
      plateNumber: 'KA-01-EM-1001',
      baseLatitude: 12.9716,
      baseLongitude: 77.5946,
      capabilities: ['BLS', 'ALS', 'CARDIAC'],
      crewEmail: 'crew1@demo.local',
    },
    {
      callSign: 'AMB-BRAVO-02',
      plateNumber: 'KA-01-EM-1002',
      baseLatitude: 12.965,
      baseLongitude: 77.605,
      capabilities: ['BLS', 'TRAUMA'],
      crewEmail: 'crew2@demo.local',
    },
  ];

  for (const a of ambulances) {
    const existing = await prisma.ambulance.findUnique({ where: { callSign: a.callSign } });
    if (existing) continue;
    const crewUserId = userMap.get(a.crewEmail)!;
    await prisma.ambulance.create({
      data: {
        callSign: a.callSign,
        plateNumber: a.plateNumber,
        status: AmbulanceStatus.AVAILABLE,
        baseLatitude: a.baseLatitude,
        baseLongitude: a.baseLongitude,
        lastLatitude: a.baseLatitude,
        lastLongitude: a.baseLongitude,
        lastAccuracyMeters: 10,
        lastLocationAt: new Date(),
        lastTrackingSession: `seed-${a.callSign}`,
        lastSequenceNumber: 1,
        capabilities: { create: a.capabilities.map((cap) => ({ capability: cap })) },
        crew: { create: [{ userId: crewUserId, isReady: true }] },
      },
    });
  }

  console.log('Seeded hospitals, demo accounts, and ambulances successfully.');
  await prisma.$disconnect();
}

void main();

