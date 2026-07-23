import { MessageEnvelope, MessageType } from './contracts';

export interface MessagePublisher {
  publish<T>(envelope: MessageEnvelope<T>): Promise<void>;
}

export type MessageHandler = (
  envelope: MessageEnvelope<unknown>,
) => Promise<void>;

export interface MessageConsumer {
  subscribe(type: MessageType, handler: MessageHandler): void;
  start(): Promise<void>;
  stop(): Promise<void>;
}
