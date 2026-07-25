import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import { MessageEnvelope, MessageType } from '@/shared/messaging/contracts';
import {
  MessageConsumer,
  MessageHandler,
  MessagePublisher,
} from '@/shared/messaging/message-publisher.port';

export interface SnsSqsConfig {
  region: string;
  endpoint?: string;
  topicArn: string;
  queueUrl: string;
  pollIntervalMs: number;
}

@Injectable()
export class SnsSqsMessaging
  implements MessagePublisher, MessageConsumer, OnModuleDestroy
{
  private readonly logger = new Logger(SnsSqsMessaging.name);
  private readonly sns: SNSClient;
  private readonly sqs: SQSClient;
  private readonly handlers = new Map<MessageType, MessageHandler[]>();
  private polling = false;

  constructor(private readonly config: SnsSqsConfig) {
    const common = {
      region: config.region,
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    };
    this.sns = new SNSClient(common);
    this.sqs = new SQSClient(common);
  }

  subscribe(type: MessageType, handler: MessageHandler): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  async publish<T>(envelope: MessageEnvelope<T>): Promise<void> {
    await this.sns.send(
      new PublishCommand({
        TopicArn: this.config.topicArn,
        Message: JSON.stringify(envelope),
        MessageAttributes: {
          type: { DataType: 'String', StringValue: envelope.type },
          source: { DataType: 'String', StringValue: envelope.source },
        },
      }),
    );
    this.logger.log(
      `SNS publish type=${envelope.type} sagaId=${envelope.sagaId} correlationId=${envelope.correlationId}`,
    );
  }

  async start(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    this.loop();
  }

  async stop(): Promise<void> {
    this.polling = false;
  }

  onModuleDestroy(): void {
    this.polling = false;
  }

  private loop(): void {
    if (!this.polling) return;
    this.poll()
      .catch((err) =>
        this.logger.error(`poll error: ${(err as Error).message}`),
      )
      .finally(() => {
        if (this.polling) {
          setTimeout(() => this.loop(), this.config.pollIntervalMs);
        }
      });
  }

  private async poll(): Promise<void> {
    const res = await this.sqs.send(
      new ReceiveMessageCommand({
        QueueUrl: this.config.queueUrl,
        MaxNumberOfMessages: 10,
        WaitTimeSeconds: 5,
      }),
    );
    for (const msg of res.Messages ?? []) {
      await this.handleRaw(msg.Body ?? '');
      if (msg.ReceiptHandle) {
        await this.sqs.send(
          new DeleteMessageCommand({
            QueueUrl: this.config.queueUrl,
            ReceiptHandle: msg.ReceiptHandle,
          }),
        );
      }
    }
  }

  private async handleRaw(body: string): Promise<void> {
    let envelope: MessageEnvelope<unknown>;
    try {
      const parsed = JSON.parse(body);
      // SNS→SQS envelopa a mensagem num "Notification"; desembrulha se preciso.
      envelope =
        parsed.Message && typeof parsed.Message === 'string'
          ? JSON.parse(parsed.Message)
          : parsed;
    } catch (err) {
      this.logger.error(`invalid message body: ${(err as Error).message}`);
      return;
    }

    const handlers = this.handlers.get(envelope.type) ?? [];
    for (const handler of handlers) {
      await handler(envelope);
    }
  }
}
