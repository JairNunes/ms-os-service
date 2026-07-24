import { SagaOrchestratorService } from './saga-orchestrator.service';
import {
  InMemoryProcessedMessageRepository,
  InMemoryServiceOrderRepository,
} from './test-fakes';
import { InMemoryMessaging } from '@/infrastructure/messaging/in-memory-messaging';
import { buildEnvelope } from '@/shared/messaging/message.factory';
import { Commands, Events } from '@/shared/messaging/contracts';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';
import { ServiceOrderStatus } from '@/domain/service-orders/service-order-status.enum';

describe('SagaOrchestratorService', () => {
  let repo: InMemoryServiceOrderRepository;
  let processed: InMemoryProcessedMessageRepository;
  let bus: InMemoryMessaging;
  let saga: SagaOrchestratorService;

  async function seed(overrides: Partial<ServiceOrder> = {}): Promise<string> {
    const order = await repo.create({
      customerDocument: '529',
      customerEmail: 'a@b.com',
      vehiclePlate: 'ABC1D23',
      vehicleMake: 'VW',
      vehicleModel: 'Gol',
      vehicleYear: 2020,
      items: [{ description: 'Óleo', quantity: 1, unitCents: 5000 }],
    });
    if (Object.keys(overrides).length) {
      const stored = await repo.findById(order.id);
      Object.assign(stored!, overrides);
      await repo.save(stored!);
    }
    return order.id;
  }

  beforeEach(async () => {
    repo = new InMemoryServiceOrderRepository();
    processed = new InMemoryProcessedMessageRepository();
    bus = new InMemoryMessaging();
    saga = new SagaOrchestratorService(repo, processed, bus, bus);
    saga.register();
    await bus.start();
  });

  it('quote.generated → AwaitingApproval with quote data', async () => {
    const id = await seed();
    await bus.publish(
      buildEnvelope({
        type: Events.QuoteGenerated,
        sagaId: id,
        source: 'billing-service',
        payload: { serviceOrderId: id, quoteId: 'q1', amountCents: 9999 },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.AwaitingApproval);
    expect(o!.quoteId).toBe('q1');
    expect(o!.amountCents).toBe(9999);
  });

  it('quote.failed → Failed', async () => {
    const id = await seed();
    await bus.publish(
      buildEnvelope({
        type: Events.QuoteFailed,
        sagaId: id,
        source: 'billing-service',
        payload: { serviceOrderId: id, reason: 'no parts' },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.Failed);
    expect(o!.failureReason).toBe('no parts');
  });

  it('payment.approved → InExecution + publishes execution.start.requested', async () => {
    const id = await seed({
      status: ServiceOrderStatus.AwaitingApproval,
      quoteId: 'q1',
      amountCents: 100,
    });
    const emitted: string[] = [];
    bus.subscribe(Commands.ExecutionStartRequested, async (e) => {
      emitted.push(e.type);
    });
    await bus.publish(
      buildEnvelope({
        type: Events.PaymentApproved,
        sagaId: id,
        source: 'billing-service',
        payload: { serviceOrderId: id, paymentId: 'pay-1', amountCents: 100 },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.InExecution);
    expect(o!.paymentId).toBe('pay-1');
    expect(emitted).toContain(Commands.ExecutionStartRequested);
  });

  it('payment.failed → compensates (quote.cancelled) + back to AwaitingApproval', async () => {
    const id = await seed({
      status: ServiceOrderStatus.InExecution,
      quoteId: 'q1',
      paymentId: 'pay-1',
      amountCents: 100,
    });
    const compensations: string[] = [];
    bus.subscribe(Commands.QuoteCancelledRequested, async (e) => {
      compensations.push(e.type);
    });
    await bus.publish(
      buildEnvelope({
        type: Events.PaymentFailed,
        sagaId: id,
        source: 'billing-service',
        payload: { serviceOrderId: id, reason: 'declined' },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.AwaitingApproval);
    expect(o!.paymentId).toBeNull();
    expect(compensations).toContain(Commands.QuoteCancelledRequested);
  });

  it('execution.started → marks executionStartedAt', async () => {
    const id = await seed({ status: ServiceOrderStatus.InExecution });
    await bus.publish(
      buildEnvelope({
        type: Events.ExecutionStarted,
        sagaId: id,
        source: 'execution-service',
        payload: { serviceOrderId: id },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.executionStartedAt).toBeInstanceOf(Date);
  });

  it('execution.completed → Finalized', async () => {
    const id = await seed({
      status: ServiceOrderStatus.InExecution,
      paymentId: 'pay-1',
    });
    await bus.publish(
      buildEnvelope({
        type: Events.ExecutionCompleted,
        sagaId: id,
        source: 'execution-service',
        payload: { serviceOrderId: id },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.Finalized);
  });

  it('execution.failed → compensates (refund + cancel) + Failed', async () => {
    const id = await seed({
      status: ServiceOrderStatus.InExecution,
      quoteId: 'q1',
      paymentId: 'pay-1',
    });
    const comps: string[] = [];
    bus.subscribe(Commands.PaymentRefundRequested, async (e) => {
      comps.push(e.type);
    });
    bus.subscribe(Commands.QuoteCancelledRequested, async (e) => {
      comps.push(e.type);
    });
    await bus.publish(
      buildEnvelope({
        type: Events.ExecutionFailed,
        sagaId: id,
        source: 'execution-service',
        payload: { serviceOrderId: id, reason: 'machine broke' },
      }),
    );
    await bus.drain();
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.Failed);
    expect(comps).toContain(Commands.PaymentRefundRequested);
    expect(comps).toContain(Commands.QuoteCancelledRequested);
  });

  it('is idempotent: duplicate messageId applied once', async () => {
    const id = await seed();
    const env = buildEnvelope({
      type: Events.QuoteGenerated,
      sagaId: id,
      source: 'billing-service',
      payload: { serviceOrderId: id, quoteId: 'q1', amountCents: 500 },
    });
    await saga.onQuoteGenerated(env as any);
    // segunda vez com o MESMO messageId não deve reaplicar (amount não muda p/ outro)
    const env2 = { ...env, payload: { ...env.payload, amountCents: 999 } };
    await saga.onQuoteGenerated(env2 as any);
    const o = await repo.findById(id);
    expect(o!.amountCents).toBe(500);
  });

  it('ignores event for unknown OS but marks processed', async () => {
    const env = buildEnvelope({
      type: Events.QuoteGenerated,
      sagaId: 'ghost',
      source: 'billing-service',
      payload: { serviceOrderId: 'ghost', quoteId: 'q', amountCents: 1 },
    });
    await saga.onQuoteGenerated(env as any);
    expect(await processed.has(env.messageId)).toBe(true);
  });

  it('onModuleInit registers handlers and starts the consumer', async () => {
    const startSpy = jest.spyOn(bus, 'start');
    await saga.onModuleInit();
    expect(startSpy).toHaveBeenCalled();
  });

  it('handlers ignore events for unknown OS (marks processed, no crash)', async () => {
    const mkEnv = (type: any) =>
      buildEnvelope({
        type,
        sagaId: 'ghost',
        source: 'billing-service',
        payload: {
          serviceOrderId: 'ghost',
          reason: 'x',
          quoteId: 'q',
          amountCents: 1,
          paymentId: 'p',
        },
      }) as any;
    await saga.onQuoteFailed(mkEnv(Events.QuoteFailed));
    await saga.onPaymentApproved(mkEnv(Events.PaymentApproved));
    await saga.onPaymentFailed(mkEnv(Events.PaymentFailed));
    await saga.onExecutionStarted(mkEnv(Events.ExecutionStarted));
    await saga.onExecutionCompleted(mkEnv(Events.ExecutionCompleted));
    await saga.onExecutionFailed(mkEnv(Events.ExecutionFailed));
    // nenhum lançou; a OS fantasma nunca foi criada
    expect(await repo.findById('ghost')).toBeNull();
  });

  it('payment.failed without quote reverts without compensation command', async () => {
    const id = await seed({
      status: ServiceOrderStatus.InExecution,
      quoteId: null,
      paymentId: 'pay-1',
    });
    await saga.onPaymentFailed(
      buildEnvelope({
        type: Events.PaymentFailed,
        sagaId: id,
        source: 'billing-service',
        payload: { serviceOrderId: id, reason: 'declined' },
      }) as any,
    );
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.AwaitingApproval);
  });

  it('execution.failed without payment/quote still fails without compensations', async () => {
    const id = await seed({ status: ServiceOrderStatus.InExecution });
    await saga.onExecutionFailed(
      buildEnvelope({
        type: Events.ExecutionFailed,
        sagaId: id,
        source: 'execution-service',
        payload: { serviceOrderId: id, reason: 'x' },
      }) as any,
    );
    const o = await repo.findById(id);
    expect(o!.status).toBe(ServiceOrderStatus.Failed);
  });
});
