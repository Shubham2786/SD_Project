import { EmergencyCategory, EmergencyPriority } from '@smart-ambulance/types';

const CATEGORY_PRIORITY_MAP: Record<EmergencyCategory, EmergencyPriority> = {
  [EmergencyCategory.CARDIAC]: EmergencyPriority.CRITICAL,
  [EmergencyCategory.STROKE]: EmergencyPriority.CRITICAL,
  [EmergencyCategory.RESPIRATORY]: EmergencyPriority.HIGH,
  [EmergencyCategory.TRAUMA]: EmergencyPriority.HIGH,
  [EmergencyCategory.OBSTETRIC]: EmergencyPriority.HIGH,
  [EmergencyCategory.ACCIDENT]: EmergencyPriority.MEDIUM,
  [EmergencyCategory.GENERAL_MEDICAL]: EmergencyPriority.MEDIUM,
};

/**
 * Maps an explicitly declared emergency category to its initial base priority.
 * Never infers clinical diagnoses from free-text symptoms.
 */
export function getBasePriorityForCategory(category: EmergencyCategory): EmergencyPriority {
  return CATEGORY_PRIORITY_MAP[category] ?? EmergencyPriority.MEDIUM;
}

/**
 * Computes deterministic aged priority for queue ordering to prevent starvation
 * of lower-priority emergencies waiting in QUEUED state.
 */
export function calculateEffectivePriority(
  basePriority: number,
  createdAt: Date,
  now: Date,
  agingPointsPerMinute = 2,
  maxAgingBonus = 100,
): number {
  const waitMs = Math.max(0, now.getTime() - createdAt.getTime());
  const waitMinutes = Math.floor(waitMs / 60000);
  const bonus = Math.min(maxAgingBonus, waitMinutes * agingPointsPerMinute);
  return basePriority + bonus;
}

