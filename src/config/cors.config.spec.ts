import { createCorsOptions, parseCorsOrigins } from './cors.config';
import { validateConfig } from './app.config';

describe('CORS Configuration', () => {
  it('accepts a configured allowed origin', (done) => {
    const options = createCorsOptions('http://localhost:8081, http://localhost:19006', 'development');
    expect(options.credentials).toBe(true);

    const originFn = options.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;

    originFn('http://localhost:8081', (err, allow) => {
      expect(err).toBeNull();
      expect(allow).toBe(true);
      done();
    });
  });

  it('rejects an unapproved origin', (done) => {
    const options = createCorsOptions('http://localhost:8081', 'development');
    const originFn = options.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;

    originFn('https://evil.example.com', (err, allow) => {
      expect(err).toBeNull();
      expect(allow).toBe(false);
      done();
    });
  });

  it('throws when production allowlist is empty instead of enabling wildcard', () => {
    expect(() => createCorsOptions('', 'production')).toThrow(
      'CORS_ORIGINS must be explicitly configured in production.',
    );
    expect(() =>
      validateConfig({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
        JWT_ACCESS_SECRET: 'test_secret_at_least_32_characters_long_123456',
        NODE_ENV: 'production',
        CORS_ORIGINS: '',
      }),
    ).toThrow('CORS_ORIGINS must be explicitly configured when NODE_ENV=production.');
  });

  it('rejects wildcard "*" in CORS_ORIGINS and never pairs credentials with wildcard', () => {
    expect(() => parseCorsOrigins('*')).toThrow(
      'CORS_ORIGINS must not contain wildcard "*". Specify explicit origins instead.',
    );

    const devEmpty = createCorsOptions('', 'development');
    expect(devEmpty.credentials).toBe(false);
    expect(devEmpty.origin).not.toBe('*');
  });
});
