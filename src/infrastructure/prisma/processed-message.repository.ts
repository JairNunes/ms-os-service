import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { IProcessedMessageRepository } from '@/application/ports/processed-message.repository.interface';

@Injectable()
export class ProcessedMessageRepository implements IProcessedMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async has(messageId: string): Promise<boolean> {
    const found = await this.prisma.processedMessage.findUnique({
      where: { messageId },
    });
    return !!found;
  }

  async markProcessed(data: {
    messageId: string;
    type: string;
    sagaId: string;
  }): Promise<void> {
    await this.prisma.processedMessage.create({ data });
  }
}
