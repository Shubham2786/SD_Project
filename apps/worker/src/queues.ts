export const QUEUE_NAMES = {
  DISPATCH_CRITICAL: 'dispatch-critical',
  HOSPITAL_DEADLINES: 'hospital-deadlines',
  NOTIFICATIONS: 'notifications',
  MAINTENANCE: 'maintenance',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

