import { Module } from '@nestjs/common';
import { ServiceOrderController } from './service-order.controller';
import { CreateServiceOrderUseCase } from '@/application/use-cases/create-service-order.use-case';
import { StartDiagnosisUseCase } from '@/application/use-cases/start-diagnosis.use-case';
import { ApproveServiceOrderUseCase } from '@/application/use-cases/approve-service-order.use-case';
import { RejectServiceOrderUseCase } from '@/application/use-cases/reject-service-order.use-case';
import { DeliverServiceOrderUseCase } from '@/application/use-cases/deliver-service-order.use-case';
import { GetServiceOrderUseCase } from '@/application/use-cases/get-service-order.use-case';

@Module({
  controllers: [ServiceOrderController],
  providers: [
    CreateServiceOrderUseCase,
    StartDiagnosisUseCase,
    ApproveServiceOrderUseCase,
    RejectServiceOrderUseCase,
    DeliverServiceOrderUseCase,
    GetServiceOrderUseCase,
  ],
})
export class ServiceOrderModule {}
