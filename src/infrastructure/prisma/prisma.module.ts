import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { ServiceOrderRepository } from './service-order.repository';
import { ProcessedMessageRepository } from './processed-message.repository';
import {
  IServiceOrderRepository,
  IProcessedMessageRepository,
} from '@/application/ports/tokens';

@Global()
@Module({
  providers: [
    PrismaService,
    { provide: IServiceOrderRepository, useClass: ServiceOrderRepository },
    {
      provide: IProcessedMessageRepository,
      useClass: ProcessedMessageRepository,
    },
  ],
  exports: [
    PrismaService,
    IServiceOrderRepository,
    IProcessedMessageRepository,
  ],
})
export class PrismaModule {}
