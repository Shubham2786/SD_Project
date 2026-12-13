import { Role } from '@smart-ambulance/types';

export class InvalidStateTransitionError extends Error {
  public readonly entity: string;
  public readonly fromState: string;
  public readonly toState: string;
  public readonly actorRole: string;

  constructor(entity: string, fromState: string, toState: string, actorRole: string, reason?: string) {
    super(
      reason ??
        `Invalid ${entity} transition from ${fromState} to ${toState} by actor ${actorRole}`,
    );
    this.name = 'InvalidStateTransitionError';
    this.entity = entity;
    this.fromState = fromState;
    this.toState = toState;
    this.actorRole = actorRole;
  }
}

export type TransitionActor = Role | 'SYSTEM';

export interface TransitionRule<TState extends string> {
  from: TState[];
  to: TState;
  allowedActors: TransitionActor[];
  description: string;
}

