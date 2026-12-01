import { SetMetadata } from '@nestjs/common';

/**
 * Roles decorator — PLACEHOLDER for Phase 2.
 *
 * Usage: @Roles('PROPERTY_MANAGER', 'COMPANY_ADMIN')
 *
 * Sets metadata consumed by RolesGuard to restrict endpoint access.
 *
 * Valid roles (from architecture blueprint):
 * - SUPER_ADMIN
 * - COMPANY_ADMIN
 * - PROPERTY_MANAGER
 * - OWNER
 * - TENANT
 * - STAFF
 * - COLLECTION_MANAGER
 */
export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]): ReturnType<typeof SetMetadata> =>
  SetMetadata(ROLES_KEY, roles);
