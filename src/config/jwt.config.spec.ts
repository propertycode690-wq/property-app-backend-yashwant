import { appConfig, validateConfig } from './app.config';

describe('JWT Configuration Security', () => {
  const originalSecret = process.env.JWT_ACCESS_SECRET;
  const originalFallbackSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalSecret;

    if (originalFallbackSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalFallbackSecret;
  });

  it('rejects missing JWT secret at startup', () => {
    expect(() =>
      validateConfig({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
      }),
    ).toThrow('Missing required environment variable: JWT_ACCESS_SECRET');
  });

  it('rejects weak or known insecure placeholder JWT secrets', () => {
    expect(() =>
      validateConfig({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
        JWT_ACCESS_SECRET: 'whatslandlord_dev_jwt_secret_key_2026_super_secure',
      }),
    ).toThrow('JWT_ACCESS_SECRET is too weak or uses an insecure placeholder value');

    expect(() =>
      validateConfig({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
        JWT_ACCESS_SECRET: 'short_secret',
      }),
    ).toThrow('JWT_ACCESS_SECRET is too weak or uses an insecure placeholder value');
  });

  it('accepts a strong 32+ character JWT secret and has no hardcoded fallback', () => {
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.JWT_SECRET;
    expect(appConfig().jwt.secret).toBe('');

    const strongSecret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4';
    process.env.JWT_ACCESS_SECRET = strongSecret;
    expect(appConfig().jwt.secret).toBe(strongSecret);

    expect(() =>
      validateConfig({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
        JWT_ACCESS_SECRET: strongSecret,
      }),
    ).not.toThrow();
  });
});
