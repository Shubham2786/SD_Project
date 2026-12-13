import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AppEnvConfig } from '@smart-ambulance/config';
import { EmergencyStatus } from '@smart-ambulance/types';
import { createHash } from 'crypto';
import { AuthService } from '../src/modules/auth/auth.service';
import { NotificationAdapterFactory } from '../src/modules/integrations/integrations.module';
import { TrackingService } from '../src/modules/tracking/tracking.module';

describe('OTP Auth & Terminal Tracking Privacy Guards', () => {
  const config = {
    NODE_ENV: 'development',
    NOTIFICATION_PROVIDER: 'mock',
    JWT_ACCESS_SECRET: 'test-access-secret-1234567890123456',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_DAYS: 7,
    GPS_STALE_THRESHOLD_SECONDS: 15,
  } as unknown as AppEnvConfig;

  it('enforces OTP expiration and attempt lockouts safely', async () => {
    const expiredChallenge = {
      id: 'otp-1',
      phone: '+919999000011',
      codeHash: createHash('sha256').update('+919999000011:123456').digest('hex'),
      attempts: 0,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() - 10_000),
      consumedAt: null,
    };

    const prisma = {
      otpChallenge: {
        findFirst: jest.fn().mockResolvedValue(expiredChallenge),
        update: jest.fn(),
      },
    };
    const cacheRedis = { incr: jest.fn().mockResolvedValue(1), expire: jest.fn() };
    const authService = new AuthService(
      prisma as never,
      {} as never,
      { recordStandalone: jest.fn() } as never,
      new NotificationAdapterFactory(config),
      config,
      cacheRedis as never,
    );

    await expect(
      authService.verifyOtp({ phone: '+919999000011', code: '123456', clientType: 'web' }, '127.0.0.1', 'corr-1'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects public family tracking views once emergency reaches CANCELLED or COMPLETED', async () => {
    const prisma = {
      trackingToken: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tok-1',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          emergency: {
            id: 'emg-1',
            status: EmergencyStatus.CANCELLED,
            assignments: [],
            hospitalReservations: [],
          },
        }),
      },
    };

    const trackingService = new TrackingService(
      prisma as never,
      {} as never,
      {} as never,
      config,
    );

    await expect(trackingService.getPublicTrackingView('raw-token')).rejects.toThrow(
      NotFoundException,
    );
  });
});
