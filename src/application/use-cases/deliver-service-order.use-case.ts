import { Inject, Injectable } from '@nestjs/common';
import { IServiceOrderRepository } from '../ports/service-order.repository.interface';
import { IServiceOrderRepository as ServiceOrderToken } from '../ports/tokens';
import { NotFoundError } from '@/shared/errors/domain.error';
import { ServiceOrder } from '@/domain/service-orders/service-order.entity';

@Injectable()
export class DeliverServiceOrderUseCase {
  constructor(
    @Inject(ServiceOrderToken)
    private readonly repo: IServiceOrderRepository,
  ) {}

  async execute(id: string): Promise<ServiceOrder> {
    const order = await this.repo.findById(id);
    if (!order) throw new NotFoundError(`Service order ${id} not found`);
    order.deliver();
    return this.repo.save(order);
  }
}
