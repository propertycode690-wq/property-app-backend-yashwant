import { registerAs } from '@nestjs/config';
import { parseCorsOrigins } from './cors.config';

// ---------------------------------------------------------------------------
// Typed application configuration loaded from environment variables.
// ---------------------------------------------------------------------------
export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  name: process.env.APP_NAME || 'WhatsLandlord',
  port: parseInt(process.env.APP_PORT || '3000', 10),

  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    username: process.env.DB_USERNAME || '',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'whatslandlord_dev',
    url: process.env.DATABASE_URL || '',
  },

  cors: {
    origins: parseCorsOrigins(process.env.CORS_ORIGINS),
  },

  jwt: {
    secret: process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || '',
    expiresIn: process.env.JWT_ACCESS_EXPIRATION || '7d',
  },
}));

const INSECURE_PLACEHOLDER_SECRETS = new Set([
  'whatslandlord_dev_jwt_secret_key_2026_super_secure',
  'your_jwt_access_secret_here',
  'changeme',
  'secret',
]);

// ---------------------------------------------------------------------------
// Environment validation — runs at startup; throws on missing required vars.
// ---------------------------------------------------------------------------
export function validateConfig(config: Record<string, unknown>): Record<string, unknown> {
  const required: string[] = ['DATABASE_URL'];

  const missing = required.filter((key) => !config[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        `Copy .env.example to .env and configure these values.`,
    );
  }

  const jwtSecret = String(config.JWT_ACCESS_SECRET || config.JWT_SECRET || '').trim();
  if (!jwtSecret) {
    throw new Error(
      'Missing required environment variable: JWT_ACCESS_SECRET (or JWT_SECRET). ' +
        'Generate a strong random secret (minimum 32 characters).',
    );
  }
  if (jwtSecret.length < 32 || INSECURE_PLACEHOLDER_SECRETS.has(jwtSecret)) {
    throw new Error(
      'JWT_ACCESS_SECRET is too weak or uses an insecure placeholder value. ' +
        'Provide a strong random secret of at least 32 characters.',
    );
  }

  const port = Number(config.APP_PORT || 3000);
  if (isNaN(port) || port < 1 || port > 65535) {
    throw new Error(`APP_PORT must be a valid port number (1-65535). Received: ${config.APP_PORT}`);
  }

  const nodeEnv = String(config.NODE_ENV || 'development');
  const rawCors = typeof config.CORS_ORIGINS === 'string' ? config.CORS_ORIGINS : '';
  const parsedOrigins = parseCorsOrigins(rawCors);

  if (nodeEnv === 'production' && parsedOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must be explicitly configured when NODE_ENV=production.');
  }

  return config;
}
