import { Injectable } from '@nestjs/common';
import { Prisma, PrismaTx } from '@smart-ambulance/database';
import { Role } from '@smart-ambulance/types';
import { PrismaService } from '../database/persistence.module';

export interface RecordAuditInput {
  actorId: string | null;
  actorRole: Role | 'SYSTEM' | 'ANONYMOUS';
  action: string;
  resourceType: string;
  resourceId: string;
  emergencyId?: string | null;
  correlationId: string;
  overrideReason?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only Audit Service.
 * Critical mutations MUST call `recordInTx(tx, ...)` inside the originating PostgreSQL
 * transaction so audit events never diverge from committed state changes.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  public async recordInTx(tx: PrismaTx, input: RecordAuditInput): Promise<void> {
    await tx.auditEvent.create({
      data: {
        actorId: input.actorId,
        actorRole: input.actorRole,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        emergencyId: input.emergencyId ?? null,
        correlationId: input.correlationId,
        overrideReason: input.overrideReason ?? null,
        metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  public async recordStandalone(input: RecordAuditInput): Promise<void> {
    await this.prisma.auditEvent.create({
      data: {
        actorId: input.actorId,
        actorRole: input.actorRole,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        emergencyId: input.emergencyId ?? null,
        correlationId: input.correlationId,
        overrideReason: input.overrideReason ?? null,
        metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  public async listEvents(params: {
    page: number;
    pageSize: number;
    emergencyId?: string;
    actorId?: string;
    action?: string;
    outcome?: string;
    from?: string;
    to?: string;
  }) {
    const where: Prisma.AuditEventWhereInput = {};
    if (params.emergencyId) where.emergencyId = params.emergencyId;
    if (params.actorId) where.actorId = params.actorId;
    if (params.action) {
      where.action = { contains: params.action, mode: 'insensitive' };
    }
    if (params.outcome) {
      where.OR = [
        { overrideReason: { contains: params.outcome, mode: 'insensitive' } },
        { action: { contains: params.outcome, mode: 'insensitive' } },
      ];
    }
    if (params.from || params.to) {
      where.createdAt = {
        ...(params.from ? { gte: new Date(params.from) } : {}),
        ...(params.to ? { lte: new Date(params.to) } : {}),
      };
    }

    const skip = (params.page - 1) * params.pageSize;
    const [items, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: params.pageSize,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);

    return { items, total, page: params.page, pageSize: params.pageSize };
  }
}

