import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

/**
 * Global HTTP exception filter.
 *
 * - Returns consistent JSON error responses.
 * - Logs errors with request context.
 * - NEVER exposes stack traces, database details, or internal paths in responses.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number;
    let message: string | string[];
    let errorCode: string;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const responseObj = exceptionResponse as Record<string, unknown>;
        message = (responseObj.message as string | string[]) || exception.message;
        errorCode = (responseObj.error as string) || HttpStatus[status] || 'UNKNOWN_ERROR';
      } else {
        message = exception.message;
        errorCode = HttpStatus[status] || 'UNKNOWN_ERROR';
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          status = HttpStatus.CONFLICT;
          message = 'A record with these unique details already exists';
          errorCode = 'CONFLICT';
          break;
        case 'P2003':
          status = HttpStatus.BAD_REQUEST;
          message = 'Referenced record does not exist or cannot be linked';
          errorCode = 'BAD_REQUEST';
          break;
        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          message = 'Requested record was not found';
          errorCode = 'NOT_FOUND';
          break;
        case 'P2000':
          status = HttpStatus.BAD_REQUEST;
          message = 'One or more provided values exceed the allowed length';
          errorCode = 'BAD_REQUEST';
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          message = 'Database request could not be completed';
          errorCode = 'BAD_REQUEST';
          break;
      }

      this.logger.warn(
        `Prisma error ${exception.code} on ${request.method} ${request.url}: ${exception.message}`,
      );
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      message = 'Invalid database query parameters';
      errorCode = 'BAD_REQUEST';

      this.logger.warn(
        `Prisma validation error on ${request.method} ${request.url}: ${exception.message}`,
      );
    } else {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'An unexpected error occurred';
      errorCode = 'INTERNAL_SERVER_ERROR';

      // Log the full error server-side only — never expose to client
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const errorResponse = {
      error: {
        code: errorCode,
        message: Array.isArray(message) ? message : [message],
        timestamp: new Date().toISOString(),
        path: request.url,
      },
    };

    // Log non-500 errors at warn level
    if (status < 500) {
      this.logger.warn(
        `${request.method} ${request.url} → ${status} ${errorCode}`,
      );
    }

    response.status(status).json(errorResponse);
  }
}
