import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MESSAGE_CONSUMER,
  MESSAGE_PUBLISHER,
} from '@/application/ports/tokens';
import { InMemoryMessaging } from '@/infrastructure/messaging/in-memory-messaging';
import { SnsSqsMessaging } from '@/infrastructure/messaging/sns-sqs-messaging';

// Uma única instância serve de publisher e consumer, então MESSAGE_PUBLISHER e
// MESSAGE_CONSUMER apontam para o mesmo provider via useExisting.
@Global()
@Module({
  providers: [
    {
      provide: 'MESSAGING_IMPL',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const driver = config.get<string>('MESSAGING_DRIVER', 'inmemory');
        if (driver === 'awssqs') {
          return new SnsSqsMessaging({
            region: config.get<string>('AWS_REGION', 'us-east-1'),
            endpoint: config.get<string>('AWS_ENDPOINT') || undefined,
            topicArn: config.get<string>('SNS_TOPIC_ARN', ''),
            queueUrl: config.get<string>('SQS_QUEUE_URL', ''),
            pollIntervalMs: Number(
              config.get<string>('SQS_POLL_INTERVAL_MS', '1000'),
            ),
          });
        }
        return new InMemoryMessaging();
      },
    },
    { provide: MESSAGE_PUBLISHER, useExisting: 'MESSAGING_IMPL' },
    { provide: MESSAGE_CONSUMER, useExisting: 'MESSAGING_IMPL' },
  ],
  exports: [MESSAGE_PUBLISHER, MESSAGE_CONSUMER],
})
export class MessagingModule {}
