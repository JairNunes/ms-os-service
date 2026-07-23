// Fonte da verdade dos tipos de mensagem: os três serviços mantêm uma cópia
// idêntica deste arquivo — alterou aqui, replica nos outros dois.

export type MessageSource =
  'os-service' | 'billing-service' | 'execution-service';

export interface MessageEnvelope<T = unknown> {
  messageId: string;
  sagaId: string;
  correlationId: string;
  type: MessageType;
  occurredAt: string;
  source: MessageSource;
  payload: T;
}

export const Commands = {
  QuoteRequested: 'billing.quote.requested',
  PaymentRequested: 'billing.payment.requested',
  ExecutionStartRequested: 'execution.start.requested',
  QuoteCancelledRequested: 'billing.quote.cancelled.requested',
  PaymentRefundRequested: 'billing.payment.refund.requested',
  ExecutionCancelRequested: 'execution.cancel.requested',
} as const;

export const Events = {
  QuoteGenerated: 'billing.quote.generated',
  QuoteFailed: 'billing.quote.failed',
  PaymentApproved: 'billing.payment.approved',
  PaymentFailed: 'billing.payment.failed',
  PaymentRefunded: 'billing.payment.refunded',
  ExecutionStarted: 'execution.started',
  ExecutionCompleted: 'execution.completed',
  ExecutionFailed: 'execution.failed',
} as const;

export type CommandType = (typeof Commands)[keyof typeof Commands];
export type EventType = (typeof Events)[keyof typeof Events];
export type MessageType = CommandType | EventType;

export interface QuoteItem {
  description: string;
  quantity: number;
  unitCents: number;
}

export interface QuoteRequestedPayload {
  serviceOrderId: string;
  items: QuoteItem[];
}

export interface PaymentRequestedPayload {
  serviceOrderId: string;
  quoteId: string;
  amountCents: number;
  payer: { email: string; document: string };
}

export interface ExecutionStartRequestedPayload {
  serviceOrderId: string;
  items: { description: string }[];
}

export interface QuoteCancelledRequestedPayload {
  serviceOrderId: string;
  quoteId: string;
}

export interface PaymentRefundRequestedPayload {
  serviceOrderId: string;
  paymentId: string;
}

export interface ExecutionCancelRequestedPayload {
  serviceOrderId: string;
}

export interface QuoteGeneratedPayload {
  serviceOrderId: string;
  quoteId: string;
  amountCents: number;
}

export interface QuoteFailedPayload {
  serviceOrderId: string;
  reason: string;
}

export interface PaymentApprovedPayload {
  serviceOrderId: string;
  paymentId: string;
  amountCents: number;
}

export interface PaymentFailedPayload {
  serviceOrderId: string;
  reason: string;
}

export interface PaymentRefundedPayload {
  serviceOrderId: string;
  paymentId: string;
}

export interface ExecutionStartedPayload {
  serviceOrderId: string;
}

export interface ExecutionCompletedPayload {
  serviceOrderId: string;
}

export interface ExecutionFailedPayload {
  serviceOrderId: string;
  reason: string;
}
