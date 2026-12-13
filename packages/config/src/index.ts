import * as fs from 'fs';
import * as path from 'path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:8081'),

  DATABASE_URL: z.string().min(1),
  REDIS_CACHE_URL: z.string().min(1).default('redis://localhost:6379'),
  REDIS_QUEUE_URL: z.string().min(1).default('redis://localhost:6380'),

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECRET: z.string().min(16).default('dev-cookie-secret-change-in-production-32chars'),
  CSRF_ENABLED: z
    .string()
    .transform((v) => v !== 'false')
    .default('true'),

  ACCEPTANCE_WINDOW_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
  HOSPITAL_ACK_WINDOW_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  GPS_INTERVAL_SECONDS: z.coerce.number().int().min(1).max(60).default(5),
  GPS_STALE_THRESHOLD_SECONDS: z.coerce.number().int().min(5).max(300).default(15),
  ALLOCATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(3),

  ROUTING_PROVIDER: z.enum(['mock', 'osrm']).default('mock'),
  OSRM_BASE_URL: z.string().url().default('http://router.project-osrm.org'),
  NOTIFICATION_PROVIDER: z.enum(['mock', 'real']).default('mock'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
  EXPO_ACCESS_TOKEN: z.string().optional(),
});

export type AppEnvConfig = z.infer<typeof envSchema>;

function hydrateNearestDotEnv(targetEnv: Record<string, string | undefined>): void {
  let dir = process.cwd();
  for (let depth = 0; depth < 5; depth++) {
    const candidate = path.join(dir, '.env');
    if (fs.existsSync(candidate)) {
      const lines = fs.readFileSync(candidate, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (targetEnv[key] === undefined) {
          targetEnv[key] = val;
        }
      }
      return;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
}

/**
 * Validates process environment variables at startup using Zod.
 * Automatically hydrates missing values from the nearest `.env` file (e.g. monorepo root)
 * and fails fast with readable errors if required configuration is missing.
 */
export function loadEnvConfig(rawEnv: Record<string, string | undefined> = process.env): AppEnvConfig {
  if (rawEnv === process.env) {
    hydrateNearestDotEnv(rawEnv);
  }
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
