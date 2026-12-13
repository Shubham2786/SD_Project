import { AmbulanceStatus } from '@smart-ambulance/types';
import { haversineDistanceKm } from '../geo';
import { EligibilityChain, EligibilityResult, Specification, SpecificationCheck } from './specification';

export interface AmbulanceCandidateContext {
  id: string;
  status: AmbulanceStatus;
  hasActiveAssignment: boolean;
  hasReadyCrew: boolean;
  capabilities: string[];
  latitude: number | null;
  longitude: number | null;
  lastLocationAt: Date | null;
  serviceRadiusKm: number;
  baseLatitude: number;
  baseLongitude: number;
}

export interface AmbulanceEligibilityCriteria {
  now: Date;
  staleThresholdSeconds: number;
  requiredCapabilities: string[];
  emergencyLatitude: number;
  emergencyLongitude: number;
}

export interface AmbulanceEligibilityInput {
  candidate: AmbulanceCandidateContext;
  criteria: AmbulanceEligibilityCriteria;
}

export class IsAmbulanceAvailableSpec implements Specification<AmbulanceEligibilityInput> {
  public readonly code = 'AMBULANCE_AVAILABLE';
  public isSatisfiedBy({ candidate }: AmbulanceEligibilityInput): boolean {
    return candidate.status === AmbulanceStatus.AVAILABLE;
  }
  public failureReason({ candidate }: AmbulanceEligibilityInput): string {
    return `Ambulance status is ${candidate.status}, expected AVAILABLE`;
  }
}

export class HasNoActiveAssignmentSpec implements Specification<AmbulanceEligibilityInput> {
  public readonly code = 'NO_ACTIVE_ASSIGNMENT';
  public isSatisfiedBy({ candidate }: AmbulanceEligibilityInput): boolean {
    return !candidate.hasActiveAssignment;
  }
  public failureReason(): string {
    return 'Ambulance already has an active assignment';
  }
}

export class HasReadyCrewSpec implements Specification<AmbulanceEligibilityInput> {
  public readonly code = 'READY_CREW';
  public isSatisfiedBy({ candidate }: AmbulanceEligibilityInput): boolean {
    return candidate.hasReadyCrew;
  }
  public failureReason(): string {
    return 'Ambulance does not have an active ready crew assigned';
  }
}

export class HasFreshLocationSpec implements Specification<AmbulanceEligibilityInput> {
  public readonly code = 'FRESH_LOCATION';
  public isSatisfiedBy({ candidate, criteria }: AmbulanceEligibilityInput): boolean {
    if (candidate.latitude === null || candidate.longitude === null || !candidate.lastLocationAt) {
      return false;
    }
    const ageMs = criteria.now.getTime() - candidate.lastLocationAt.getTime();
    return ageMs <= criteria.staleThresholdSeconds * 1000;
  }
  public failureReason({ candidate, criteria }: AmbulanceEligibilityInput): string {
    if (!candidate.lastLocationAt || candidate.latitude === null || candidate.longitude === null) {
      return 'Ambulance has no reported GPS coordinates';
    }
    const ageSec = Math.round((criteria.now.getTime() - candidate.lastLocationAt.getTime()) / 1000);
    return `Ambulance GPS is stale (${ageSec}s > ${criteria.staleThresholdSeconds}s)`;
  }
}

export class HasRequiredCapabilitiesSpec implements Specification<AmbulanceEligibilityInput> {
  public readonly code = 'REQUIRED_CAPABILITIES';
  public isSatisfiedBy({ candidate, criteria }: AmbulanceEligibilityInput): boolean {
    if (criteria.requiredCapabilities.length === 0) return true;
    const capSet = new Set(candidate.capabilities);
    return criteria.requiredCapabilities.every((req) => capSet.has(req));
  }
  public failureReason({ candidate, criteria }: AmbulanceEligibilityInput): string {
    const capSet = new Set(candidate.capabilities);
    const missing = criteria.requiredCapabilities.filter((req) => !capSet.has(req));
    return `Missing required capabilities: ${missing.join(', ')}`;
  }
}

export class IsWithinServiceAreaSpec implements Specification<AmbulanceEligibilityInput> {
  public readonly code = 'WITHIN_SERVICE_AREA';
  public isSatisfiedBy({ candidate, criteria }: AmbulanceEligibilityInput): boolean {
    const distKm = haversineDistanceKm(
      { latitude: candidate.baseLatitude, longitude: candidate.baseLongitude },
      { latitude: criteria.emergencyLatitude, longitude: criteria.emergencyLongitude },
    );
    return distKm <= candidate.serviceRadiusKm;
  }
  public failureReason({ candidate }: AmbulanceEligibilityInput): string {
    return `Emergency lies outside ambulance service radius (${candidate.serviceRadiusKm} km)`;
  }
}

const DEFAULT_AMBULANCE_ELIGIBILITY_CHAIN = new EligibilityChain<AmbulanceEligibilityInput>([
  new SpecificationCheck(new IsAmbulanceAvailableSpec()),
  new SpecificationCheck(new HasNoActiveAssignmentSpec()),
  new SpecificationCheck(new HasReadyCrewSpec()),
  new SpecificationCheck(new HasFreshLocationSpec()),
  new SpecificationCheck(new HasRequiredCapabilitiesSpec()),
  new SpecificationCheck(new IsWithinServiceAreaSpec()),
]);

export function evaluateAmbulanceEligibility(
  candidate: AmbulanceCandidateContext,
  criteria: AmbulanceEligibilityCriteria,
): EligibilityResult {
  return DEFAULT_AMBULANCE_ELIGIBILITY_CHAIN.evaluate({ candidate, criteria });
}

