import { SetMetadata } from '@nestjs/common';

/**
 * Roles decorator — PLACEHOLDER for Phase 2.
 *
 * Usage: @Roles('SUPER_ADMIN', 'OWNER', 'PROPERTY_MANAGER')
 *
 * Sets metadata consumed by RolesGuard to restrict endpoint access.
 *
 * Active roles:
 * - SUPER_ADMIN
 * - OWNER
 * - PROPERTY_MANAGER
 * - STAFF
 * - TENANT
 */
export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]): ReturnType<typeof SetMetadata> =>
  SetMetadata(ROLES_KEY, roles);
