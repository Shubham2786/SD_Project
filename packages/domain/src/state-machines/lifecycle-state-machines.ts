import {
  AssignmentStatus,
  HospitalReservationStatus,
  NotificationStatus,
  Role,
} from '@smart-ambulance/types';
import { InvalidStateTransitionError, TransitionActor, TransitionRule } from './errors';

export const ASSIGNMENT_TRANSITIONS: TransitionRule<AssignmentStatus>[] = [
  {
    from: [AssignmentStatus.RESERVED],
    to: AssignmentStatus.ACCEPTED,
    allowedActors: [Role.CREW, Role.DISPATCHER],
    description: 'Accept ambulance offer',
  },
  {
    from: [AssignmentStatus.RESERVED],
    to: AssignmentStatus.REJECTED,
    allowedActors: [Role.CREW],
    description: 'Crew rejects offer',
  },
  {
    from: [AssignmentStatus.RESERVED],
    to: AssignmentStatus.EXPIRED,
    allowedActors: ['SYSTEM'],
    description: 'Acceptance window expired',
  },
  {
    from: [AssignmentStatus.RESERVED, AssignmentStatus.ACCEPTED, AssignmentStatus.ACTIVE],
    to: AssignmentStatus.CANCELLED,
    allowedActors: [Role.PATIENT, Role.DISPATCHER, 'SYSTEM'],
    description: 'Assignment cancelled via authorized policy',
  },
  {
    from: [AssignmentStatus.RESERVED, AssignmentStatus.ACCEPTED, AssignmentStatus.ACTIVE],
    to: AssignmentStatus.OVERRIDDEN,
    allowedActors: [Role.DISPATCHER],
    description: 'Dispatcher override reassignment',
  },
  {
    from: [AssignmentStatus.ACCEPTED],
    to: AssignmentStatus.ACTIVE,
    allowedActors: [Role.CREW, 'SYSTEM'],
    description: 'Assignment becomes active trip execution',
  },
  {
    from: [AssignmentStatus.ACCEPTED, AssignmentStatus.ACTIVE],
    to: AssignmentStatus.COMPLETED,
    allowedActors: [Role.CREW, Role.DISPATCHER, 'SYSTEM'],
    description: 'Trip completed',
  },
  {
    from: [AssignmentStatus.RESERVED, AssignmentStatus.ACCEPTED, AssignmentStatus.ACTIVE],
    to: AssignmentStatus.ABORTED_BREAKDOWN,
    allowedActors: [Role.CREW, Role.DISPATCHER],
    description: 'Vehicle breakdown reported',
  },
];

export const HOSPITAL_RESERVATION_TRANSITIONS: TransitionRule<HospitalReservationStatus>[] = [
  {
    from: [HospitalReservationStatus.PENDING_ACKNOWLEDGMENT],
    to: HospitalReservationStatus.CONFIRMED,
    allowedActors: [Role.HOSPITAL_STAFF, Role.DISPATCHER],
    description: 'Hospital confirms bed reservation',
  },
  {
    from: [HospitalReservationStatus.PENDING_ACKNOWLEDGMENT],
    to: HospitalReservationStatus.REJECTED,
    allowedActors: [Role.HOSPITAL_STAFF],
    description: 'Hospital rejects reservation',
  },
  {
    from: [HospitalReservationStatus.PENDING_ACKNOWLEDGMENT],
    to: HospitalReservationStatus.EXPIRED,
    allowedActors: ['SYSTEM'],
    description: 'Hospital acknowledgment deadline expired',
  },
  {
    from: [HospitalReservationStatus.PENDING_ACKNOWLEDGMENT, HospitalReservationStatus.CONFIRMED],
    to: HospitalReservationStatus.RELEASED,
    allowedActors: [Role.DISPATCHER, Role.CREW, 'SYSTEM'],
    description: 'Released during rerouting or cancellation',
  },
  {
    from: [HospitalReservationStatus.CONFIRMED],
    to: HospitalReservationStatus.CONSUMED,
    allowedActors: [Role.CREW, Role.HOSPITAL_STAFF, Role.DISPATCHER, 'SYSTEM'],
    description: 'Converted to occupied bed on handover',
  },
];

export const NOTIFICATION_TRANSITIONS: TransitionRule<NotificationStatus>[] = [
  {
    from: [NotificationStatus.PENDING, NotificationStatus.FAILED],
    to: NotificationStatus.PROCESSING,
    allowedActors: ['SYSTEM'],
    description: 'Worker claims notification for delivery',
  },
  {
    from: [NotificationStatus.PROCESSING],
    to: NotificationStatus.SENT,
    allowedActors: ['SYSTEM'],
    description: 'Provider accepted notification',
  },
  {
    from: [NotificationStatus.SENT],
    to: NotificationStatus.DELIVERED,
    allowedActors: ['SYSTEM'],
    description: 'Confirmed delivery receipt',
  },
  {
    from: [NotificationStatus.PROCESSING, NotificationStatus.SENT],
    to: NotificationStatus.FAILED,
    allowedActors: ['SYSTEM'],
    description: 'Transient delivery failure',
  },
  {
    from: [NotificationStatus.PROCESSING],
    to: NotificationStatus.UNKNOWN,
    allowedActors: ['SYSTEM'],
    description: 'Provider timeout after ambiguous submit',
  },
  {
    from: [NotificationStatus.PENDING, NotificationStatus.FAILED, NotificationStatus.UNKNOWN],
    to: NotificationStatus.PERMANENTLY_FAILED,
    allowedActors: ['SYSTEM'],
    description: 'Retry budget exhausted or invalid target',
  },
  {
    from: [NotificationStatus.PENDING, NotificationStatus.FAILED],
    to: NotificationStatus.EXPIRED,
    allowedActors: ['SYSTEM'],
    description: 'Notification TTL expired before delivery',
  },
];

export function assertTransition<TState extends string>(
  entity: string,
  rules: TransitionRule<TState>[],
  from: TState,
  to: TState,
  actor: TransitionActor,
): TransitionRule<TState> {
  const rule = rules.find((candidate) => candidate.from.includes(from) && candidate.to === to);
  if (!rule || !rule.allowedActors.includes(actor)) {
    throw new InvalidStateTransitionError(entity, from, to, actor);
  }
  return rule;
}

