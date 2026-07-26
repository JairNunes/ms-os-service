import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import {
  BusinessRuleViolationError,
  DomainError,
  NotFoundError,
  ValidationError,
} from '@/shared/errors/domain.error';

@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = HttpStatus.BAD_REQUEST;
    if (exception instanceof NotFoundError) status = HttpStatus.NOT_FOUND;
    else if (exception instanceof BusinessRuleViolationError)
      status = HttpStatus.CONFLICT;
    else if (exception instanceof ValidationError)
      status = HttpStatus.UNPROCESSABLE_ENTITY;

    res.status(status).json({
      statusCode: status,
      error: exception.name,
      message: exception.message,
    });
  }
}
