import { v4 as uuidv4 } from 'uuid';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';
import { ServiceOrderStatus } from '@/domain/service-orders/service-order-status.enum';
import {
  CreateServiceOrderData,
  IServiceOrderRepository,
} from '../ports/service-order.repository.interface';
import { IProcessedMessageRepository } from '../ports/processed-message.repository.interface';

export class InMemoryServiceOrderRepository implements IServiceOrderRepository {
  public store = new Map<string, ServiceOrder>();

  async create(data: CreateServiceOrderData): Promise<ServiceOrder> {
    const now = new Date();
    const order = new ServiceOrder({
      id: uuidv4(),
      status: ServiceOrderStatus.Received,
      customerDocument: data.customerDocument,
      customerEmail: data.customerEmail,
      vehiclePlate: data.vehiclePlate,
      vehicleMake: data.vehicleMake,
      vehicleModel: data.vehicleModel,
      vehicleYear: data.vehicleYear,
      items: data.items.map((i) => ({ ...i })),
      createdAt: now,
      updatedAt: now,
    });
    this.store.set(order.id, order);
    return this.clone(order);
  }

  async findById(id: string): Promise<ServiceOrder | null> {
    const found = this.store.get(id);
    return found ? this.clone(found) : null;
  }

  async save(order: ServiceOrder): Promise<ServiceOrder> {
    order.updatedAt = new Date();
    this.store.set(order.id, this.clone(order));
    return this.clone(order);
  }

  private clone(order: ServiceOrder): ServiceOrder {
    return new ServiceOrder({
      ...order,
      items: order.items.map((i) => ({ ...i })),
    });
  }
}

export class InMemoryProcessedMessageRepository implements IProcessedMessageRepository {
  public store = new Set<string>();

  async has(messageId: string): Promise<boolean> {
    return this.store.has(messageId);
  }

  async markProcessed(data: { messageId: string }): Promise<void> {
    this.store.add(data.messageId);
  }
}
