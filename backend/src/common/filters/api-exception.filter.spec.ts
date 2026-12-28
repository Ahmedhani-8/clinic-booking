import { ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter.js';
import { POSTGRES_ERROR_CODES } from '../../database/postgres-error-codes.js';

const createHost = () => {
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const request = { path: '/api/test-resource/1' };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, request, response };
};

describe('ApiExceptionFilter PostgreSQL errors', () => {
  it.each([
    [
      POSTGRES_ERROR_CODES.UNIQUE_VIOLATION,
      HttpStatus.CONFLICT,
      'A record with the provided unique value already exists',
    ],
    [
      POSTGRES_ERROR_CODES.FOREIGN_KEY_VIOLATION,
      HttpStatus.CONFLICT,
      'The record is referenced by other data',
    ],
    [
      POSTGRES_ERROR_CODES.RESTRICT_VIOLATION,
      HttpStatus.CONFLICT,
      'The record cannot be deleted because related data restricts it',
    ],
    [
      POSTGRES_ERROR_CODES.EXCLUSION_VIOLATION,
      HttpStatus.CONFLICT,
      'This time slot is not available',
    ],
    [
      POSTGRES_ERROR_CODES.CHECK_VIOLATION,
      HttpStatus.BAD_REQUEST,
      'The request violates a data constraint',
    ],
  ])('maps SQLSTATE %s to a safe HTTP response', (code, status, message) => {
    const filter = new ApiExceptionFilter();
    const { host, request, response } = createHost();
    const error = Object.assign(
      new Error('sensitive SQL and constraint data'),
      {
        driverError: {
          code,
          constraint: 'private_constraint',
          table: 'private_table',
          detail: 'private row detail',
        },
      },
    );

    filter.catch(error, host);

    expect(response.status).toHaveBeenCalledWith(status);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: status,
      message,
      path: request.path,
      timestamp: expect.any(String),
    });
    const body = JSON.stringify(response.json.mock.calls[0][0]);
    expect(body).not.toContain('sensitive SQL');
    expect(body).not.toContain('private_constraint');
    expect(body).not.toContain('private_table');
    expect(body).not.toContain('private row detail');
  });

  it('reads SQLSTATE directly from the QueryFailedError when needed', () => {
    const filter = new ApiExceptionFilter();
    const { host, response } = createHost();
    const error = Object.assign(new Error('restrict violation'), {
      code: POSTGRES_ERROR_CODES.RESTRICT_VIOLATION,
    });

    filter.catch(error, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'The record cannot be deleted because related data restricts it',
      }),
    );
  });

  it('returns a generic 500 and logs unknown database errors', () => {
    const logger = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const filter = new ApiExceptionFilter();
    const { host, request, response } = createHost();
    const error = Object.assign(new Error('sensitive database failure'), {
      code: 'XX000',
      detail: 'sensitive detail',
    });

    filter.catch(error, host);

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    expect(response.json).toHaveBeenCalledWith({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      path: request.path,
      timestamp: expect.any(String),
    });
    expect(JSON.stringify(response.json.mock.calls[0][0])).not.toContain(
      'sensitive',
    );
    expect(logger).toHaveBeenCalled();
    logger.mockRestore();
  });
});
