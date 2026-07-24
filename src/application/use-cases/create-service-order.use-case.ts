import { Inject, Injectable, Logger } from '@nestjs/common';
import { IServiceOrderRepository } from '../ports/service-order.repository.interface';
import {
  IServiceOrderRepository as ServiceOrderToken,
  MESSAGE_PUBLISHER,
} from '../ports/tokens';
import { MessagePublisher } from '@/shared/messaging/message-publisher.port';
import { buildEnvelope } from '@/shared/messaging/message.factory';
import { Commands, QuoteRequestedPayload } from '@/shared/messaging/contracts';
import { ValidationError } from '@/shared/errors/domain.error';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';

export interface CreateServiceOrderInput {
  customerDocument: string;
  customerEmail: string;
  vehicle: { plate: string; make: string; model: string; year: number };
  items: { description: string; quantity: number; unitCents: number }[];
  correlationId?: string;
}

@Injectable()
export class CreateServiceOrderUseCase {
  private readonly logger = new Logger(CreateServiceOrderUseCase.name);

  constructor(
    @Inject(ServiceOrderToken)
    private readonly repo: IServiceOrderRepository,
    @Inject(MESSAGE_PUBLISHER)
    private readonly publisher: MessagePublisher,
  ) {}

  async execute(input: CreateServiceOrderInput): Promise<ServiceOrder> {
    if (!input.items || input.items.length === 0) {
      throw new ValidationError('A service order needs at least one item');
    }

    const order = await this.repo.create({
      customerDocument: input.customerDocument,
      customerEmail: input.customerEmail,
      vehiclePlate: input.vehicle.plate,
      vehicleMake: input.vehicle.make,
      vehicleModel: input.vehicle.model,
      vehicleYear: input.vehicle.year,
      items: input.items,
    });

    const envelope = buildEnvelope<QuoteRequestedPayload>({
      type: Commands.QuoteRequested,
      sagaId: order.id,
      correlationId: input.correlationId,
      payload: {
        serviceOrderId: order.id,
        items: order.items.map((i) => ({
          description: i.description,
          quantity: i.quantity,
          unitCents: i.unitCents,
        })),
      },
    });
    await this.publisher.publish(envelope);
    this.logger.log(
      `saga started sagaId=${order.id} → ${Commands.QuoteRequested}`,
    );

    return order;
  }
}
