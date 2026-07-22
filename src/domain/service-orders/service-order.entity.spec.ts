import { ServiceOrder } from './service-order.entity';
import { ServiceOrderStatus } from './service-order-status.enum';
import { BusinessRuleViolationError } from '@/shared/errors/domain.error';

function makeOrder(overrides: Partial<ServiceOrder> = {}): ServiceOrder {
  return new ServiceOrder({
    id: 'os-1',
    status: ServiceOrderStatus.Received,
    customerDocument: '52998224725',
    customerEmail: 'a@b.com',
    vehiclePlate: 'ABC1D23',
    vehicleMake: 'VW',
    vehicleModel: 'Gol',
    vehicleYear: 2020,
    items: [{ description: 'Óleo', quantity: 2, unitCents: 5000 }],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

describe('ServiceOrder entity', () => {
  it('defaults items to [] when not provided', () => {
    const o = new ServiceOrder({ id: 'x' });
    expect(o.items).toEqual([]);
  });

  it('calculateTotal sums items', () => {
    expect(makeOrder().calculateTotal()).toBe(10000);
  });

  describe('REST transitions', () => {
    it('startDiagnosis from Received', () => {
      const o = makeOrder();
      o.startDiagnosis();
      expect(o.status).toBe(ServiceOrderStatus.InDiagnosis);
      expect(o.diagnosisStartedAt).toBeInstanceOf(Date);
    });

    it('startDiagnosis fails when not Received', () => {
      const o = makeOrder({ status: ServiceOrderStatus.Finalized });
      expect(() => o.startDiagnosis()).toThrow(BusinessRuleViolationError);
    });

    it('approve requires AwaitingApproval + quote', () => {
      const o = makeOrder({
        status: ServiceOrderStatus.AwaitingApproval,
        quoteId: 'q1',
      });
      expect(() => o.approve()).not.toThrow();
    });

    it('approve fails without quote', () => {
      const o = makeOrder({ status: ServiceOrderStatus.AwaitingApproval });
      expect(() => o.approve()).toThrow(BusinessRuleViolationError);
    });

    it('approve fails from wrong status', () => {
      const o = makeOrder({
        status: ServiceOrderStatus.Received,
        quoteId: 'q1',
      });
      expect(() => o.approve()).toThrow(BusinessRuleViolationError);
    });

    it('reject moves back to InDiagnosis', () => {
      const o = makeOrder({
        status: ServiceOrderStatus.AwaitingApproval,
        quoteId: 'q1',
      });
      o.reject();
      expect(o.status).toBe(ServiceOrderStatus.InDiagnosis);
    });

    it('reject fails from wrong status', () => {
      const o = makeOrder();
      expect(() => o.reject()).toThrow(BusinessRuleViolationError);
    });

    it('deliver from Finalized', () => {
      const o = makeOrder({ status: ServiceOrderStatus.Finalized });
      o.deliver();
      expect(o.status).toBe(ServiceOrderStatus.Delivered);
      expect(o.deliveredAt).toBeInstanceOf(Date);
    });

    it('deliver fails from wrong status', () => {
      const o = makeOrder();
      expect(() => o.deliver()).toThrow(BusinessRuleViolationError);
    });
  });

  describe('saga transitions', () => {
    it('markAwaitingApproval stores quote + amount', () => {
      const o = makeOrder();
      o.markAwaitingApproval('q1', 9999);
      expect(o.status).toBe(ServiceOrderStatus.AwaitingApproval);
      expect(o.quoteId).toBe('q1');
      expect(o.amountCents).toBe(9999);
    });

    it('markAwaitingApproval works from InDiagnosis', () => {
      const o = makeOrder({ status: ServiceOrderStatus.InDiagnosis });
      o.markAwaitingApproval('q1', 100);
      expect(o.status).toBe(ServiceOrderStatus.AwaitingApproval);
    });

    it('markAwaitingApproval fails from InExecution', () => {
      const o = makeOrder({ status: ServiceOrderStatus.InExecution });
      expect(() => o.markAwaitingApproval('q', 1)).toThrow(
        BusinessRuleViolationError,
      );
    });

    it('startExecution from AwaitingApproval', () => {
      const o = makeOrder({
        status: ServiceOrderStatus.AwaitingApproval,
        quoteId: 'q1',
      });
      o.startExecution('pay-1');
      expect(o.status).toBe(ServiceOrderStatus.InExecution);
      expect(o.paymentId).toBe('pay-1');
      expect(o.executionStartedAt).toBeInstanceOf(Date);
    });

    it('startExecution fails from wrong status', () => {
      const o = makeOrder();
      expect(() => o.startExecution('p')).toThrow(BusinessRuleViolationError);
    });

    it('markExecutionStarted sets timestamp once (idempotent)', () => {
      const o = makeOrder({ status: ServiceOrderStatus.InExecution });
      o.markExecutionStarted();
      const first = o.executionStartedAt;
      o.markExecutionStarted();
      expect(o.executionStartedAt).toBe(first);
    });

    it('finalize from InExecution', () => {
      const o = makeOrder({ status: ServiceOrderStatus.InExecution });
      o.finalize();
      expect(o.status).toBe(ServiceOrderStatus.Finalized);
      expect(o.finalizedAt).toBeInstanceOf(Date);
    });

    it('finalize fails from wrong status', () => {
      const o = makeOrder();
      expect(() => o.finalize()).toThrow(BusinessRuleViolationError);
    });

    it('revertToAwaitingApproval clears payment', () => {
      const o = makeOrder({
        status: ServiceOrderStatus.InExecution,
        quoteId: 'q1',
        paymentId: 'p1',
      });
      o.revertToAwaitingApproval('card declined');
      expect(o.status).toBe(ServiceOrderStatus.AwaitingApproval);
      expect(o.paymentId).toBeNull();
      expect(o.failureReason).toBe('card declined');
    });

    it('revertToAwaitingApproval fails from wrong status', () => {
      const o = makeOrder({ status: ServiceOrderStatus.Received });
      expect(() => o.revertToAwaitingApproval('x')).toThrow(
        BusinessRuleViolationError,
      );
    });

    it('fail sets Failed from any status', () => {
      const o = makeOrder({ status: ServiceOrderStatus.InExecution });
      o.fail('boom');
      expect(o.status).toBe(ServiceOrderStatus.Failed);
      expect(o.failureReason).toBe('boom');
    });
  });
});
