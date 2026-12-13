import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppEnvConfig } from '@smart-ambulance/config';
import { AuthTokenResponse, AuthUserView } from '@smart-ambulance/contracts';
import { ApiErrorCode, NotificationChannel, Role } from '@smart-ambulance/types';
import { LoginInput, OtpRequestInput, OtpVerifyInput, RegisterInput } from '@smart-ambulance/validation';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import Redis from 'ioredis';
import { AuditService } from '../audit/audit.module';
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService, REDIS_CACHE } from '../database/persistence.module';
import { NotificationAdapterFactory } from '../integrations/integrations.module';

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly localAttemptMap = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly auditService: AuditService,
    private readonly notificationFactory: NotificationAdapterFactory,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
    @Inject(REDIS_CACHE) private readonly cacheRedis: Redis,
  ) {}

  private normalizePhone(raw: string): string {
    return raw.replace(/[\s()-]/g, '').trim();
  }

  public async requestOtp(
    input: OtpRequestInput,
    clientIp: string,
    correlationId: string,
  ): Promise<{
    challengeId: string;
    phone: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
    mockSmsDelivery: boolean;
    devOtpPreview?: string;
  }> {
    const phone = this.normalizePhone(input.phone);
    await this.checkLoginRateLimit(`otp:${phone}`, clientIp);

    const latest = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    const cooldownSeconds = 30;
    if (latest) {
      const elapsedSec = Math.floor((Date.now() - latest.createdAt.getTime()) / 1000);
      if (elapsedSec < cooldownSeconds) {
        const remaining = cooldownSeconds - elapsedSec;
        throw new BadRequestException({
          errorCode: ApiErrorCode.RATE_LIMITED,
          message: `Please wait ${remaining}s before requesting another OTP code.`,
        });
      }
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashToken(`${phone}:${code}`);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const challenge = await this.prisma.otpChallenge.create({
      data: {
        phone,
        codeHash,
        purpose: input.purpose,
        attempts: 0,
        maxAttempts: 5,
        expiresAt,
      },
    });

    const adapter = this.notificationFactory.getAdapter(NotificationChannel.SMS);
    await adapter.send({
      logicalId: `otp-${challenge.id}`,
      channel: NotificationChannel.SMS,
      recipientAddress: phone,
      title: 'Verification Code',
      safeBody: 'Your Smart Ambulance verification code is valid for 5 minutes.',
    });

    await this.auditService.recordStandalone({
      actorId: null,
      actorRole: 'ANONYMOUS',
      action: 'AUTH_OTP_REQUESTED',
      resourceType: 'OTP_CHALLENGE',
      resourceId: challenge.id,
      correlationId,
      metadata: { phoneSuffix: phone.slice(-4), purpose: input.purpose },
    });

    return {
      challengeId: challenge.id,
      phone,
      expiresInSeconds: 300,
      resendCooldownSeconds: cooldownSeconds,
      mockSmsDelivery: this.config.NOTIFICATION_PROVIDER === 'mock',
      ...(this.config.NODE_ENV === 'development' ? { devOtpPreview: code } : {}),
    };
  }

  public async verifyOtp(
    input: OtpVerifyInput,
    clientIp: string,
    correlationId: string,
  ): Promise<AuthTokenResponse> {
    const phone = this.normalizePhone(input.phone);
    await this.checkLoginRateLimit(`otp-verify:${phone}`, clientIp);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'No active OTP request found. Please request a new code.',
      });
    }
    if (challenge.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'This OTP code has expired. Please request a new code.',
      });
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Too many invalid OTP attempts. Please request a new code.',
      });
    }

    const expectedHash = hashToken(`${phone}:${input.code.trim()}`);
    if (expectedHash !== challenge.codeHash) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      await this.auditService.recordStandalone({
        actorId: null,
        actorRole: 'ANONYMOUS',
        action: 'AUTH_OTP_FAILED',
        resourceType: 'OTP_CHALLENGE',
        resourceId: challenge.id,
        correlationId,
        metadata: { phoneSuffix: phone.slice(-4), attempt: challenge.attempts + 1 },
      });
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: `Invalid OTP code (${challenge.maxAttempts - challenge.attempts - 1} attempt(s) remaining).`,
      });
    }

    const existingUser = await this.prisma.user.findFirst({
      where: { phone },
      include: {
        roles: true,
        crewAssignments: { where: { endedAt: null }, take: 1 },
      },
    });

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });

      if (existingUser) {
        if (input.emergencyContact) {
          const profile = await tx.patientProfile.upsert({
            where: { userId: existingUser.id },
            update: {},
            create: { userId: existingUser.id },
          });
          await tx.emergencyContact.create({
            data: {
              patientProfileId: profile.id,
              name: input.emergencyContact.name,
              relationship: input.emergencyContact.relationship,
              phone: input.emergencyContact.phone,
            },
          });
        }
        await this.auditService.recordInTx(tx, {
          actorId: existingUser.id,
          actorRole: (existingUser.roles[0]?.role as Role) ?? Role.PATIENT,
          action: 'AUTH_OTP_LOGIN_SUCCESS',
          resourceType: 'USER',
          resourceId: existingUser.id,
          correlationId,
        });
        return existingUser;
      }

      const placeholderPassword = await argon2.hash(randomBytes(24).toString('hex'), {
        type: argon2.argon2id,
      });
      const digits = phone.replace(/\D/g, '') || randomUUID().slice(0, 8);
      const created = await tx.user.create({
        data: {
          email: `caller.${digits}.${randomUUID().slice(0, 4)}@otp.local`,
          passwordHash: placeholderPassword,
          fullName: input.fullName?.trim() || 'Caller',
          phone,
          roles: { create: [{ role: Role.PATIENT }] },
          patientProfile: {
            create: input.emergencyContact
              ? {
                  emergencyContacts: {
                    create: [
                      {
                        name: input.emergencyContact.name,
                        relationship: input.emergencyContact.relationship,
                        phone: input.emergencyContact.phone,
                      },
                    ],
                  },
                }
              : {},
          },
        },
        include: {
          roles: true,
          crewAssignments: { where: { endedAt: null }, take: 1 },
        },
      });

      await this.auditService.recordInTx(tx, {
        actorId: created.id,
        actorRole: Role.PATIENT,
        action: 'AUTH_OTP_REGISTER_PATIENT',
        resourceType: 'USER',
        resourceId: created.id,
        correlationId,
      });
      return created;
    });

    if (!user.isActive) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Account is deactivated; contact system administrator',
      });
    }

    return this.issueTokensForUser(user, randomUUID());
  }

  public async registerPatient(
    input: RegisterInput,
    correlationId: string,
  ): Promise<AuthTokenResponse> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) {
      throw new ConflictException({
        errorCode: ApiErrorCode.STATE_TRANSITION_CONFLICT,
        message: 'Email is already registered',
      });
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email.toLowerCase(),
          passwordHash,
          fullName: input.fullName,
          phone: input.phone ?? null,
          roles: {
            create: [{ role: Role.PATIENT }],
          },
          patientProfile: {
            create: {},
          },
        },
        include: {
          roles: true,
          crewAssignments: { where: { endedAt: null }, take: 1 },
        },
      });

      await this.auditService.recordInTx(tx, {
        actorId: created.id,
        actorRole: Role.PATIENT,
        action: 'AUTH_REGISTER_PATIENT',
        resourceType: 'USER',
        resourceId: created.id,
        correlationId,
      });

      return created;
    });

    return this.issueTokensForUser(user, randomUUID());
  }

  public async login(
    input: LoginInput,
    clientIp: string,
    correlationId: string,
  ): Promise<AuthTokenResponse> {
    const email = input.email.toLowerCase();
    await this.checkLoginRateLimit(email, clientIp);

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        roles: true,
        crewAssignments: { where: { endedAt: null }, take: 1 },
      },
    });

    const valid = user ? await argon2.verify(user.passwordHash, input.password) : false;
    if (!user || !user.isActive || !valid) {
      await this.auditService.recordStandalone({
        actorId: user?.id ?? null,
        actorRole: 'ANONYMOUS',
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'USER',
        resourceId: user?.id ?? email,
        correlationId,
        metadata: { clientIp },
      });
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Invalid email or password',
      });
    }

    await this.auditService.recordStandalone({
      actorId: user.id,
      actorRole: (user.roles[0]?.role as Role) ?? Role.PATIENT,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'USER',
      resourceId: user.id,
      correlationId,
    });

    return this.issueTokensForUser(user, randomUUID());
  }

  /**
   * Rotates a refresh token. Detects token reuse (an already-rotated or revoked token)
   * and revokes the entire session family immediately.
   */
  public async refresh(
    rawRefreshToken: string,
    correlationId: string,
  ): Promise<AuthTokenResponse> {
    const tokenHash = hashToken(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            roles: true,
            crewAssignments: { where: { endedAt: null }, take: 1 },
          },
        },
      },
    });

    if (!session) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Invalid refresh session',
      });
    }

    if (session.rotatedAt !== null || session.revokedAt !== null) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.recordStandalone({
        actorId: session.userId,
        actorRole: (session.user.roles[0]?.role as Role) ?? Role.PATIENT,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        resourceType: 'REFRESH_SESSION',
        resourceId: session.familyId,
        correlationId,
      });
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Refresh token reuse detected; session family revoked',
      });
    }

    if (session.expiresAt.getTime() < Date.now() || !session.user.isActive) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Refresh session expired',
      });
    }

    const newRawRefresh = randomBytes(48).toString('base64url');
    const newHash = hashToken(newRawRefresh);
    const expiresAt = new Date(
      Date.now() + this.config.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    );

    await this.prisma.$transaction(async (tx) => {
      const next = await tx.refreshSession.create({
        data: {
          userId: session.userId,
          familyId: session.familyId,
          tokenHash: newHash,
          expiresAt,
        },
      });
      await tx.refreshSession.update({
        where: { id: session.id },
        data: { rotatedAt: new Date(), replacedById: next.id },
      });
    });

    const userView = this.toUserView(session.user);
    const accessToken = await this.signAccessToken(userView);
    return {
      user: userView,
      accessToken,
      refreshToken: newRawRefresh,
      expiresInSeconds: 900,
    };
  }

  public async logout(rawRefreshToken: string | undefined, userId: string): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      await this.prisma.refreshSession.updateMany({
        where: { tokenHash, userId },
        data: { revokedAt: new Date() },
      });
    }
  }

  private async issueTokensForUser(
    user: {
      id: string;
      email: string;
      fullName: string;
      hospitalId: string | null;
      roles: { role: string }[];
      crewAssignments: { ambulanceId: string }[];
    },
    familyId: string,
  ): Promise<AuthTokenResponse> {
    const userView = this.toUserView(user);
    const accessToken = await this.signAccessToken(userView);
    const rawRefresh = randomBytes(48).toString('base64url');
    const expiresAt = new Date(
      Date.now() + this.config.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    );

    await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashToken(rawRefresh),
        expiresAt,
      },
    });

    return {
      user: userView,
      accessToken,
      refreshToken: rawRefresh,
      expiresInSeconds: 900,
    };
  }

  private toUserView(user: {
    id: string;
    email: string;
    fullName: string;
    hospitalId: string | null;
    roles: { role: string }[];
    crewAssignments: { ambulanceId: string }[];
  }): AuthUserView {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles.map((r) => r.role as Role),
      hospitalId: user.hospitalId,
      ambulanceId: user.crewAssignments[0]?.ambulanceId ?? null,
    };
  }

  private async signAccessToken(user: AuthUserView): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, roles: user.roles },
      { secret: this.config.JWT_ACCESS_SECRET, expiresIn: this.config.JWT_ACCESS_EXPIRES_IN },
    );
  }

  private async checkLoginRateLimit(email: string, ip: string): Promise<void> {
    const key = `ratelimit:login:${ip}:${email}`;
    const limit = 15;
    const windowSec = 60;
    try {
      const count = await this.cacheRedis.incr(key);
      if (count === 1) await this.cacheRedis.expire(key, windowSec);
      if (count > limit) {
        throw new UnauthorizedException({
          errorCode: ApiErrorCode.RATE_LIMITED,
          message: 'Too many login attempts; please wait before retrying',
        });
      }
      return;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      this.logger.warn('Redis unavailable for login rate limit; using bounded local fallback');
      const now = Date.now();
      const entry = this.localAttemptMap.get(key);
      if (!entry || entry.resetAt < now) {
        this.localAttemptMap.set(key, { count: 1, resetAt: now + windowSec * 1000 });
      } else {
        entry.count += 1;
        if (entry.count > limit) {
          throw new UnauthorizedException({
            errorCode: ApiErrorCode.RATE_LIMITED,
            message: 'Too many login attempts; please wait before retrying',
          });
        }
      }
    }
  }
}

