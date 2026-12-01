import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
  HttpException,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';

/**
 * LoggingInterceptor — structured request/response logging.
 *
 * Logs: method, URL, status code, and response time.
 * Does NOT log request bodies, authorization headers, cookies, or credentials.
 * Does NOT duplicate exception stack logs (handled by GlobalExceptionFilter).
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const { method, url } = request;
    const startTime = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const responseTime = Date.now() - startTime;
          this.logger.log(`${method} ${url} ${response.statusCode} — ${responseTime}ms`);
        },
        error: (err: unknown) => {
          const responseTime = Date.now() - startTime;
          const status = err instanceof HttpException ? err.getStatus() : 500;
          this.logger.log(`${method} ${url} ${status} — ${responseTime}ms`);
        },
      }),
    );
  }
}
