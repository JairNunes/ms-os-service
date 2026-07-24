import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { IServiceOrderRepository } from '../ports/service-order.repository.interface';
import { IProcessedMessageRepository } from '../ports/processed-message.repository.interface';
import {
  IServiceOrderRepository as ServiceOrderToken,
  IProcessedMessageRepository as ProcessedMessageToken,
  MESSAGE_PUBLISHER,
  MESSAGE_CONSUMER,
} from '../ports/tokens';
import {
  MessageConsumer,
  MessagePublisher,
} from '@/shared/messaging/message-publisher.port';
import { buildEnvelope } from '@/shared/messaging/message.factory';
import {
  Commands,
  Events,
  ExecutionFailedPayload,
  ExecutionStartRequestedPayload,
  MessageEnvelope,
  PaymentApprovedPayload,
  PaymentFailedPayload,
  QuoteCancelledRequestedPayload,
  QuoteFailedPayload,
  QuoteGeneratedPayload,
  PaymentRefundRequestedPayload,
} from '@/shared/messaging/contracts';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';

@Injectable()
export class SagaOrchestratorService implements OnModuleInit {
  private readonly logger = new Logger(SagaOrchestratorService.name);

  constructor(
    @Inject(ServiceOrderToken)
    private readonly repo: IServiceOrderRepository,
    @Inject(ProcessedMessageToken)
    private readonly processed: IProcessedMessageRepository,
    @Inject(MESSAGE_PUBLISHER)
    private readonly publisher: MessagePublisher,
    @Inject(MESSAGE_CONSUMER)
    private readonly consumer: MessageConsumer,
  ) {}

  async onModuleInit(): Promise<void> {
    this.register();
    await this.consumer.start();
  }

  register(): void {
    this.consumer.subscribe(Events.QuoteGenerated, (e) =>
      this.onQuoteGenerated(e as MessageEnvelope<QuoteGeneratedPayload>),
    );
    this.consumer.subscribe(Events.QuoteFailed, (e) =>
      this.onQuoteFailed(e as MessageEnvelope<QuoteFailedPayload>),
    );
    this.consumer.subscribe(Events.PaymentApproved, (e) =>
      this.onPaymentApproved(e as MessageEnvelope<PaymentApprovedPayload>),
    );
    this.consumer.subscribe(Events.PaymentFailed, (e) =>
      this.onPaymentFailed(e as MessageEnvelope<PaymentFailedPayload>),
    );
    this.consumer.subscribe(Events.ExecutionStarted, (e) =>
      this.onExecutionStarted(e),
    );
    this.consumer.subscribe(Events.ExecutionCompleted, (e) =>
      this.onExecutionCompleted(e),
    );
    this.consumer.subscribe(Events.ExecutionFailed, (e) =>
      this.onExecutionFailed(e as MessageEnvelope<ExecutionFailedPayload>),
    );
  }

  private async begin(
    envelope: MessageEnvelope<{ serviceOrderId: string }>,
  ): Promise<ServiceOrder | null> {
    if (await this.processed.has(envelope.messageId)) {
      this.logger.warn(
        `duplicate messageId=${envelope.messageId} type=${envelope.type} — skipped`,
      );
      return null;
    }
    const order = await this.repo.findById(envelope.payload.serviceOrderId);
    if (!order) {
      this.logger.error(
        `saga event for unknown OS ${envelope.payload.serviceOrderId} (type=${envelope.type})`,
      );
      await this.markDone(envelope);
      return null;
    }
    this.logger.log(
      `saga event type=${envelope.type} sagaId=${envelope.sagaId} correlationId=${envelope.correlationId}`,
    );
    return order;
  }

  private async markDone(envelope: MessageEnvelope<unknown>): Promise<void> {
    await this.processed.markProcessed({
      messageId: envelope.messageId,
      type: envelope.type,
      sagaId: envelope.sagaId,
    });
  }

  async onQuoteGenerated(
    envelope: MessageEnvelope<QuoteGeneratedPayload>,
  ): Promise<void> {
    const order = await this.begin(envelope);
    if (!order) return;
    order.markAwaitingApproval(
      envelope.payload.quoteId,
      envelope.payload.amountCents,
    );
    await this.repo.save(order);
    await this.markDone(envelope);
  }

  async onQuoteFailed(
    envelope: MessageEnvelope<QuoteFailedPayload>,
  ): Promise<void> {
    const order = await this.begin(envelope);
    if (!order) return;
    order.fail(envelope.payload.reason);
    await this.repo.save(order);
    await this.markDone(envelope);
  }

  async onPaymentApproved(
    envelope: MessageEnvelope<PaymentApprovedPayload>,
  ): Promise<void> {
    const order = await this.begin(envelope);
    if (!order) return;
    order.startExecution(envelope.payload.paymentId);
    await this.repo.save(order);

    await this.publisher.publish(
      buildEnvelope<ExecutionStartRequestedPayload>({
        type: Commands.ExecutionStartRequested,
        sagaId: order.id,
        correlationId: envelope.correlationId,
        payload: {
          serviceOrderId: order.id,
          items: order.items.map((i) => ({ description: i.description })),
        },
      }),
    );
    await this.markDone(envelope);
  }

  async onPaymentFailed(
    envelope: MessageEnvelope<PaymentFailedPayload>,
  ): Promise<void> {
    const order = await this.begin(envelope);
    if (!order) return;

    if (order.quoteId) {
      await this.publisher.publish(
        buildEnvelope<QuoteCancelledRequestedPayload>({
          type: Commands.QuoteCancelledRequested,
          sagaId: order.id,
          correlationId: envelope.correlationId,
          payload: { serviceOrderId: order.id, quoteId: order.quoteId },
        }),
      );
    }
    order.revertToAwaitingApproval(envelope.payload.reason);
    await this.repo.save(order);
    await this.markDone(envelope);
  }

  async onExecutionStarted(envelope: MessageEnvelope<unknown>): Promise<void> {
    const order = await this.begin(
      envelope as MessageEnvelope<{ serviceOrderId: string }>,
    );
    if (!order) return;
    order.markExecutionStarted();
    await this.repo.save(order);
    await this.markDone(envelope);
  }

  async onExecutionCompleted(
    envelope: MessageEnvelope<unknown>,
  ): Promise<void> {
    const order = await this.begin(
      envelope as MessageEnvelope<{ serviceOrderId: string }>,
    );
    if (!order) return;
    order.finalize();
    await this.repo.save(order);
    await this.markDone(envelope);
  }

  async onExecutionFailed(
    envelope: MessageEnvelope<ExecutionFailedPayload>,
  ): Promise<void> {
    const order = await this.begin(envelope);
    if (!order) return;

    if (order.paymentId) {
      await this.publisher.publish(
        buildEnvelope<PaymentRefundRequestedPayload>({
          type: Commands.PaymentRefundRequested,
          sagaId: order.id,
          correlationId: envelope.correlationId,
          payload: { serviceOrderId: order.id, paymentId: order.paymentId },
        }),
      );
    }
    if (order.quoteId) {
      await this.publisher.publish(
        buildEnvelope<QuoteCancelledRequestedPayload>({
          type: Commands.QuoteCancelledRequested,
          sagaId: order.id,
          correlationId: envelope.correlationId,
          payload: { serviceOrderId: order.id, quoteId: order.quoteId },
        }),
      );
    }
    order.fail(envelope.payload.reason);
    await this.repo.save(order);
    await this.markDone(envelope);
  }
}
