import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { NotificationChannel, NotificationStatus } from '@smart-ambulance/types';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
} from '../authorization/authorization.module';
import { PrismaService } from '../database/persistence.module';
import { IntegrationsModule, NotificationAdapterFactory } from '../integrations/integrations.module';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adapterFactory: NotificationAdapterFactory,
  ) {}

  public async listForUser(userId: string, page = 1, pageSize = 20) {
    const safePage = Math.max(1, page);
    const safeSize = Math.min(100, Math.max(1, pageSize));
    const skip = (safePage - 1) * safeSize;

    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({
        where: { recipientUserId: userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: safeSize,
      }),
      this.prisma.notification.count({ where: { recipientUserId: userId } }),
    ]);

    return { items, total, page: safePage, pageSize: safeSize };
  }

  /**
   * Idempotent logical notification creation + safe delivery via AdapterFactory.
   * Never includes sensitive clinical details in push/SMS previews.
   */
  public async dispatchNotification(input: {
    logicalId: string;
    recipientUserId: string | null;
    recipientAddress: string;
    emergencyId?: string;
    channel: NotificationChannel;
    title: string;
    safeBody: string;
  }) {
    const existing = await this.prisma.notification.findUnique({
      where: { logicalId: input.logicalId },
    });
    if (existing) {
      return { notification: existing, deduplicated: true };
    }

    const notif = await this.prisma.notification.create({
      data: {
        logicalId: input.logicalId,
        recipientUserId: input.recipientUserId,
        emergencyId: input.emergencyId ?? null,
        channel: input.channel,
        status: NotificationStatus.PROCESSING,
        title: input.title,
        safeBody: input.safeBody,
        attemptCount: 1,
      },
    });

    const adapter = this.adapterFactory.getAdapter(input.channel);
    const result = await adapter.send({
      logicalId: input.logicalId,
      channel: input.channel,
      recipientAddress: input.recipientAddress,
      title: input.title,
      safeBody: input.safeBody,
    });

    const updated = await this.prisma.notification.update({
      where: { id: notif.id },
      data: {
        status: result.status,
        providerMessageId: result.providerMessageId,
      },
    });

    await this.prisma.notificationAttempt.create({
      data: {
        notificationId: notif.id,
        attemptNumber: 1,
        status: result.status,
        errorMessage: result.errorMessage ?? null,
      },
    });

    return { notification: updated, deduplicated: false };
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications for authenticated user' })
  public list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.service.listForUser(actor.id, Number(page) || 1, Number(pageSize) || 20);
  }
}

@Module({
  imports: [IntegrationsModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}

