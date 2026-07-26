import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorResult,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Health check (DB + memory)' })
  @HealthCheck()
  async check() {
    return this.health.check([
      () => this.dbCheck(),
      () => this.memory.checkHeap('memory_heap', 400 * 1024 * 1024),
    ]);
  }

  private async dbCheck(): Promise<HealthIndicatorResult> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { database: { status: 'up' } };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown';
      return { database: { status: 'down', message } };
    }
  }
}
