import { Global, Injectable, Module } from '@nestjs/common';
import { Prisma, PrismaTx } from '@smart-ambulance/database';

export interface EnqueueOutboxInput {
  eventType: string;
  aggregateType: 'EMERGENCY' | 'AMBULANCE' | 'ASSIGNMENT' | 'HOSPITAL_RESERVATION' | 'TRIP' | 'NOTIFICATION';
  aggregateId: string;
  payload: Record<string, unknown>;
  availableAt?: Date;
}

/**
 * Transactional Outbox writer.
 * Inserts domain events inside the caller's PostgreSQL transaction so an API crash
 * after commit never drops downstream BullMQ jobs or Socket.IO broadcasts.
 */
@Injectable()
export class OutboxService {
  public async enqueueInTx(tx: PrismaTx, input: EnqueueOutboxInput): Promise<string> {
    const created = await tx.outboxEvent.create({
      data: {
        eventType: input.eventType,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        payload: input.payload as Prisma.InputJsonValue,
        status: 'PENDING',
        availableAt: input.availableAt ?? new Date(),
      },
      select: { id: true },
    });
    return created.id;
  }
}

@Global()
@Module({
  providers: [OutboxService],
  exports: [OutboxService],
})
export class OutboxModule {}

