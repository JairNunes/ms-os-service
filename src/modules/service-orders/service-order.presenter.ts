import { ApiProperty } from '@nestjs/swagger';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';

export class ServiceOrderResponse {
  @ApiProperty() id: string;
  @ApiProperty() status: string;
  @ApiProperty() customerDocument: string;
  @ApiProperty() customerEmail: string;
  @ApiProperty() vehiclePlate: string;
  @ApiProperty() vehicleMake: string;
  @ApiProperty() vehicleModel: string;
  @ApiProperty() vehicleYear: number;
  @ApiProperty({ nullable: true }) quoteId: string | null;
  @ApiProperty({ nullable: true }) paymentId: string | null;
  @ApiProperty({ nullable: true }) amountCents: number | null;
  @ApiProperty({ nullable: true }) failureReason: string | null;
  @ApiProperty() items: {
    description: string;
    quantity: number;
    unitCents: number;
  }[];
  @ApiProperty() totalCents: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;

  static from(order: ServiceOrder): ServiceOrderResponse {
    return {
      id: order.id,
      status: order.status,
      customerDocument: order.customerDocument,
      customerEmail: order.customerEmail,
      vehiclePlate: order.vehiclePlate,
      vehicleMake: order.vehicleMake,
      vehicleModel: order.vehicleModel,
      vehicleYear: order.vehicleYear,
      quoteId: order.quoteId ?? null,
      paymentId: order.paymentId ?? null,
      amountCents: order.amountCents ?? null,
      failureReason: order.failureReason ?? null,
      items: order.items,
      totalCents: order.calculateTotal(),
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }
}

export class ServiceOrderStatusResponse {
  @ApiProperty() id: string;
  @ApiProperty() status: string;

  static from(order: ServiceOrder): ServiceOrderStatusResponse {
    return { id: order.id, status: order.status };
  }
}
