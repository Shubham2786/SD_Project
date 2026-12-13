export interface RankableAmbulanceCandidate {
  id: string;
  callSign: string;
  distanceKm: number;
  etaSeconds: number;
  etaApproximate: boolean;
  capabilities: string[];
}

export interface RankedAmbulanceCandidate extends RankableAmbulanceCandidate {
  score: number;
  reason: string;
}

/**
 * Strategy Pattern interface for ranking eligible ambulance candidates.
 * Implementations must produce deterministic orderings using `id` as the final tie-breaker.
 */
export interface AmbulanceRankingStrategy {
  readonly name: string;
  rank(
    candidates: RankableAmbulanceCandidate[],
    requiredCapabilities?: string[],
  ): RankedAmbulanceCandidate[];
}

function deterministicSort(a: RankedAmbulanceCandidate, b: RankedAmbulanceCandidate): number {
  if (a.score !== b.score) return a.score - b.score;
  return a.id.localeCompare(b.id);
}

/**
 * Ranks ambulances purely by lowest estimated travel time (ETA), using distance and ID as tie-breakers.
 */
export class LowestEtaAmbulanceStrategy implements AmbulanceRankingStrategy {
  public readonly name = 'LOWEST_ETA';

  public rank(candidates: RankableAmbulanceCandidate[]): RankedAmbulanceCandidate[] {
    return candidates
      .map((c) => ({
        ...c,
        score: c.etaSeconds,
        reason: `ETA ${c.etaSeconds}s (${c.etaApproximate ? 'approx' : 'routed'}, ${c.distanceKm.toFixed(2)} km)`,
      }))
      .sort((a, b) => {
        if (a.score !== b.score) return a.score - b.score;
        if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
        return a.id.localeCompare(b.id);
      });
  }
}

/**
 * Ranks ambulances by shortest straight-line Haversine distance.
 */
export class NearestEligibleAmbulanceStrategy implements AmbulanceRankingStrategy {
  public readonly name = 'NEAREST_DISTANCE';

  public rank(candidates: RankableAmbulanceCandidate[]): RankedAmbulanceCandidate[] {
    return candidates
      .map((c) => ({
        ...c,
        score: Math.round(c.distanceKm * 1000),
        reason: `Distance ${c.distanceKm.toFixed(2)} km`,
      }))
      .sort(deterministicSort);
  }
}

/**
 * Prefers lowest ETA while slightly penalizing excess capability over-allocation
 * so specialized ALS/ICU units remain available when BLS satisfies the request.
 */
export class CapabilityAwareAllocationStrategy implements AmbulanceRankingStrategy {
  public readonly name = 'CAPABILITY_AWARE';

  public rank(
    candidates: RankableAmbulanceCandidate[],
    requiredCapabilities: string[] = [],
  ): RankedAmbulanceCandidate[] {
    const reqSet = new Set(requiredCapabilities);
    return candidates
      .map((c) => {
        const extraCapabilities = c.capabilities.filter((cap) => !reqSet.has(cap)).length;
        const score = c.etaSeconds + extraCapabilities * 45;
        return {
          ...c,
          score,
          reason: `ETA ${c.etaSeconds}s + ${extraCapabilities} extra capability penalty`,
        };
      })
      .sort(deterministicSort);
  }
}

