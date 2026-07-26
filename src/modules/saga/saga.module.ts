import { Module } from '@nestjs/common';
import { SagaOrchestratorService } from '@/application/use-cases/saga-orchestrator.service';

@Module({
  providers: [SagaOrchestratorService],
  exports: [SagaOrchestratorService],
})
export class SagaModule {}
