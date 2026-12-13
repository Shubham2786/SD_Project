import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Inject,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { AppEnvConfig } from '@smart-ambulance/config';
import { PublicTrackingView } from '@smart-ambulance/contracts';
import { EmergencyStateMachine, estimateApproximateEtaSeconds, haversineDistanceKm } from '@smart-ambulance/domain';
import {
  ApiErrorCode,
  EmergencyStatus,
  Role,
  SocketEventEnvelope,
} from '@smart-ambulance/types';
import { createTrackingLinkSchema } from '@smart-ambulance/validation';
import { createHash, randomBytes, randomUUID } from 'crypto';
import Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import { RequestWithCorrelation } from '../../common/interceptors/correlation-id.interceptor';
import { AuditService } from '../audit/audit.module';
import {
  AuthenticatedUser,
  AuthorizationPolicyService,
  CurrentUser,
  JwtAuthGuard,
  Public,
  Roles,
  RolesGuard,
} from '../authorization/authorization.module';
import { APP_CONFIG } from '../configuration/configuration.module';
import { PrismaService } from '../database/persistence.module';
import { MetricsService } from '../metrics/metrics.module';

function hashTrackingToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class TrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly authPolicy: AuthorizationPolicyService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
  ) {}

  public async createTrackingLink(
    emergencyId: string,
    ttlMinutes: number,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const allowed = await this.authPolicy.canAccessEmergency(actor, emergencyId);
    if (!allowed) {
      throw new ForbiddenException('Not authorized to create tracking link for this emergency');
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = hashTrackingToken(rawToken);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    const record = await this.prisma.trackingToken.create({
      data: {
        emergencyId,
        createdById: actor.id,
        tokenHash,
        expiresAt,
      },
    });

    await this.audit.recordStandalone({
      actorId: actor.id,
      actorRole: actor.roles[0] ?? Role.PATIENT,
      action: 'TRACKING_LINK_CREATED',
      resourceType: 'TRACKING_TOKEN',
      resourceId: record.id,
      emergencyId,
      correlationId,
      metadata: { expiresAt: expiresAt.toISOString() },
    });

    return {
      id: record.id,
      emergencyId,
      token: rawToken,
      trackingPath: `/track/${rawToken}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  public async revokeTrackingLink(
    tokenId: string,
    actor: AuthenticatedUser,
    correlationId: string,
  ) {
    const existing = await this.prisma.trackingToken.findUnique({ where: { id: tokenId } });
    if (!existing) throw new NotFoundException('Tracking link not found');

    const allowed = await this.authPolicy.canAccessEmergency(actor, existing.emergencyId);
    if (!allowed) throw new ForbiddenException('Not authorized to revoke this tracking link');

    const updated = await this.prisma.trackingToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });

    await this.audit.recordStandalone({
      actorId: actor.id,
      actorRole: actor.roles[0] ?? Role.PATIENT,
      action: 'TRACKING_LINK_REVOKED',
      resourceType: 'TRACKING_TOKEN',
      resourceId: tokenId,
      emergencyId: existing.emergencyId,
      correlationId,
    });

    return { id: updated.id, revokedAt: updated.revokedAt?.toISOString() };
  }

  /**
   * Returns strictly minimized tracking progress for family members without exposing patient records.
   */
  public async getPublicTrackingView(rawToken: string): Promise<PublicTrackingView> {
    const tokenHash = hashTrackingToken(rawToken);
    const record = await this.prisma.trackingToken.findUnique({
      where: { tokenHash },
      include: {
        emergency: {
          include: {
            assignments: {
              where: { status: { in: ['RESERVED', 'ACCEPTED', 'ACTIVE'] } },
              include: { ambulance: true },
              take: 1,
            },
            hospitalReservations: {
              where: { status: { in: ['PENDING_ACKNOWLEDGMENT', 'CONFIRMED'] } },
              include: { hospital: true },
              take: 1,
            },
          },
        },
      },
    });

    if (
      !record ||
      record.revokedAt !== null ||
      record.expiresAt.getTime() <= Date.now() ||
      EmergencyStateMachine.isTerminal(record.emergency.status as EmergencyStatus)
    ) {
      throw new NotFoundException('Tracking link is invalid, expired, or revoked');
    }

    const emg = record.emergency;
    const amb = emg.assignments[0]?.ambulance ?? null;
    const hosp = emg.hospitalReservations[0]?.hospital ?? null;
    const nowMs = Date.now();
    const staleMs = this.config.GPS_STALE_THRESHOLD_SECONDS * 1000;

    let etaApprox: number | null = null;
    if (amb && amb.lastLatitude !== null && amb.lastLongitude !== null) {
      const targetLat = hosp ? hosp.latitude : emg.latitude;
      const targetLon = hosp ? hosp.longitude : emg.longitude;
      const distKm = haversineDistanceKm(
        { latitude: amb.lastLatitude, longitude: amb.lastLongitude },
        { latitude: targetLat, longitude: targetLon },
      );
      etaApprox = estimateApproximateEtaSeconds(distKm);
    }

    return {
      emergencyId: emg.id,
      status: emg.status as EmergencyStatus,
      ambulanceCallSign: amb?.callSign ?? null,
      ambulanceLatitude: amb?.lastLatitude ?? null,
      ambulanceLongitude: amb?.lastLongitude ?? null,
      lastLocationAt: amb?.lastLocationAt?.toISOString() ?? null,
      isLocationStale: !amb?.lastLocationAt || nowMs - amb.lastLocationAt.getTime() > staleMs,
      destinationHospitalName: hosp?.name ?? null,
      etaApproximateSeconds: etaApprox,
      expiresAt: record.expiresAt.toISOString(),
    };
  }
}

@ApiTags('tracking')
@Controller()
export class TrackingController {
  constructor(private readonly trackingService: TrackingService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post('tracking-links')
  @Roles(Role.PATIENT, Role.DISPATCHER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create an expiring opaque family tracking link' })
  public createLink(
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    const parsed = createTrackingLinkSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: ApiErrorCode.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }
    return this.trackingService.createTrackingLink(
      parsed.data.emergencyId,
      parsed.data.ttlMinutes,
      actor,
      req.correlationId ?? 'unknown',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete('tracking-links/:id')
  @Roles(Role.PATIENT, Role.DISPATCHER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a family tracking link' })
  public revokeLink(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithCorrelation,
  ) {
    return this.trackingService.revokeTrackingLink(id, actor, req.correlationId ?? 'unknown');
  }

  @Public()
  @Get('public/tracking/:token')
  @Header('Referrer-Policy', 'no-referrer')
  @ApiOperation({ summary: 'Public read-only tracking endpoint for opaque hashed tokens' })
  public getPublicTracking(@Param('token') token: string) {
    return this.trackingService.getPublicTrackingView(token);
  }
}

interface AuthedSocket extends Socket {
  data: {
    user?: AuthenticatedUser;
  };
}

/**
 * Authenticated Socket.IO Gateway with server-authorized scoped rooms and Redis Pub/Sub fanout.
 */
@WebSocketGateway({ transports: ['websocket'] })
export class TrackingGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer()
  public server!: Server;

  private readonly logger = new Logger(TrackingGateway.name);
  private subClient?: Redis;

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly authPolicy: AuthorizationPolicyService,
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppEnvConfig,
  ) {}

  public async onModuleInit(): Promise<void> {
    try {
      this.subClient = new Redis(this.config.REDIS_CACHE_URL, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
      });
      await this.subClient.connect();
      await this.subClient.subscribe('realtime:ambulance_location', 'realtime:domain_events');
      this.subClient.on('message', (channel, message) => {
        this.handleRedisPubSub(channel, message);
      });
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'Socket.IO Redis Pub/Sub listener degraded; live broadcasts limited to local replica',
      );
    }
  }

  public async onModuleDestroy(): Promise<void> {
    await this.subClient?.quit().catch(() => undefined);
  }

  public afterInit(server: Server): void {
    server.use(async (client: AuthedSocket, next) => {
      try {
        const token = this.extractToken(client);
        if (!token) {
          return next(new Error('UNAUTHORIZED'));
        }

        const payload = await this.jwtService.verifyAsync<{
          sub: string;
          email: string;
          roles: Role[];
        }>(token, { secret: this.config.JWT_ACCESS_SECRET });

        const user = await this.prisma.user.findUnique({
          where: { id: payload.sub },
          include: {
            roles: true,
            crewAssignments: { where: { endedAt: null }, take: 1 },
          },
        });
        if (!user || !user.isActive) {
          return next(new Error('UNAUTHORIZED'));
        }

        client.data.user = {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          roles: user.roles.map((r) => r.role as Role),
          hospitalId: user.hospitalId,
          ambulanceId: user.crewAssignments[0]?.ambulanceId ?? null,
          authMode: 'bearer',
        };
        return next();
      } catch {
        return next(new Error('UNAUTHORIZED'));
      }
    });
  }

  public handleConnection(client: AuthedSocket): void {
    if (!client.data.user) {
      client.disconnect(true);
      return;
    }
    this.metrics.wsConnectionsActive.inc();
  }

  public handleDisconnect(): void {
    this.metrics.wsConnectionsActive.dec();
  }

  @SubscribeMessage('room:subscribe')
  public async handleSubscribe(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { room?: string },
  ) {
    const user = client.data.user;
    if (!user || !body?.room) {
      return { ok: false, error: 'UNAUTHORIZED' };
    }

    const room = body.room.trim();
    const [prefix, targetId] = room.split(':');
    let allowed = false;

    if (prefix === 'dispatcher' && user.roles.includes(Role.DISPATCHER)) {
      allowed = true;
    } else if (prefix === 'emergency' && targetId) {
      allowed = await this.authPolicy.canAccessEmergency(user, targetId);
    } else if (prefix === 'ambulance' && targetId) {
      allowed = this.authPolicy.canAccessAmbulance(user, targetId);
    } else if (prefix === 'hospital' && targetId) {
      allowed = this.authPolicy.canAccessHospital(user, targetId);
    }

    if (!allowed) {
      return { ok: false, error: 'FORBIDDEN' };
    }

    await client.join(room);
    return { ok: true, room };
  }

  @SubscribeMessage('room:unsubscribe')
  public async handleUnsubscribe(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { room?: string },
  ) {
    if (body?.room) {
      await client.leave(body.room.trim());
    }
    return { ok: true };
  }

  private handleRedisPubSub(channel: string, rawMessage: string): void {
    if (!this.server) return;
    try {
      const data = JSON.parse(rawMessage) as Record<string, unknown>;
      if (channel === 'realtime:ambulance_location') {
        const ambulanceId = String(data.ambulanceId ?? '');
        const envelope: SocketEventEnvelope = {
          eventId: randomUUID(),
          eventType: 'ambulance.location',
          resourceType: 'AMBULANCE',
          resourceId: ambulanceId,
          version: Number(data.sequenceNumber ?? 1),
          serverTimestamp: String(data.serverTimestamp ?? new Date().toISOString()),
          payload: data,
        };
        this.server.to(`ambulance:${ambulanceId}`).to('dispatcher:DEFAULT').emit('ambulance.location', envelope);
      } else if (channel === 'realtime:domain_events') {
        const rooms = Array.isArray(data.rooms) ? (data.rooms as string[]) : ['dispatcher:DEFAULT'];
        const envelope = data.envelope as SocketEventEnvelope;
        if (envelope) {
          for (const room of rooms) {
            this.server.to(room).emit(envelope.eventType, envelope);
          }
        }
      }
    } catch {
      // Ignore malformed pubsub frames
    }
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) return authToken;
    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return null;
  }
}

@Module({
  controllers: [TrackingController],
  providers: [TrackingService, TrackingGateway],
  exports: [TrackingService],
})
export class TrackingModule {}
