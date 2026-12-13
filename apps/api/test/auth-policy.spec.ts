import { Role } from '@smart-ambulance/types';
import {
  AuthenticatedUser,
  AuthorizationPolicyService,
} from '../src/modules/authorization/authorization.module';

describe('AuthorizationPolicyService (Resource-Level IDOR Protection)', () => {
  const makeUser = (overrides: Partial<AuthenticatedUser>): AuthenticatedUser => ({
    id: 'user-1',
    email: 'test@demo.local',
    fullName: 'Test User',
    roles: [Role.PATIENT],
    hospitalId: null,
    ambulanceId: null,
    authMode: 'bearer',
    ...overrides,
  });

  it('allows patient only for own emergency and denies other patients or admins', async () => {
    const prisma = {
      emergency: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'emg-1',
          callerId: 'patient-owner',
          patientProfile: { userId: 'patient-owner' },
          assignments: [{ ambulanceId: 'amb-1' }],
          hospitalReservations: [{ hospitalId: 'hosp-1' }],
        }),
      },
    };
    const policy = new AuthorizationPolicyService(prisma as never);

    expect(
      await policy.canAccessEmergency(makeUser({ id: 'patient-owner', roles: [Role.PATIENT] }), 'emg-1'),
    ).toBe(true);

    expect(
      await policy.canAccessEmergency(makeUser({ id: 'patient-other', roles: [Role.PATIENT] }), 'emg-1'),
    ).toBe(false);

    // Admin must NOT automatically get unrestricted emergency clinical access
    expect(
      await policy.canAccessEmergency(makeUser({ id: 'admin-1', roles: [Role.ADMIN] }), 'emg-1'),
    ).toBe(false);

    // Assigned crew & reserved hospital staff ARE authorized
    expect(
      await policy.canAccessEmergency(
        makeUser({ id: 'crew-1', roles: [Role.CREW], ambulanceId: 'amb-1' }),
        'emg-1',
      ),
    ).toBe(true);

    expect(
      await policy.canAccessEmergency(
        makeUser({ id: 'hosp-1-staff', roles: [Role.HOSPITAL_STAFF], hospitalId: 'hosp-1' }),
        'emg-1',
      ),
    ).toBe(true);
  });
});

