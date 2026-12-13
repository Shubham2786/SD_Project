import {
  AmbulanceStatus,
  AssignmentStatus,
  EmergencyCategory,
  EmergencyPriority,
  EmergencyStatus,
  HospitalReservationStatus,
  HospitalResourceType,
  Role,
} from '@smart-ambulance/types';
import {
  AMBULANCE_TRANSITIONS,
  ASSIGNMENT_TRANSITIONS,
  AmbulanceStateMachine,
  CapabilityAwareAllocationStrategy,
  CapacityAwareHospitalStrategy,
  EmergencyStateMachine,
  HOSPITAL_RESERVATION_TRANSITIONS,
  InvalidStateTransitionError,
  LowestEtaAmbulanceStrategy,
  LowestEtaHospitalStrategy,
  NearestEligibleAmbulanceStrategy,
  assertTransition,
  calculateEffectivePriority,
  evaluateAmbulanceEligibility,
  evaluateHospitalEligibility,
  getBasePriorityForCategory,
} from '../src';

describe('EmergencyStateMachine', () => {
  it('allows valid workflow transitions with authorized actors', () => {
    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.RECEIVED,
        EmergencyStatus.QUEUED,
        'SYSTEM',
      ),
    ).not.toThrow();

    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.AMBULANCE_RESERVED,
        EmergencyStatus.DRIVER_ACCEPTED,
        Role.CREW,
      ),
    ).not.toThrow();
  });

  it('rejects invalid transitions and unauthorized actors', () => {
    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.COMPLETED,
        EmergencyStatus.QUEUED,
        Role.DISPATCHER,
      ),
    ).toThrow(InvalidStateTransitionError);

    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.PATIENT_PICKED_UP,
        EmergencyStatus.CANCELLED,
        Role.PATIENT,
      ),
    ).toThrow(InvalidStateTransitionError);

    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.QUEUED,
        EmergencyStatus.AMBULANCE_RESERVED,
        Role.PATIENT,
      ),
    ).toThrow(InvalidStateTransitionError);
  });
});

describe('Ambulance & Lifecycle State Machines', () => {
  it('prevents an assigned ambulance from marking itself AVAILABLE directly', () => {
    expect(() =>
      AmbulanceStateMachine.assertTransition(
        AmbulanceStatus.ASSIGNED,
        AmbulanceStatus.AVAILABLE,
        Role.CREW,
      ),
    ).toThrow(InvalidStateTransitionError);
  });

  it('validates assignment and hospital reservation transitions', () => {
    expect(() =>
      assertTransition(
        'Assignment',
        ASSIGNMENT_TRANSITIONS,
        AssignmentStatus.RESERVED,
        AssignmentStatus.ACCEPTED,
        Role.CREW,
      ),
    ).not.toThrow();

    expect(() =>
      assertTransition(
        'HospitalReservation',
        HOSPITAL_RESERVATION_TRANSITIONS,
        HospitalReservationStatus.REJECTED,
        HospitalReservationStatus.CONFIRMED,
        Role.HOSPITAL_STAFF,
      ),
    ).toThrow(InvalidStateTransitionError);

    expect(AMBULANCE_TRANSITIONS.length).toBeGreaterThan(0);
  });
});

describe('Priority & Aging', () => {
  it('maps emergency categories deterministically and ages waiting items', () => {
    expect(getBasePriorityForCategory(EmergencyCategory.CARDIAC)).toBe(EmergencyPriority.CRITICAL);
    const created = new Date('2026-01-01T00:00:00Z');
    const later = new Date('2026-01-01T00:15:00Z');
    expect(calculateEffectivePriority(EmergencyPriority.LOW, created, later, 2, 100)).toBe(55);
  });
});

describe('Eligibility Chains & Ranking Strategies', () => {
  const now = new Date('2026-01-01T00:01:00Z');

  it('returns structured rejection reasons for ineligible ambulance', () => {
    const res = evaluateAmbulanceEligibility(
      {
        id: 'amb-1',
        status: AmbulanceStatus.RESERVED,
        hasActiveAssignment: true,
        hasReadyCrew: false,
        capabilities: ['BLS'],
        latitude: 12.97,
        longitude: 77.59,
        lastLocationAt: new Date('2026-01-01T00:00:00Z'),
        serviceRadiusKm: 20,
        baseLatitude: 12.97,
        baseLongitude: 77.59,
      },
      {
        now,
        staleThresholdSeconds: 15,
        requiredCapabilities: ['ALS'],
        emergencyLatitude: 12.97,
        emergencyLongitude: 77.59,
      },
    );
    expect(res.eligible).toBe(false);
    expect(res.reasons.length).toBeGreaterThanOrEqual(4);
  });

  it('evaluates hospital eligibility accurately', () => {
    const res = evaluateHospitalEligibility(
      {
        id: 'hosp-1',
        name: 'City General',
        isActive: true,
        facilities: ['ED', 'ICU'],
        resourceType: HospitalResourceType.ICU_BED,
        totalCapacity: 10,
        occupiedCapacity: 8,
        reservedCapacity: 1,
        unavailableCapacity: 0,
        capacityUpdatedAt: now,
      },
      {
        now,
        maxCapacityAgeSeconds: 300,
        requiredFacilities: ['ICU'],
        requiredResourceType: HospitalResourceType.ICU_BED,
      },
    );
    expect(res.eligible).toBe(true);
  });

  it('ranks ambulances deterministically across all three strategies', () => {
    const candidates = [
      {
        id: 'amb-b',
        callSign: 'AMB-B',
        distanceKm: 4.0,
        etaSeconds: 300,
        etaApproximate: false,
        capabilities: ['BLS', 'ALS', 'ICU'],
      },
      {
        id: 'amb-a',
        callSign: 'AMB-A',
        distanceKm: 2.5,
        etaSeconds: 300,
        etaApproximate: false,
        capabilities: ['BLS'],
      },
    ];

    expect(new LowestEtaAmbulanceStrategy().rank(candidates)[0].id).toBe('amb-a');
    expect(new NearestEligibleAmbulanceStrategy().rank(candidates)[0].id).toBe('amb-a');
    expect(new CapabilityAwareAllocationStrategy().rank(candidates, ['BLS'])[0].id).toBe('amb-a');
  });

  it('ranks hospitals using LowestEta and CapacityAware strategies', () => {
    const hospitals = [
      {
        hospitalId: 'h-1',
        hospitalName: 'Near Full',
        distanceKm: 2,
        etaSeconds: 240,
        etaApproximate: false,
        availableCapacity: 1,
        matchedFacilities: ['ED'],
        dataAgeSeconds: 10,
      },
      {
        hospitalId: 'h-2',
        hospitalName: 'More Headroom',
        distanceKm: 2.5,
        etaSeconds: 280,
        etaApproximate: false,
        availableCapacity: 8,
        matchedFacilities: ['ED'],
        dataAgeSeconds: 10,
      },
    ];

    expect(new LowestEtaHospitalStrategy().rank(hospitals)[0].hospitalId).toBe('h-1');
    expect(new CapacityAwareHospitalStrategy().rank(hospitals)[0].hospitalId).toBe('h-2');
  });

  it('supports audited breakdown requeue and dispatcher closure from ARRIVED_AT_PICKUP', () => {
    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.ARRIVED_AT_PICKUP,
        EmergencyStatus.QUEUED,
        Role.DISPATCHER,
      ),
    ).not.toThrow();

    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.ARRIVED_AT_PICKUP,
        EmergencyStatus.CANCELLED,
        Role.DISPATCHER,
      ),
    ).not.toThrow();

    expect(() =>
      EmergencyStateMachine.assertTransition(
        EmergencyStatus.ARRIVED_AT_PICKUP,
        EmergencyStatus.CANCELLED,
        Role.PATIENT,
      ),
    ).toThrow(InvalidStateTransitionError);
  });
});

