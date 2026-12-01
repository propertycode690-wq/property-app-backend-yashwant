import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/**
 * Parses and validates a comma-separated CORS_ORIGINS string into normalized origins.
 * Rejects wildcard ('*') and non-HTTP(S) URLs.
 */
export function parseCorsOrigins(rawOrigins?: string): string[] {
  if (!rawOrigins) {
    return [];
  }

  const origins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error(
        'CORS_ORIGINS must not contain wildcard "*". Specify explicit origins instead.',
      );
    }

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin URL: "${origin}"`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`CORS origin must use http or https protocol: "${origin}"`);
    }
  }

  return origins.map((origin) => new URL(origin).origin);
}

/**
 * Builds strict CORS options from environment configuration.
 * - Never uses wildcard '*' with credentials: true.
 * - Requires explicit allowlist in production.
 * - Denies any unapproved browser Origin; allows non-browser requests (no Origin header).
 */
export function createCorsOptions(rawOrigins: string | undefined, nodeEnv: string): CorsOptions {
  const allowedOrigins = parseCorsOrigins(rawOrigins);

  if (nodeEnv === 'production' && allowedOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must be explicitly configured in production.');
  }

  return {
    origin: (
      requestOrigin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ): void => {
      // Allow non-browser clients (native mobile apps, curl, health probes) with no Origin header
      if (!requestOrigin) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(requestOrigin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: allowedOrigins.length > 0,
  };
}
