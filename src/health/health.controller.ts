import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Health check endpoint.
 *
 * GET /api/v1/health
 *
 * Returns application status, timestamp, app name, and database connectivity.
 * Does NOT expose credentials, connection strings, or stack traces.
 */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<{
    status: string;
    timestamp: string;
    application: string;
    version: string;
    database: {
      status: string;
      type: string;
    };
  }> {
    const dbHealthy = await this.prisma.isHealthy();

    return {
      status: dbHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      application: 'WhatsLandlord API',
      version: '0.1.0',
      database: {
        status: dbHealthy ? 'connected' : 'disconnected',
        type: 'MySQL 8.0+ (InnoDB)',
      },
    };
  }
}
