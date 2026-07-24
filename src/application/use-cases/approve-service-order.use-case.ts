import { Inject, Injectable, Logger } from '@nestjs/common';
import { IServiceOrderRepository } from '../ports/service-order.repository.interface';
import {
  IServiceOrderRepository as ServiceOrderToken,
  MESSAGE_PUBLISHER,
} from '../ports/tokens';
import { MessagePublisher } from '@/shared/messaging/message-publisher.port';
import { buildEnvelope } from '@/shared/messaging/message.factory';
import {
  Commands,
  PaymentRequestedPayload,
} from '@/shared/messaging/contracts';
import {
  BusinessRuleViolationError,
  NotFoundError,
} from '@/shared/errors/domain.error';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';

@Injectable()
export class ApproveServiceOrderUseCase {
  private readonly logger = new Logger(ApproveServiceOrderUseCase.name);

  constructor(
    @Inject(ServiceOrderToken)
    private readonly repo: IServiceOrderRepository,
    @Inject(MESSAGE_PUBLISHER)
    private readonly publisher: MessagePublisher,
  ) {}

  async execute(id: string, correlationId?: string): Promise<ServiceOrder> {
    const order = await this.repo.findById(id);
    if (!order) throw new NotFoundError(`Service order ${id} not found`);

    order.approve();
    if (!order.quoteId || order.amountCents == null) {
      throw new BusinessRuleViolationError(
        'Missing quote data to request payment',
      );
    }

    await this.publisher.publish(
      buildEnvelope<PaymentRequestedPayload>({
        type: Commands.PaymentRequested,
        sagaId: order.id,
        correlationId,
        payload: {
          serviceOrderId: order.id,
          quoteId: order.quoteId,
          amountCents: order.amountCents,
          payer: {
            email: order.customerEmail,
            document: order.customerDocument,
          },
        },
      }),
    );
    this.logger.log(
      `approved sagaId=${order.id} → ${Commands.PaymentRequested}`,
    );

    return this.repo.save(order);
  }
}
