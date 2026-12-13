import { Prisma, PrismaClient } from '@prisma/client';

export type PrismaTx = Prisma.TransactionClient;

export class RetryBudgetExhaustedError extends Error {
  constructor(
    message: string,
    public readonly attempts: number,
    public readonly lastError: unknown,
  ) {
    super(message);
    this.name = 'RetryBudgetExhaustedError';
  }
}

export interface TransactionOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  lockTimeoutMs?: number;
  statementTimeoutMs?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
  onRetry?: (attempt: number, code: string) => void;
}

const DEFAULT_TX_OPTIONS: Required<Omit<TransactionOptions, 'onRetry' | 'isolationLevel'>> = {
  maxAttempts: 4,
  baseDelayMs: 25,
  lockTimeoutMs: 3000,
  statementTimeoutMs: 5000,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Extracts PostgreSQL SQLSTATE error code from Prisma or driver errors.
 * 40P01 = deadlock_detected, 40001 = serialization_failure, 55P03 = lock_not_available.
 */
export function extractPgErrorCode(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const anyErr = err as Record<string, unknown>;
  if (typeof anyErr.code === 'string') {
    if (anyErr.code === 'P2034') return '40001';
    return anyErr.code;
  }
  const meta = anyErr.meta as Record<string, unknown> | undefined;
  if (meta && typeof meta.code === 'string') {
    return meta.code;
  }
  const cause = anyErr.cause as Record<string, unknown> | undefined;
  if (cause && typeof cause.code === 'string') {
    return cause.code;
  }
  const msg = typeof anyErr.message === 'string' ? anyErr.message : '';
  if (msg.includes('40P01') || msg.toLowerCase().includes('deadlock detected')) return '40P01';
  if (msg.includes('40001') || msg.toLowerCase().includes('could not serialize access')) return '40001';
  return null;
}

export function isRetryablePgConflict(code: string | null): boolean {
  return code === '40P01' || code === '40001';
}

/**
 * Executes a Unit of Work inside a PostgreSQL transaction with bounded timeouts
 * (`lock_timeout`, `statement_timeout`) and full-transaction retries with exponential
 * backoff + jitter on PostgreSQL deadlocks (`40P01`) and serialization failures (`40001`).
 */
export async function executeInTransaction<T>(
  prisma: PrismaClient,
  work: (tx: PrismaTx) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_TX_OPTIONS.maxAttempts;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_TX_OPTIONS.baseDelayMs;
  const lockTimeoutMs = options.lockTimeoutMs ?? DEFAULT_TX_OPTIONS.lockTimeoutMs;
  const statementTimeoutMs = options.statementTimeoutMs ?? DEFAULT_TX_OPTIONS.statementTimeoutMs;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          await tx.$queryRawUnsafe(
            `SELECT set_config('lock_timeout', $1, true), set_config('statement_timeout', $2, true)`,
            `${lockTimeoutMs}ms`,
            `${statementTimeoutMs}ms`,
          );
          return work(tx);
        },
        {
          maxWait: 10000,
          timeout: 10000,
          ...(options.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
        },
      );
    } catch (err) {
      lastErr = err;
      const code = extractPgErrorCode(err);
      if (isRetryablePgConflict(code) && attempt < maxAttempts) {
        options.onRetry?.(attempt, code!);
        const exponential = baseDelayMs * Math.pow(2, attempt - 1);
        const jitter = Math.floor(Math.random() * baseDelayMs);
        await sleep(exponential + jitter);
        continue;
      }
      if (isRetryablePgConflict(code) && attempt >= maxAttempts) {
        throw new RetryBudgetExhaustedError(
          `Transaction aborted after ${maxAttempts} deadlock/serialization attempts`,
          attempt,
          err,
        );
      }
      throw err;
    }
  }
  throw lastErr;
}

/**
 * Global Lock Order Helpers (Emergency -> Ambulance -> Assignment/Trip -> HospitalCapacity -> HospitalReservation).
 * Always sort IDs ascending before locking multiple rows of the same table.
 */
export async function lockRowsInOrder(
  tx: PrismaTx,
  table:
    | 'emergencies'
    | 'ambulances'
    | 'ambulance_assignments'
    | 'trips'
    | 'hospital_capacities'
    | 'hospital_reservations',
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const sortedUniqueIds = [...new Set(ids)].sort((a, b) => a.localeCompare(b));
  await tx.$executeRawUnsafe(
    `SELECT id FROM ${table} WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE`,
    sortedUniqueIds,
  );
}

