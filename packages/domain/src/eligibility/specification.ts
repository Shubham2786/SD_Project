export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

/**
 * Specification Pattern interface for composable boolean business rules.
 */
export interface Specification<T> {
  readonly code: string;
  isSatisfiedBy(candidate: T): boolean;
  failureReason(candidate: T): string;
}

/**
 * Chain of Responsibility step returning structured rejection reasons.
 */
export interface EligibilityCheck<T> {
  readonly name: string;
  check(candidate: T): string | null;
}

export class SpecificationCheck<T> implements EligibilityCheck<T> {
  public readonly name: string;

  constructor(private readonly spec: Specification<T>) {
    this.name = spec.code;
  }

  public check(candidate: T): string | null {
    return this.spec.isSatisfiedBy(candidate) ? null : this.spec.failureReason(candidate);
  }
}

/**
 * Executes an ordered Chain of Responsibility of eligibility checks and collects
 * structured rejection reasons without throwing exceptions for expected disqualifications.
 */
export class EligibilityChain<T> {
  constructor(private readonly checks: EligibilityCheck<T>[]) {}

  public evaluate(candidate: T): EligibilityResult {
    const reasons: string[] = [];
    for (const check of this.checks) {
      const failure = check.check(candidate);
      if (failure !== null) {
        reasons.push(failure);
      }
    }
    return {
      eligible: reasons.length === 0,
      reasons,
    };
  }
}

