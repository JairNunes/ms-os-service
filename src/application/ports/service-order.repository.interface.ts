import { ServiceOrder } from '@/domain/service-orders/service-order.entity';

export interface CreateServiceOrderData {
  customerDocument: string;
  customerEmail: string;
  vehiclePlate: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;
  items: { description: string; quantity: number; unitCents: number }[];
}

export interface IServiceOrderRepository {
  create(data: CreateServiceOrderData): Promise<ServiceOrder>;
  findById(id: string): Promise<ServiceOrder | null>;
  save(order: ServiceOrder): Promise<ServiceOrder>;
}
