import * as assert from 'assert';
import {
  Before,
  Given,
  When,
  Then,
  setDefaultTimeout,
} from '@cucumber/cucumber';
import { InMemoryMessaging } from '@/infrastructure/messaging/in-memory-messaging';
import {
  InMemoryProcessedMessageRepository,
  InMemoryServiceOrderRepository,
} from '@/application/use-cases/test-fakes';
import { SagaOrchestratorService } from '@/application/use-cases/saga-orchestrator.service';
import { CreateServiceOrderUseCase } from '@/application/use-cases/create-service-order.use-case';
import { ApproveServiceOrderUseCase } from '@/application/use-cases/approve-service-order.use-case';
import { DeliverServiceOrderUseCase } from '@/application/use-cases/deliver-service-order.use-case';
import { buildEnvelope } from '@/shared/messaging/message.factory';
import {
  Events,
  MessageEnvelope,
  MessageType,
} from '@/shared/messaging/contracts';

setDefaultTimeout(20000);

interface World {
  bus: InMemoryMessaging;
  repo: InMemoryServiceOrderRepository;
  create: CreateServiceOrderUseCase;
  approve: ApproveServiceOrderUseCase;
  deliver: DeliverServiceOrderUseCase;
  published: MessageEnvelope<unknown>[];
  orderId: string;
}

let world: World;

Before(async () => {
  const bus = new InMemoryMessaging();
  const repo = new InMemoryServiceOrderRepository();
  const processed = new InMemoryProcessedMessageRepository();
  const saga = new SagaOrchestratorService(repo, processed, bus, bus);
  saga.register();

  const published: MessageEnvelope<unknown>[] = [];
  const originalPublish = bus.publish.bind(bus);
  bus.publish = async (env: MessageEnvelope<unknown>) => {
    published.push(env);
    return originalPublish(env);
  };

  await bus.start();
  world = {
    bus,
    repo,
    create: new CreateServiceOrderUseCase(repo, bus),
    approve: new ApproveServiceOrderUseCase(repo, bus),
    deliver: new DeliverServiceOrderUseCase(repo),
    published,
    orderId: '',
  };
});

Given('que a mensageria em memória está ativa', () => {
  assert.ok(world.bus.isStarted());
});

Given('que o orquestrador está escutando os eventos', () => {
  assert.ok(true);
});

When(
  'eu crio uma ordem de serviço para o veículo {string}',
  async (plate: string) => {
    const order = await world.create.execute({
      customerDocument: '52998224725',
      customerEmail: 'cliente@example.com',
      vehicle: { plate, make: 'VW', model: 'Gol', year: 2020 },
      items: [{ description: 'Revisão', quantity: 1, unitCents: 25000 }],
    });
    world.orderId = order.id;
    await world.bus.drain();
  },
);

When(
  'o Billing responde com {string} no valor de {int} centavos',
  async (type: string, amount: number) => {
    await world.bus.publish(
      buildEnvelope({
        type: type as MessageType,
        sagaId: world.orderId,
        source: 'billing-service',
        payload: {
          serviceOrderId: world.orderId,
          quoteId: 'quote-1',
          amountCents: amount,
        },
      }),
    );
    await world.bus.drain();
  },
);

When('o cliente aprova o orçamento', async () => {
  await world.approve.execute(world.orderId, 'corr-bdd');
  await world.bus.drain();
});

When('o Billing responde com {string}', async (type: string) => {
  const payload: Record<string, unknown> = { serviceOrderId: world.orderId };
  if (type === Events.PaymentApproved) {
    payload.paymentId = 'pay-1';
    payload.amountCents = 25000;
  }
  if (type === Events.PaymentFailed) payload.reason = 'cartão recusado';
  await world.bus.publish(
    buildEnvelope({
      type: type as MessageType,
      sagaId: world.orderId,
      source: 'billing-service',
      payload,
    }),
  );
  await world.bus.drain();
});

When('o Execution responde com {string}', async (type: string) => {
  await world.bus.publish(
    buildEnvelope({
      type: type as MessageType,
      sagaId: world.orderId,
      source: 'execution-service',
      payload: { serviceOrderId: world.orderId },
    }),
  );
  await world.bus.drain();
});

When('o cliente retira o veículo', async () => {
  await world.deliver.execute(world.orderId);
  await world.bus.drain();
});

Then('a ordem deve estar no status {string}', async (status: string) => {
  const order = await world.repo.findById(world.orderId);
  assert.strictEqual(order?.status, status);
});

Then('um comando {string} deve ter sido publicado', (type: string) => {
  assert.ok(
    world.published.some((m) => m.type === type),
    `esperava comando ${type}; publicados: ${world.published
      .map((m) => m.type)
      .join(', ')}`,
  );
});

Then(
  'um comando de compensação {string} deve ter sido publicado',
  (type: string) => {
    assert.ok(
      world.published.some((m) => m.type === type),
      `esperava compensação ${type}; publicados: ${world.published
        .map((m) => m.type)
        .join(', ')}`,
    );
  },
);
