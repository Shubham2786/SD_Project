import { EmergencyStatus, Role } from '@smart-ambulance/types';
import { InvalidStateTransitionError, TransitionActor, TransitionRule } from './errors';

/**
 * Authoritative Emergency state machine transition table.
 * Enforces legal workflow edges and authorized actor roles.
 */
export const EMERGENCY_TRANSITIONS: TransitionRule<EmergencyStatus>[] = [
  {
    from: [EmergencyStatus.RECEIVED],
    to: EmergencyStatus.QUEUED,
    allowedActors: ['SYSTEM', Role.DISPATCHER],
    description: 'Validate and enqueue newly registered SOS emergency',
  },
  {
    from: [EmergencyStatus.QUEUED],
    to: EmergencyStatus.AMBULANCE_RESERVED,
    allowedActors: ['SYSTEM', Role.DISPATCHER],
    description: 'Atomically reserve an eligible ambulance',
  },
  {
    from: [EmergencyStatus.AMBULANCE_RESERVED],
    to: EmergencyStatus.DRIVER_ACCEPTED,
    allowedActors: [Role.CREW, Role.DISPATCHER],
    description: 'Crew accepts reservation within acceptance window',
  },
  {
    from: [EmergencyStatus.AMBULANCE_RESERVED],
    to: EmergencyStatus.QUEUED,
    allowedActors: ['SYSTEM', Role.CREW, Role.DISPATCHER],
    description: 'Return emergency to queue after rejection, expiry, or override release',
  },
  {
    from: [EmergencyStatus.DRIVER_ACCEPTED],
    to: EmergencyStatus.EN_ROUTE_TO_PATIENT,
    allowedActors: [Role.CREW, 'SYSTEM'],
    description: 'Ambulance departs toward patient pickup location',
  },
  {
    from: [EmergencyStatus.DRIVER_ACCEPTED, EmergencyStatus.EN_ROUTE_TO_PATIENT],
    to: EmergencyStatus.ARRIVED_AT_PICKUP,
    allowedActors: [Role.CREW],
    description: 'Crew explicitly marks arrival at pickup site',
  },
  {
    from: [EmergencyStatus.DRIVER_ACCEPTED, EmergencyStatus.EN_ROUTE_TO_PATIENT, EmergencyStatus.ARRIVED_AT_PICKUP],
    to: EmergencyStatus.QUEUED,
    allowedActors: [Role.DISPATCHER, 'SYSTEM'],
    description: 'Dispatcher or breakdown recovery releases assignment prior to patient pickup',
  },
  {
    from: [EmergencyStatus.ARRIVED_AT_PICKUP],
    to: EmergencyStatus.PATIENT_PICKED_UP,
    allowedActors: [Role.CREW],
    description: 'Crew confirms patient pickup',
  },
  {
    from: [EmergencyStatus.PATIENT_PICKED_UP],
    to: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
    allowedActors: [Role.CREW, 'SYSTEM'],
    description: 'Observations recorded and hospital matching initiated',
  },
  {
    from: [EmergencyStatus.HOSPITAL_SELECTION_PENDING],
    to: EmergencyStatus.HOSPITAL_RESERVED,
    allowedActors: [Role.CREW, Role.DISPATCHER],
    description: 'Crew or dispatcher reserves capacity at chosen hospital',
  },
  {
    from: [EmergencyStatus.HOSPITAL_RESERVED],
    to: EmergencyStatus.HOSPITAL_CONFIRMED,
    allowedActors: [Role.HOSPITAL_STAFF, Role.DISPATCHER],
    description: 'Hospital staff confirms incoming reservation',
  },
  {
    from: [EmergencyStatus.HOSPITAL_RESERVED],
    to: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
    allowedActors: ['SYSTEM', Role.HOSPITAL_STAFF, Role.DISPATCHER, Role.CREW],
    description: 'Hospital rejected, expired, or reroute initiated',
  },
  {
    from: [EmergencyStatus.HOSPITAL_CONFIRMED],
    to: EmergencyStatus.HOSPITAL_SELECTION_PENDING,
    allowedActors: [Role.DISPATCHER, Role.CREW],
    description: 'Authorized rerouting from confirmed hospital back to selection',
  },
  {
    from: [EmergencyStatus.HOSPITAL_CONFIRMED],
    to: EmergencyStatus.EN_ROUTE_TO_HOSPITAL,
    allowedActors: [Role.CREW, 'SYSTEM'],
    description: 'Ambulance departs pickup toward confirmed hospital',
  },
  {
    from: [EmergencyStatus.HOSPITAL_CONFIRMED, EmergencyStatus.EN_ROUTE_TO_HOSPITAL],
    to: EmergencyStatus.ARRIVED_AT_HOSPITAL,
    allowedActors: [Role.CREW],
    description: 'Crew marks arrival at destination hospital',
  },
  {
    from: [EmergencyStatus.ARRIVED_AT_HOSPITAL],
    to: EmergencyStatus.HANDOVER_PENDING,
    allowedActors: [Role.CREW, Role.HOSPITAL_STAFF, 'SYSTEM'],
    description: 'Handover workflow initiated at hospital',
  },
  {
    from: [EmergencyStatus.ARRIVED_AT_HOSPITAL, EmergencyStatus.HANDOVER_PENDING],
    to: EmergencyStatus.COMPLETED,
    allowedActors: [Role.CREW, Role.DISPATCHER],
    description: 'Atomic handover and trip closure',
  },
  {
    from: [EmergencyStatus.RECEIVED, EmergencyStatus.QUEUED, EmergencyStatus.AMBULANCE_RESERVED],
    to: EmergencyStatus.CANCELLED,
    allowedActors: [Role.PATIENT, Role.DISPATCHER, 'SYSTEM'],
    description: 'Authorized cancellation prior to driver acceptance',
  },
  {
    from: [
      EmergencyStatus.DRIVER_ACCEPTED,
      EmergencyStatus.EN_ROUTE_TO_PATIENT,
      EmergencyStatus.ARRIVED_AT_PICKUP,
    ],
    to: EmergencyStatus.CANCELLED,
    allowedActors: [Role.DISPATCHER],
    description: 'Dispatcher-resolved cancellation or patient-not-found closure prior to pickup',
  },
];

export class EmergencyStateMachine {
  /**
   * Validates whether an emergency can transition from `from` to `to` for `actor`.
   * Throws `InvalidStateTransitionError` if forbidden.
   */
  public static assertTransition(
    from: EmergencyStatus,
    to: EmergencyStatus,
    actor: TransitionActor,
  ): TransitionRule<EmergencyStatus> {
    const rule = EMERGENCY_TRANSITIONS.find(
      (candidate) => candidate.from.includes(from) && candidate.to === to,
    );
    if (!rule) {
      throw new InvalidStateTransitionError('Emergency', from, to, actor);
    }
    if (!rule.allowedActors.includes(actor)) {
      throw new InvalidStateTransitionError(
        'Emergency',
        from,
        to,
        actor,
        `Actor ${actor} is not authorized to transition Emergency from ${from} to ${to}`,
      );
    }
    return rule;
  }

  public static isTerminal(status: EmergencyStatus): boolean {
    return status === EmergencyStatus.COMPLETED || status === EmergencyStatus.CANCELLED;
  }

  public static isBeforeAcceptance(status: EmergencyStatus): boolean {
    return (
      status === EmergencyStatus.RECEIVED ||
      status === EmergencyStatus.QUEUED ||
      status === EmergencyStatus.AMBULANCE_RESERVED
    );
  }

  public static isAfterPickup(status: EmergencyStatus): boolean {
    return [
      EmergencyStatus.PATIENT_PICKED_UP,
      EmergencyStatus.HOSPITAL_SELECTION_PENDING,
      EmergencyStatus.HOSPITAL_RESERVED,
      EmergencyStatus.HOSPITAL_CONFIRMED,
      EmergencyStatus.EN_ROUTE_TO_HOSPITAL,
      EmergencyStatus.ARRIVED_AT_HOSPITAL,
      EmergencyStatus.HANDOVER_PENDING,
      EmergencyStatus.COMPLETED,
    ].includes(status);
  }
}

