import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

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
