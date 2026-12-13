import { HospitalResourceType } from '@smart-ambulance/types';
import { EligibilityChain, EligibilityResult, Specification, SpecificationCheck } from './specification';

export interface HospitalCandidateContext {
  id: string;
  name: string;
  isActive: boolean;
  facilities: string[];
  resourceType: HospitalResourceType;
  totalCapacity: number;
  occupiedCapacity: number;
  reservedCapacity: number;
  unavailableCapacity: number;
  capacityUpdatedAt: Date | null;
}

export interface HospitalEligibilityCriteria {
  now: Date;
  maxCapacityAgeSeconds: number;
  requiredFacilities: string[];
  requiredResourceType: HospitalResourceType;
}

export interface HospitalEligibilityInput {
  candidate: HospitalCandidateContext;
  criteria: HospitalEligibilityCriteria;
}

export function computeAvailableCapacity(candidate: {
  totalCapacity: number;
  occupiedCapacity: number;
  reservedCapacity: number;
  unavailableCapacity: number;
}): number {
  return (
    candidate.totalCapacity -
    candidate.occupiedCapacity -
    candidate.reservedCapacity -
    candidate.unavailableCapacity
  );
}

export class IsHospitalActiveSpec implements Specification<HospitalEligibilityInput> {
  public readonly code = 'HOSPITAL_ACTIVE';
  public isSatisfiedBy({ candidate }: HospitalEligibilityInput): boolean {
    return candidate.isActive;
  }
  public failureReason(): string {
    return 'Hospital is marked inactive';
  }
}

export class HasFreshHospitalDataSpec implements Specification<HospitalEligibilityInput> {
  public readonly code = 'FRESH_HOSPITAL_DATA';
  public isSatisfiedBy({ candidate, criteria }: HospitalEligibilityInput): boolean {
    if (!candidate.capacityUpdatedAt) return false;
    const ageMs = criteria.now.getTime() - candidate.capacityUpdatedAt.getTime();
    return ageMs <= criteria.maxCapacityAgeSeconds * 1000;
  }
  public failureReason(): string {
    return 'Hospital capacity data is missing or stale';
  }
}

export class HasRequiredFacilitiesSpec implements Specification<HospitalEligibilityInput> {
  public readonly code = 'REQUIRED_FACILITIES';
  public isSatisfiedBy({ candidate, criteria }: HospitalEligibilityInput): boolean {
    if (criteria.requiredFacilities.length === 0) return true;
    const facSet = new Set(candidate.facilities);
    return criteria.requiredFacilities.every((f) => facSet.has(f));
  }
  public failureReason({ candidate, criteria }: HospitalEligibilityInput): string {
    const facSet = new Set(candidate.facilities);
    const missing = criteria.requiredFacilities.filter((f) => !facSet.has(f));
    return `Missing required hospital facilities: ${missing.join(', ')}`;
  }
}

export class HasAvailableCapacitySpec implements Specification<HospitalEligibilityInput> {
  public readonly code = 'AVAILABLE_CAPACITY';
  public isSatisfiedBy({ candidate, criteria }: HospitalEligibilityInput): boolean {
    if (candidate.resourceType !== criteria.requiredResourceType) return false;
    return computeAvailableCapacity(candidate) >= 1;
  }
  public failureReason({ candidate }: HospitalEligibilityInput): string {
    return `No available capacity for ${candidate.resourceType}`;
  }
}

const DEFAULT_HOSPITAL_ELIGIBILITY_CHAIN = new EligibilityChain<HospitalEligibilityInput>([
  new SpecificationCheck(new IsHospitalActiveSpec()),
  new SpecificationCheck(new HasFreshHospitalDataSpec()),
  new SpecificationCheck(new HasRequiredFacilitiesSpec()),
  new SpecificationCheck(new HasAvailableCapacitySpec()),
]);

export function evaluateHospitalEligibility(
  candidate: HospitalCandidateContext,
  criteria: HospitalEligibilityCriteria,
): EligibilityResult {
  return DEFAULT_HOSPITAL_ELIGIBILITY_CHAIN.evaluate({ candidate, criteria });
}

