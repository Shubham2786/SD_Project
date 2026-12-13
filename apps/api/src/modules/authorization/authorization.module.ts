import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Global,
  Inject,
  Injectable,
  Module,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AppEnvConfig } from '@smart-ambulance/config';
import { ApiErrorCode, Role } from '@smart-ambulance/types';
import { Request } from 'express';
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService, REDIS_CACHE } from '../database/persistence.module';
import Redis from 'ioredis';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
  hospitalId: string | null;
  ambulanceId: string | null;
  authMode: 'bearer' | 'cookie';
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const req = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return req.user;
  },
);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
    @Inject(REDIS_CACHE) private readonly cacheRedis: Redis,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<
      Request & { user?: AuthenticatedUser; cookies?: Record<string, string> }
    >();

    const authHeader = req.headers.authorization;
    let token: string | undefined;
    let authMode: 'bearer' | 'cookie' = 'bearer';

    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
      authMode = 'bearer';
    } else if (req.cookies?.sa_access) {
      token = req.cookies.sa_access;
      authMode = 'cookie';
    }

    if (!token) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    // CSRF verification for cookie-authenticated state-changing requests
    if (
      authMode === 'cookie' &&
      this.config.CSRF_ENABLED &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())
    ) {
      const csrfCookie = req.cookies?.sa_csrf;
      const csrfHeader = req.headers['x-csrf-token'];
      if (!csrfCookie || typeof csrfHeader !== 'string' || csrfCookie !== csrfHeader) {
        throw new ForbiddenException({
          errorCode: ApiErrorCode.FORBIDDEN,
          message: 'Invalid or missing CSRF token',
        });
      }
    }

    let payload: { sub: string; email: string; roles: Role[] };
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: this.config.JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'Invalid or expired access token',
      });
    }

    const cacheKey = `auth:ctx:${payload.sub}`;
    try {
      const cached = await this.cacheRedis.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as Omit<AuthenticatedUser, 'authMode'>;
        req.user = { ...parsed, authMode };
        return true;
      }
    } catch {
      // Fall back to PostgreSQL on Redis error
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        roles: true,
        crewAssignments: { where: { endedAt: null }, take: 1 },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        errorCode: ApiErrorCode.UNAUTHORIZED,
        message: 'User account inactive or not found',
      });
    }

    const userContext: Omit<AuthenticatedUser, 'authMode'> = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles.map((r) => r.role as Role),
      hospitalId: user.hospitalId,
      ambulanceId: user.crewAssignments[0]?.ambulanceId ?? null,
    };

    try {
      await this.cacheRedis.set(cacheKey, JSON.stringify(userContext), 'EX', 15);
    } catch {
      // Cache write failure is non-fatal
    }

    req.user = { ...userContext, authMode };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = req.user;
    if (!user) return false;

    const hasRole = requiredRoles.some((role) => user.roles.includes(role));
    if (!hasRole) {
      throw new ForbiddenException({
        errorCode: ApiErrorCode.FORBIDDEN,
        message: 'Insufficient role permissions for this operation',
      });
    }
    return true;
  }
}

/**
 * Resource-level authorization policy service preventing Insecure Direct Object References (IDOR).
 */
@Injectable()
export class AuthorizationPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  public async canAccessEmergency(user: AuthenticatedUser, emergencyId: string): Promise<boolean> {
    if (user.roles.includes(Role.DISPATCHER)) return true;

    const emergency = await this.prisma.emergency.findUnique({
      where: { id: emergencyId },
      include: {
        patientProfile: { select: { userId: true } },
        assignments: {
          where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE', 'COMPLETED'] } },
          select: { ambulanceId: true },
        },
        hospitalReservations: {
          where: { status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] } },
          select: { hospitalId: true },
        },
      },
    });

    if (!emergency) return false;

    if (user.roles.includes(Role.PATIENT)) {
      if (emergency.callerId === user.id || emergency.patientProfile?.userId === user.id) {
        return true;
      }
    }

    if (user.roles.includes(Role.CREW) && user.ambulanceId) {
      if (emergency.assignments.some((a) => a.ambulanceId === user.ambulanceId)) {
        return true;
      }
    }

    if (user.roles.includes(Role.HOSPITAL_STAFF) && user.hospitalId) {
      if (emergency.hospitalReservations.some((r) => r.hospitalId === user.hospitalId)) {
        return true;
      }
    }

    // Note: ADMIN does NOT automatically get unrestricted clinical emergency access.
    return false;
  }

  public canAccessAmbulance(user: AuthenticatedUser, ambulanceId: string): boolean {
    if (user.roles.includes(Role.DISPATCHER) || user.roles.includes(Role.ADMIN)) return true;
    if (user.roles.includes(Role.CREW) && user.ambulanceId === ambulanceId) return true;
    return false;
  }

  public canAccessHospital(user: AuthenticatedUser, hospitalId: string): boolean {
    if (user.roles.includes(Role.DISPATCHER) || user.roles.includes(Role.ADMIN)) return true;
    if (user.roles.includes(Role.HOSPITAL_STAFF) && user.hospitalId === hospitalId) return true;
    return false;
  }
}

@Global()
@Module({
  providers: [JwtAuthGuard, RolesGuard, AuthorizationPolicyService, JwtService],
  exports: [JwtAuthGuard, RolesGuard, AuthorizationPolicyService, JwtService],
})
export class AuthorizationModule {}

