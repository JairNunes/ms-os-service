import { BusinessRuleViolationError } from '@/shared/errors/domain.error';
import { ServiceOrderStatus } from './service-order-status.enum';

export interface ServiceOrderItem {
  description: string;
  quantity: number;
  unitCents: number;
}

export class ServiceOrder {
  id: string;
  status: ServiceOrderStatus;

  customerDocument: string;
  customerEmail: string;

  vehiclePlate: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;

  quoteId?: string | null;
  paymentId?: string | null;
  amountCents?: number | null;
  failureReason?: string | null;

  items: ServiceOrderItem[];

  createdAt: Date;
  updatedAt: Date;
  diagnosisStartedAt?: Date | null;
  executionStartedAt?: Date | null;
  finalizedAt?: Date | null;
  deliveredAt?: Date | null;

  constructor(data: Partial<ServiceOrder>) {
    Object.assign(this, data);
    if (!this.items) {
      this.items = [];
    }
  }

  private ensure(condition: boolean, message: string): void {
    if (!condition) {
      throw new BusinessRuleViolationError(
        `${message}. Current status: ${this.status}`,
      );
    }
  }

  startDiagnosis(): void {
    this.ensure(
      this.status === ServiceOrderStatus.Received,
      'Cannot start diagnosis',
    );
    this.status = ServiceOrderStatus.InDiagnosis;
    this.diagnosisStartedAt = new Date();
  }

  approve(): void {
    this.ensure(
      this.status === ServiceOrderStatus.AwaitingApproval,
      'Cannot approve',
    );
    this.ensure(!!this.quoteId, 'Cannot approve without a quote');
  }

  reject(): void {
    this.ensure(
      this.status === ServiceOrderStatus.AwaitingApproval,
      'Cannot reject',
    );
    this.status = ServiceOrderStatus.InDiagnosis;
  }

  deliver(): void {
    this.ensure(this.status === ServiceOrderStatus.Finalized, 'Cannot deliver');
    this.status = ServiceOrderStatus.Delivered;
    this.deliveredAt = new Date();
  }

  markAwaitingApproval(quoteId: string, amountCents: number): void {
    this.ensure(
      this.status === ServiceOrderStatus.Received ||
        this.status === ServiceOrderStatus.InDiagnosis,
      'Cannot move to AwaitingApproval',
    );
    this.quoteId = quoteId;
    this.amountCents = amountCents;
    this.status = ServiceOrderStatus.AwaitingApproval;
  }

  startExecution(paymentId: string): void {
    this.ensure(
      this.status === ServiceOrderStatus.AwaitingApproval,
      'Cannot start execution',
    );
    this.paymentId = paymentId;
    this.status = ServiceOrderStatus.InExecution;
    this.executionStartedAt = new Date();
  }

  markExecutionStarted(): void {
    if (!this.executionStartedAt) {
      this.executionStartedAt = new Date();
    }
  }

  finalize(): void {
    this.ensure(
      this.status === ServiceOrderStatus.InExecution,
      'Cannot finalize',
    );
    this.status = ServiceOrderStatus.Finalized;
    this.finalizedAt = new Date();
  }

  revertToAwaitingApproval(reason: string): void {
    this.ensure(
      this.status === ServiceOrderStatus.InExecution ||
        this.status === ServiceOrderStatus.AwaitingApproval,
      'Cannot revert to AwaitingApproval',
    );
    this.paymentId = null;
    this.failureReason = reason;
    this.status = ServiceOrderStatus.AwaitingApproval;
  }

  fail(reason: string): void {
    this.failureReason = reason;
    this.status = ServiceOrderStatus.Failed;
  }

  calculateTotal(): number {
    return this.items.reduce(
      (sum, item) => sum + item.quantity * item.unitCents,
      0,
    );
  }
}
