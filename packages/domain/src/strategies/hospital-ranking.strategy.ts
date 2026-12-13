export interface RankableHospitalCandidate {
  hospitalId: string;
  hospitalName: string;
  distanceKm: number;
  etaSeconds: number;
  etaApproximate: boolean;
  availableCapacity: number;
  matchedFacilities: string[];
  dataAgeSeconds: number;
}

export interface RankedHospitalCandidate extends RankableHospitalCandidate {
  score: number;
  explanation: string;
}

/**
 * Strategy Pattern interface for ranking eligible destination hospitals.
 * Lower score is better.
 */
export interface HospitalRankingStrategy {
  readonly name: string;
  rank(candidates: RankableHospitalCandidate[]): RankedHospitalCandidate[];
}

/**
 * Ranks hospitals primarily by lowest estimated travel time.
 */
export class LowestEtaHospitalStrategy implements HospitalRankingStrategy {
  public readonly name = 'LOWEST_ETA_HOSPITAL';

  public rank(candidates: RankableHospitalCandidate[]): RankedHospitalCandidate[] {
    return candidates
      .map((c) => ({
        ...c,
        score: c.etaSeconds,
        explanation: `Fastest ETA ${Math.round(c.etaSeconds / 60)} min (${c.availableCapacity} available beds)`,
      }))
      .sort((a, b) => {
        if (a.score !== b.score) return a.score - b.score;
        if (b.availableCapacity !== a.availableCapacity) {
          return b.availableCapacity - a.availableCapacity;
        }
        return a.hospitalId.localeCompare(b.hospitalId);
      });
  }
}

/**
 * Balances travel time against available bed headroom and data freshness
 * to avoid directing multiple ambulances to a single near-full hospital.
 */
export class CapacityAwareHospitalStrategy implements HospitalRankingStrategy {
  public readonly name = 'CAPACITY_AWARE_HOSPITAL';

  public rank(candidates: RankableHospitalCandidate[]): RankedHospitalCandidate[] {
    return candidates
      .map((c) => {
        const capacityBonus = Math.min(c.availableCapacity, 10) * 30;
        const stalenessPenalty = Math.floor(c.dataAgeSeconds / 60) * 10;
        const score = Math.max(0, c.etaSeconds - capacityBonus + stalenessPenalty);
        return {
          ...c,
          score,
          explanation: `ETA ${Math.round(c.etaSeconds / 60)} min, ${c.availableCapacity} beds available, data age ${Math.round(c.dataAgeSeconds)}s`,
        };
      })
      .sort((a, b) => {
        if (a.score !== b.score) return a.score - b.score;
        return a.hospitalId.localeCompare(b.hospitalId);
      });
  }
}

