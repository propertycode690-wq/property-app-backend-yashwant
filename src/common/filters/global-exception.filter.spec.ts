import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let mockJson: jest.Mock;
  let mockStatus: jest.Mock;
  let mockHost: ArgumentsHost;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
    mockJson = jest.fn();
    mockStatus = jest.fn().mockReturnValue({ json: mockJson });
    mockHost = {
      switchToHttp: (): { getResponse: () => { status: jest.Mock }; getRequest: () => { method: string; url: string } } => ({
        getResponse: (): { status: jest.Mock } => ({ status: mockStatus }),
        getRequest: (): { method: string; url: string } => ({ method: 'GET', url: '/api/v1/test' }),
      }),
    } as unknown as ArgumentsHost;

    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('formats known HttpException responses consistently', () => {
    const exception = new BadRequestException('Validation failed');

    filter.catch(exception, mockHost);

    expect(mockStatus).toHaveBeenCalledWith(400);
    expect(mockJson).toHaveBeenCalledWith({
      error: {
        code: 'Bad Request',
        message: ['Validation failed'],
        timestamp: expect.any(String),
        path: '/api/v1/test',
      },
    });
  });

  it('returns a safe 500 response for unexpected errors without exposing stack traces', () => {
    const sensitiveError = new Error('ECONNREFUSED mysql://root:secret@localhost:3306');

    filter.catch(sensitiveError, mockHost);

    expect(mockStatus).toHaveBeenCalledWith(500);
    const payload = mockJson.mock.calls[0][0];
    expect(payload).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: ['An unexpected error occurred'],
        timestamp: expect.any(String),
        path: '/api/v1/test',
      },
    });
    expect(JSON.stringify(payload)).not.toContain('secret');
    expect(JSON.stringify(payload)).not.toContain('ECONNREFUSED');
    expect(payload.error).not.toHaveProperty('stack');
  });
});
