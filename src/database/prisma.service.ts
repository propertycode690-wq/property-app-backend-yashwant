import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * PrismaService wraps PrismaClient for NestJS lifecycle management.
 *
 * - Connects on module init.
 * - Disconnects gracefully on module destroy.
 * - Provides a health-check method for the /health endpoint.
 *
 * Future phases will add:
 * - Company-scoped middleware ($extends) for multi-tenant isolation.
 * - Soft-delete middleware.
 * - Audit-log middleware.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Database connection established (MySQL / InnoDB)');
    } catch (error) {
      this.logger.error('Failed to connect to MySQL database', error);
      // Don't crash the app — health endpoint will report DB as down.
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  /**
   * Checks database connectivity by running a lightweight query.
   * Returns true if reachable, false otherwise.
   * Does NOT expose connection strings or credentials.
   */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
