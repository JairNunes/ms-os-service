import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';
import { ServiceOrderStatus } from '@/domain/service-orders/service-order-status.enum';
import {
  CreateServiceOrderData,
  IServiceOrderRepository,
} from '@/application/ports/service-order.repository.interface';

type PrismaServiceOrder = {
  id: string;
  status: string;
  customerDocument: string;
  customerEmail: string;
  vehiclePlate: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;
  quoteId: string | null;
  paymentId: string | null;
  amountCents: number | null;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  diagnosisStartedAt: Date | null;
  executionStartedAt: Date | null;
  finalizedAt: Date | null;
  deliveredAt: Date | null;
  items: {
    description: string;
    quantity: number;
    unitCents: number;
  }[];
};

@Injectable()
export class ServiceOrderRepository implements IServiceOrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  private toDomain(row: PrismaServiceOrder): ServiceOrder {
    return new ServiceOrder({
      id: row.id,
      status: row.status as ServiceOrderStatus,
      customerDocument: row.customerDocument,
      customerEmail: row.customerEmail,
      vehiclePlate: row.vehiclePlate,
      vehicleMake: row.vehicleMake,
      vehicleModel: row.vehicleModel,
      vehicleYear: row.vehicleYear,
      quoteId: row.quoteId,
      paymentId: row.paymentId,
      amountCents: row.amountCents,
      failureReason: row.failureReason,
      items: row.items.map((i) => ({
        description: i.description,
        quantity: i.quantity,
        unitCents: i.unitCents,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      diagnosisStartedAt: row.diagnosisStartedAt,
      executionStartedAt: row.executionStartedAt,
      finalizedAt: row.finalizedAt,
      deliveredAt: row.deliveredAt,
    });
  }

  async create(data: CreateServiceOrderData): Promise<ServiceOrder> {
    const row = await this.prisma.serviceOrder.create({
      data: {
        status: ServiceOrderStatus.Received,
        customerDocument: data.customerDocument,
        customerEmail: data.customerEmail,
        vehiclePlate: data.vehiclePlate,
        vehicleMake: data.vehicleMake,
        vehicleModel: data.vehicleModel,
        vehicleYear: data.vehicleYear,
        items: {
          create: data.items.map((i) => ({
            description: i.description,
            quantity: i.quantity,
            unitCents: i.unitCents,
          })),
        },
      },
      include: { items: true },
    });
    return this.toDomain(row as unknown as PrismaServiceOrder);
  }

  async findById(id: string): Promise<ServiceOrder | null> {
    const row = await this.prisma.serviceOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    return row ? this.toDomain(row as unknown as PrismaServiceOrder) : null;
  }

  async save(order: ServiceOrder): Promise<ServiceOrder> {
    const row = await this.prisma.serviceOrder.update({
      where: { id: order.id },
      data: {
        status: order.status,
        quoteId: order.quoteId ?? null,
        paymentId: order.paymentId ?? null,
        amountCents: order.amountCents ?? null,
        failureReason: order.failureReason ?? null,
        diagnosisStartedAt: order.diagnosisStartedAt ?? null,
        executionStartedAt: order.executionStartedAt ?? null,
        finalizedAt: order.finalizedAt ?? null,
        deliveredAt: order.deliveredAt ?? null,
      },
      include: { items: true },
    });
    return this.toDomain(row as unknown as PrismaServiceOrder);
  }
}
