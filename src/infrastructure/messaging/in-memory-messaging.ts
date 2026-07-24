import { Injectable, Logger } from '@nestjs/common';
import { MessageEnvelope, MessageType } from '@/shared/messaging/contracts';
import {
  MessageConsumer,
  MessageHandler,
  MessagePublisher,
} from '@/shared/messaging/message-publisher.port';

// Entrega agendada em microtask para imitar o desacoplamento da fila e evitar
// recursão síncrona quando um handler publica outra mensagem durante o dispatch.
@Injectable()
export class InMemoryMessaging implements MessagePublisher, MessageConsumer {
  private readonly logger = new Logger(InMemoryMessaging.name);
  private readonly handlers = new Map<MessageType, MessageHandler[]>();
  private started = false;
  private readonly pending: Promise<void>[] = [];

  subscribe(type: MessageType, handler: MessageHandler): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  async start(): Promise<void> {
    this.started = true;
  }

  async stop(): Promise<void> {
    this.started = false;
  }

  async publish<T>(envelope: MessageEnvelope<T>): Promise<void> {
    this.logger.log(
      `publish type=${envelope.type} sagaId=${envelope.sagaId} correlationId=${envelope.correlationId}`,
    );
    const handlers = this.handlers.get(envelope.type) ?? [];
    for (const handler of handlers) {
      const delivery = Promise.resolve().then(() =>
        handler(envelope as MessageEnvelope<unknown>).catch((err) =>
          this.logger.error(
            `handler failed for ${envelope.type}: ${(err as Error).message}`,
          ),
        ),
      );
      this.pending.push(delivery);
    }
  }

  async drain(): Promise<void> {
    while (this.pending.length > 0) {
      const batch = this.pending.splice(0, this.pending.length);
      await Promise.all(batch);
    }
  }

  isStarted(): boolean {
    return this.started;
  }
}
