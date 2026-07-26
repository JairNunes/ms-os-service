import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './shared/http/domain-exception.filter';
import { CORRELATION_HEADER } from './shared/logging/correlation-id';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new DomainExceptionFilter());

  const swagger = new DocumentBuilder()
    .setTitle('OS Service — Fase 4 (orquestrador do Saga)')
    .setDescription(
      'Microsserviço dono da Ordem de Serviço e ORQUESTRADOR do Saga da oficina. ' +
        `Correlation ID propagado via header \`${CORRELATION_HEADER}\`.`,
    )
    .setVersion('1.0')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swagger));

  const port = Number(process.env.PORT) || 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`OS Service listening on http://0.0.0.0:${port}`);
}

bootstrap();
