import { AmbulanceStatus, Role } from '@smart-ambulance/types';
import { InvalidStateTransitionError, TransitionActor, TransitionRule } from './errors';

export const AMBULANCE_TRANSITIONS: TransitionRule<AmbulanceStatus>[] = [
  {
    from: [AmbulanceStatus.OFFLINE],
    to: AmbulanceStatus.AVAILABLE,
    allowedActors: [Role.CREW, Role.DISPATCHER, Role.ADMIN],
    description: 'Mark ready ambulance available for dispatch',
  },
  {
    from: [AmbulanceStatus.AVAILABLE],
    to: AmbulanceStatus.OFFLINE,
    allowedActors: [Role.CREW, Role.DISPATCHER, Role.ADMIN, 'SYSTEM'],
    description: 'Take unallocated ambulance offline',
  },
  {
    from: [AmbulanceStatus.AVAILABLE],
    to: AmbulanceStatus.RESERVED,
    allowedActors: ['SYSTEM', Role.DISPATCHER],
    description: 'Reserve ambulance for an emergency offer',
  },
  {
    from: [AmbulanceStatus.RESERVED],
    to: AmbulanceStatus.ASSIGNED,
    allowedActors: [Role.CREW, Role.DISPATCHER],
    description: 'Crew accepts offer',
  },
  {
    from: [AmbulanceStatus.RESERVED],
    to: AmbulanceStatus.AVAILABLE,
    allowedActors: ['SYSTEM', Role.CREW, Role.DISPATCHER],
    description: 'Release reservation after expiry, rejection, or cancellation',
  },
  {
    from: [AmbulanceStatus.RESERVED],
    to: AmbulanceStatus.OFFLINE,
    allowedActors: ['SYSTEM', Role.CREW, Role.DISPATCHER],
    description: 'Release reservation to offline when crew/GPS not ready',
  },
  {
    from: [AmbulanceStatus.ASSIGNED],
    to: AmbulanceStatus.EN_ROUTE_TO_PATIENT,
    allowedActors: [Role.CREW, 'SYSTEM'],
    description: 'Depart to pickup',
  },
  {
    from: [AmbulanceStatus.ASSIGNED, AmbulanceStatus.EN_ROUTE_TO_PATIENT],
    to: AmbulanceStatus.AT_PICKUP,
    allowedActors: [Role.CREW],
    description: 'Arrived at pickup',
  },
  {
    from: [AmbulanceStatus.ASSIGNED, AmbulanceStatus.EN_ROUTE_TO_PATIENT],
    to: AmbulanceStatus.AVAILABLE,
    allowedActors: [Role.DISPATCHER],
    description: 'Dispatcher releases assignment before pickup',
  },
  {
    from: [AmbulanceStatus.AT_PICKUP],
    to: AmbulanceStatus.TRANSPORTING,
    allowedActors: [Role.CREW],
    description: 'Patient picked up; transporting',
  },
  {
    from: [AmbulanceStatus.TRANSPORTING],
    to: AmbulanceStatus.AT_HOSPITAL,
    allowedActors: [Role.CREW],
    description: 'Arrived at hospital',
  },
  {
    from: [AmbulanceStatus.AT_HOSPITAL],
    to: AmbulanceStatus.HANDOVER_PENDING,
    allowedActors: [Role.CREW, Role.HOSPITAL_STAFF, 'SYSTEM'],
    description: 'Handover in progress',
  },
  {
    from: [AmbulanceStatus.AT_HOSPITAL, AmbulanceStatus.HANDOVER_PENDING],
    to: AmbulanceStatus.AVAILABLE,
    allowedActors: [Role.CREW, Role.DISPATCHER, 'SYSTEM'],
    description: 'Release ambulance to AVAILABLE after completed handover if ready',
  },
  {
    from: [AmbulanceStatus.AT_HOSPITAL, AmbulanceStatus.HANDOVER_PENDING],
    to: AmbulanceStatus.OFFLINE,
    allowedActors: [Role.CREW, Role.DISPATCHER, 'SYSTEM'],
    description: 'Release ambulance to OFFLINE after completed handover if crew/GPS not ready',
  },
  {
    from: [
      AmbulanceStatus.OFFLINE,
      AmbulanceStatus.AVAILABLE,
      AmbulanceStatus.RESERVED,
      AmbulanceStatus.ASSIGNED,
      AmbulanceStatus.EN_ROUTE_TO_PATIENT,
      AmbulanceStatus.AT_PICKUP,
      AmbulanceStatus.TRANSPORTING,
      AmbulanceStatus.AT_HOSPITAL,
      AmbulanceStatus.HANDOVER_PENDING,
    ],
    to: AmbulanceStatus.OUT_OF_SERVICE,
    allowedActors: [Role.CREW, Role.DISPATCHER, Role.ADMIN],
    description: 'Report vehicle breakdown or maintenance',
  },
  {
    from: [AmbulanceStatus.OUT_OF_SERVICE],
    to: AmbulanceStatus.OFFLINE,
    allowedActors: [Role.DISPATCHER, Role.ADMIN],
    description: 'Return repaired vehicle to OFFLINE before readiness check',
  },
];

export class AmbulanceStateMachine {
  public static assertTransition(
    from: AmbulanceStatus,
    to: AmbulanceStatus,
    actor: TransitionActor,
  ): TransitionRule<AmbulanceStatus> {
    const rule = AMBULANCE_TRANSITIONS.find(
      (candidate) => candidate.from.includes(from) && candidate.to === to,
    );
    if (!rule) {
      throw new InvalidStateTransitionError('Ambulance', from, to, actor);
    }
    if (!rule.allowedActors.includes(actor)) {
      throw new InvalidStateTransitionError('Ambulance', from, to, actor);
    }
    return rule;
  }
}

