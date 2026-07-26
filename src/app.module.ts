import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@/infrastructure/prisma/prisma.module';
import { MessagingModule } from '@/modules/saga/messaging.module';
import { SagaModule } from '@/modules/saga/saga.module';
import { ServiceOrderModule } from '@/modules/service-orders/service-order.module';
import { HealthModule } from '@/modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    MessagingModule,
    SagaModule,
    ServiceOrderModule,
    HealthModule,
  ],
})
export class AppModule {}
