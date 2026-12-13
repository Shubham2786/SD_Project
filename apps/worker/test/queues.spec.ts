import { QUEUE_NAMES } from '../src/queues';

describe('Worker queues configuration', () => {
  it('separates critical dispatch from notifications and maintenance', () => {
    expect(QUEUE_NAMES.DISPATCH_CRITICAL).not.toBe(QUEUE_NAMES.NOTIFICATIONS);
    expect(QUEUE_NAMES.HOSPITAL_DEADLINES).toBe('hospital-deadlines');
  });
});

