import { CreateServiceOrderUseCase } from './create-service-order.use-case';
import { StartDiagnosisUseCase } from './start-diagnosis.use-case';
import { ApproveServiceOrderUseCase } from './approve-service-order.use-case';
import { RejectServiceOrderUseCase } from './reject-service-order.use-case';
import { DeliverServiceOrderUseCase } from './deliver-service-order.use-case';
import { GetServiceOrderUseCase } from './get-service-order.use-case';
import { InMemoryServiceOrderRepository } from './test-fakes';
import { MessagePublisher } from '@/shared/messaging/message-publisher.port';
import { MessageEnvelope, Commands } from '@/shared/messaging/contracts';
import { ServiceOrderStatus } from '@/domain/service-orders/service-order-status.enum';
import {
  NotFoundError,
  ValidationError,
  BusinessRuleViolationError,
} from '@/shared/errors/domain.error';

class SpyPublisher implements MessagePublisher {
  published: MessageEnvelope<unknown>[] = [];
  async publish<T>(envelope: MessageEnvelope<T>): Promise<void> {
    this.published.push(envelope as MessageEnvelope<unknown>);
  }
  lastType() {
    return this.published[this.published.length - 1]?.type;
  }
}

const validInput = {
  customerDocument: '52998224725',
  customerEmail: 'a@b.com',
  vehicle: { plate: 'ABC1D23', make: 'VW', model: 'Gol', year: 2020 },
  items: [{ description: 'Óleo', quantity: 1, unitCents: 5000 }],
};

describe('use-cases', () => {
  let repo: InMemoryServiceOrderRepository;
  let pub: SpyPublisher;

  beforeEach(() => {
    repo = new InMemoryServiceOrderRepository();
    pub = new SpyPublisher();
  });

  describe('CreateServiceOrderUseCase', () => {
    it('creates OS Received and publishes quote.requested', async () => {
      const uc = new CreateServiceOrderUseCase(repo, pub);
      const order = await uc.execute(validInput);
      expect(order.status).toBe(ServiceOrderStatus.Received);
      expect(pub.published).toHaveLength(1);
      expect(pub.lastType()).toBe(Commands.QuoteRequested);
      expect((pub.published[0].payload as any).serviceOrderId).toBe(order.id);
    });

    it('propagates correlationId', async () => {
      const uc = new CreateServiceOrderUseCase(repo, pub);
      await uc.execute({ ...validInput, correlationId: 'corr-1' });
      expect(pub.published[0].correlationId).toBe('corr-1');
    });

    it('rejects empty items', async () => {
      const uc = new CreateServiceOrderUseCase(repo, pub);
      await expect(uc.execute({ ...validInput, items: [] })).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('StartDiagnosisUseCase', () => {
    it('moves to InDiagnosis', async () => {
      const create = new CreateServiceOrderUseCase(repo, pub);
      const order = await create.execute(validInput);
      const uc = new StartDiagnosisUseCase(repo);
      const out = await uc.execute(order.id);
      expect(out.status).toBe(ServiceOrderStatus.InDiagnosis);
    });

    it('throws NotFound for unknown id', async () => {
      const uc = new StartDiagnosisUseCase(repo);
      await expect(uc.execute('nope')).rejects.toThrow(NotFoundError);
    });
  });

  describe('ApproveServiceOrderUseCase', () => {
    it('publishes payment.requested when quote exists', async () => {
      const create = new CreateServiceOrderUseCase(repo, pub);
      const order = await create.execute(validInput);
      // simula quote gerada
      const stored = await repo.findById(order.id);
      stored!.markAwaitingApproval('q1', 12345);
      await repo.save(stored!);

      const uc = new ApproveServiceOrderUseCase(repo, pub);
      await uc.execute(order.id, 'corr-2');
      expect(pub.lastType()).toBe(Commands.PaymentRequested);
      const payload = pub.published[pub.published.length - 1].payload as any;
      expect(payload.quoteId).toBe('q1');
      expect(payload.amountCents).toBe(12345);
      expect(payload.payer.email).toBe('a@b.com');
    });

    it('fails if not awaiting approval', async () => {
      const create = new CreateServiceOrderUseCase(repo, pub);
      const order = await create.execute(validInput);
      const uc = new ApproveServiceOrderUseCase(repo, pub);
      await expect(uc.execute(order.id)).rejects.toThrow(
        BusinessRuleViolationError,
      );
    });

    it('throws NotFound', async () => {
      const uc = new ApproveServiceOrderUseCase(repo, pub);
      await expect(uc.execute('nope')).rejects.toThrow(NotFoundError);
    });
  });

  describe('RejectServiceOrderUseCase', () => {
    it('moves back to InDiagnosis', async () => {
      const create = new CreateServiceOrderUseCase(repo, pub);
      const order = await create.execute(validInput);
      const stored = await repo.findById(order.id);
      stored!.markAwaitingApproval('q1', 1);
      await repo.save(stored!);

      const uc = new RejectServiceOrderUseCase(repo);
      const out = await uc.execute(order.id);
      expect(out.status).toBe(ServiceOrderStatus.InDiagnosis);
    });

    it('throws NotFound', async () => {
      const uc = new RejectServiceOrderUseCase(repo);
      await expect(uc.execute('nope')).rejects.toThrow(NotFoundError);
    });
  });

  describe('DeliverServiceOrderUseCase', () => {
    it('delivers a finalized OS', async () => {
      const create = new CreateServiceOrderUseCase(repo, pub);
      const order = await create.execute(validInput);
      const stored = await repo.findById(order.id);
      stored!.status = ServiceOrderStatus.Finalized;
      await repo.save(stored!);

      const uc = new DeliverServiceOrderUseCase(repo);
      const out = await uc.execute(order.id);
      expect(out.status).toBe(ServiceOrderStatus.Delivered);
    });

    it('throws NotFound', async () => {
      const uc = new DeliverServiceOrderUseCase(repo);
      await expect(uc.execute('nope')).rejects.toThrow(NotFoundError);
    });
  });

  describe('GetServiceOrderUseCase', () => {
    it('returns order', async () => {
      const create = new CreateServiceOrderUseCase(repo, pub);
      const order = await create.execute(validInput);
      const uc = new GetServiceOrderUseCase(repo);
      expect((await uc.execute(order.id)).id).toBe(order.id);
    });

    it('throws NotFound', async () => {
      const uc = new GetServiceOrderUseCase(repo);
      await expect(uc.execute('nope')).rejects.toThrow(NotFoundError);
    });
  });
});
