import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CreateServiceOrderUseCase } from '@/application/use-cases/create-service-order.use-case';
import { StartDiagnosisUseCase } from '@/application/use-cases/start-diagnosis.use-case';
import { ApproveServiceOrderUseCase } from '@/application/use-cases/approve-service-order.use-case';
import { RejectServiceOrderUseCase } from '@/application/use-cases/reject-service-order.use-case';
import { DeliverServiceOrderUseCase } from '@/application/use-cases/deliver-service-order.use-case';
import { GetServiceOrderUseCase } from '@/application/use-cases/get-service-order.use-case';
import { CreateServiceOrderDto } from './dto/create-service-order.dto';
import {
  ServiceOrderResponse,
  ServiceOrderStatusResponse,
} from './service-order.presenter';
import { CORRELATION_HEADER } from '@/shared/logging/correlation-id';

@ApiTags('service-orders')
@Controller('service-orders')
export class ServiceOrderController {
  constructor(
    private readonly createUC: CreateServiceOrderUseCase,
    private readonly startDiagnosisUC: StartDiagnosisUseCase,
    private readonly approveUC: ApproveServiceOrderUseCase,
    private readonly rejectUC: RejectServiceOrderUseCase,
    private readonly deliverUC: DeliverServiceOrderUseCase,
    private readonly getUC: GetServiceOrderUseCase,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Cria OS (Received) e inicia a saga (quote.requested)',
  })
  @ApiResponse({ status: 201, type: ServiceOrderResponse })
  async create(
    @Body() dto: CreateServiceOrderDto,
    @Headers(CORRELATION_HEADER) correlationId?: string,
  ): Promise<ServiceOrderResponse> {
    const order = await this.createUC.execute({ ...dto, correlationId });
    return ServiceOrderResponse.from(order);
  }

  @Post(':id/start-diagnosis')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move a OS para InDiagnosis' })
  @ApiParam({ name: 'id' })
  async startDiagnosis(@Param('id') id: string): Promise<ServiceOrderResponse> {
    return ServiceOrderResponse.from(await this.startDiagnosisUC.execute(id));
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cliente aprova o orçamento → publica payment.requested',
  })
  @ApiParam({ name: 'id' })
  async approve(
    @Param('id') id: string,
    @Headers(CORRELATION_HEADER) correlationId?: string,
  ): Promise<ServiceOrderResponse> {
    return ServiceOrderResponse.from(
      await this.approveUC.execute(id, correlationId),
    );
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cliente rejeita o orçamento → volta a InDiagnosis',
  })
  @ApiParam({ name: 'id' })
  async reject(@Param('id') id: string): Promise<ServiceOrderResponse> {
    return ServiceOrderResponse.from(await this.rejectUC.execute(id));
  }

  @Post(':id/deliver')
  @HttpCode(200)
  @ApiOperation({ summary: 'Entrega o veículo → OS Delivered' })
  @ApiParam({ name: 'id' })
  async deliver(@Param('id') id: string): Promise<ServiceOrderResponse> {
    return ServiceOrderResponse.from(await this.deliverUC.execute(id));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe da OS' })
  @ApiParam({ name: 'id' })
  async get(@Param('id') id: string): Promise<ServiceOrderResponse> {
    return ServiceOrderResponse.from(await this.getUC.execute(id));
  }

  @Get(':id/status')
  @ApiOperation({ summary: 'Status público da OS (estado da saga)' })
  @ApiParam({ name: 'id' })
  async status(@Param('id') id: string): Promise<ServiceOrderStatusResponse> {
    return ServiceOrderStatusResponse.from(await this.getUC.execute(id));
  }
}
