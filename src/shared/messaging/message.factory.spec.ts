import { buildEnvelope } from './message.factory';
import { Commands } from './contracts';

describe('buildEnvelope', () => {
  it('fills infra fields with defaults', () => {
    const env = buildEnvelope({
      type: Commands.QuoteRequested,
      sagaId: 'os-1',
      payload: { serviceOrderId: 'os-1', items: [] },
    });
    expect(env.messageId).toMatch(/[0-9a-f-]{36}/);
    expect(env.correlationId).toMatch(/[0-9a-f-]{36}/);
    expect(env.source).toBe('os-service');
    expect(env.sagaId).toBe('os-1');
    expect(env.type).toBe(Commands.QuoteRequested);
    expect(new Date(env.occurredAt).toString()).not.toBe('Invalid Date');
  });

  it('honors provided correlationId and source', () => {
    const env = buildEnvelope({
      type: Commands.QuoteRequested,
      sagaId: 'os-1',
      payload: { serviceOrderId: 'os-1', items: [] },
      correlationId: 'corr-9',
      source: 'billing-service',
    });
    expect(env.correlationId).toBe('corr-9');
    expect(env.source).toBe('billing-service');
  });
});
