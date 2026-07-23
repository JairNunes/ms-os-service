import { v4 as uuidv4 } from 'uuid';
import { MessageEnvelope, MessageSource, MessageType } from './contracts';

export function buildEnvelope<T>(params: {
  type: MessageType;
  sagaId: string;
  payload: T;
  correlationId?: string;
  source?: MessageSource;
}): MessageEnvelope<T> {
  return {
    messageId: uuidv4(),
    sagaId: params.sagaId,
    correlationId: params.correlationId ?? uuidv4(),
    type: params.type,
    occurredAt: new Date().toISOString(),
    source: params.source ?? 'os-service',
    payload: params.payload,
  };
}
