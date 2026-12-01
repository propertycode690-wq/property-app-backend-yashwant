import { BadRequestException, CallHandler, ExecutionContext, Logger } from '@nestjs/common';
import { of, throwError, lastValueFrom } from 'rxjs';
import { LoggingInterceptor } from './logging.interceptor';

describe('LoggingInterceptor', () => {
  let interceptor: LoggingInterceptor;
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    interceptor = new LoggingInterceptor();
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function createContext(statusCode = 200): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          url: '/api/v1/health',
          headers: {
            authorization: 'Bearer super-secret-jwt-token',
            cookie: 'refresh_token=super-secret-cookie',
          },
          body: {
            password: 'super-secret-password',
            refreshToken: 'super-secret-refresh',
          },
        }),
        getResponse: () => ({ statusCode }),
      }),
    } as unknown as ExecutionContext;
  }

  it('logs method, url, status, and duration on successful requests without sensitive data', async () => {
    const next: CallHandler = { handle: () => of({ ok: true }) };

    await lastValueFrom(interceptor.intercept(createContext(200), next));

    expect(logSpy).toHaveBeenCalledTimes(1);
    const logMessage = logSpy.mock.calls[0][0] as string;
    expect(logMessage).toMatch(/^POST \/api\/v1\/health 200 — \d+ms$/);
    expect(logMessage).not.toContain('super-secret');
    expect(logMessage).not.toContain('Bearer');
    expect(logMessage).not.toContain('password');
  });

  it('logs method, url, and status on errors without leaking sensitive data or stack traces', async () => {
    const next: CallHandler = {
      handle: () => throwError(() => new BadRequestException('Invalid payload')),
    };

    await expect(lastValueFrom(interceptor.intercept(createContext(400), next))).rejects.toThrow(
      BadRequestException,
    );

    expect(logSpy).toHaveBeenCalledTimes(1);
    const logMessage = logSpy.mock.calls[0][0] as string;
    expect(logMessage).toMatch(/^POST \/api\/v1\/health 400 — \d+ms$/);
    expect(logMessage).not.toContain('super-secret');
  });
});
