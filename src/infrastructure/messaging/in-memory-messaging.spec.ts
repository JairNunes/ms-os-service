import { InMemoryMessaging } from './in-memory-messaging';
import { buildEnvelope } from '@/shared/messaging/message.factory';
import { Events } from '@/shared/messaging/contracts';

describe('InMemoryMessaging', () => {
  let bus: InMemoryMessaging;
  beforeEach(() => {
    bus = new InMemoryMessaging();
  });

  it('start/stop toggles started flag', async () => {
    expect(bus.isStarted()).toBe(false);
    await bus.start();
    expect(bus.isStarted()).toBe(true);
    await bus.stop();
    expect(bus.isStarted()).toBe(false);
  });

  it('delivers to subscribed handlers on drain', async () => {
    const received: string[] = [];
    bus.subscribe(Events.QuoteGenerated, async (e) => {
      received.push(e.sagaId);
    });
    await bus.publish(
      buildEnvelope({
        type: Events.QuoteGenerated,
        sagaId: 'os-1',
        payload: { serviceOrderId: 'os-1', quoteId: 'q', amountCents: 1 },
      }),
    );
    await bus.drain();
    expect(received).toEqual(['os-1']);
  });

  it('supports multiple handlers for the same type', async () => {
    let count = 0;
    bus.subscribe(Events.QuoteGenerated, async () => {
      count++;
    });
    bus.subscribe(Events.QuoteGenerated, async () => {
      count++;
    });
    await bus.publish(
      buildEnvelope({
        type: Events.QuoteGenerated,
        sagaId: 'x',
        payload: { serviceOrderId: 'x', quoteId: 'q', amountCents: 1 },
      }),
    );
    await bus.drain();
    expect(count).toBe(2);
  });

  it('publish with no subscribers is a no-op', async () => {
    await bus.publish(
      buildEnvelope({
        type: Events.PaymentApproved,
        sagaId: 'x',
        payload: { serviceOrderId: 'x', paymentId: 'p', amountCents: 1 },
      }),
    );
    await expect(bus.drain()).resolves.toBeUndefined();
  });

  it('swallows handler errors without breaking drain', async () => {
    bus.subscribe(Events.QuoteFailed, async () => {
      throw new Error('boom');
    });
    await bus.publish(
      buildEnvelope({
        type: Events.QuoteFailed,
        sagaId: 'x',
        payload: { serviceOrderId: 'x', reason: 'r' },
      }),
    );
    await expect(bus.drain()).resolves.toBeUndefined();
  });
});
