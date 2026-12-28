import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  getPostgresErrorCode,
  POSTGRES_ERROR_CODES,
} from '../../database/postgres-error-codes.js';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const postgresErrorCode = getPostgresErrorCode(error);

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: string[] | undefined;

    if (postgresErrorCode === POSTGRES_ERROR_CODES.UNIQUE_VIOLATION) {
      statusCode = HttpStatus.CONFLICT;
      message = 'A record with the provided unique value already exists';
    } else if (
      postgresErrorCode === POSTGRES_ERROR_CODES.FOREIGN_KEY_VIOLATION
    ) {
      statusCode = HttpStatus.CONFLICT;
      message = 'The record is referenced by other data';
    } else if (postgresErrorCode === POSTGRES_ERROR_CODES.RESTRICT_VIOLATION) {
      statusCode = HttpStatus.CONFLICT;
      message =
        'The record cannot be deleted because related data restricts it';
    } else if (postgresErrorCode === POSTGRES_ERROR_CODES.EXCLUSION_VIOLATION) {
      statusCode = HttpStatus.CONFLICT;
      message = 'This time slot is not available';
    } else if (postgresErrorCode === POSTGRES_ERROR_CODES.CHECK_VIOLATION) {
      statusCode = HttpStatus.BAD_REQUEST;
      message = 'The request violates a data constraint';
    } else if (error instanceof HttpException) {
      statusCode = error.getStatus();
      const body = error.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const responseMessage = 'message' in body ? body.message : undefined;
        if (Array.isArray(responseMessage)) {
          message = 'Validation failed';
          errors = responseMessage.map(String);
        } else if (typeof responseMessage === 'string') {
          message = responseMessage;
        }
      }

      if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
        message = 'Internal server error';
        errors = undefined;
        this.logUnexpectedError(error);
      }
    } else {
      this.logUnexpectedError(error);
    }

    response.status(statusCode).json({
      statusCode,
      message,
      ...(errors === undefined ? {} : { errors }),
      path: request.path,
      timestamp: new Date().toISOString(),
    });
  }

  private logUnexpectedError(error: unknown): void {
    this.logger.error(
      'Unhandled request exception',
      error instanceof Error ? error.stack : undefined,
    );
  }
}
