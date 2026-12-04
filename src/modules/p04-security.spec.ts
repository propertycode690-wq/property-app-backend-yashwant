jest.mock('../common/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: class MockJwtAuthGuard {},
}));

import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../common/guards/roles.guard';
import { MaintenanceController } from './maintenance/maintenance.controller';
import { MaintenanceService } from './maintenance/maintenance.service';
import { BillingController } from './billing/billing.controller';
import { TenantsController } from './tenants/tenants.controller';
import { UsersService } from './users/users.service';

describe('P0.4 Security Remediation — COLLECTION Removal & STAFF Maintenance Scoping', () => {
  const createMockContext = (
    handler: (...args: any[]) => any,
    controllerClass: any,
    user: { id?: string; role: string; companyId?: string | null },
  ): ExecutionContext =>
    ({
      getHandler: () => handler,
      getClass: () => controllerClass,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  describe('MaintenanceService.findAll() & MaintenanceController — STAFF scoping', () => {
    const createMockPrisma = () =>
      ({
        maintenanceRequest: {
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue(null),
        },
      }) as any;

    it('scopes MaintenanceService.findAll() to assignedUserId for STAFF', async () => {
      const prisma = createMockPrisma();
      const service = new MaintenanceService(prisma);
      const controller = new MaintenanceController(service);

      await controller.findAll(undefined, {
        id: 'staff-1',
        role: 'STAFF',
        companyId: 'comp-a',
      });

      expect(prisma.maintenanceRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            property: { companyId: 'comp-a' },
            workOrders: { some: { assignedUserId: 'staff-1' } },
          },
        }),
      );
    });

    it('preserves SUPER_ADMIN, PROPERTY_MANAGER, OWNER, and TENANT scoping in MaintenanceService.findAll()', async () => {
      const prisma = createMockPrisma();
      const service = new MaintenanceService(prisma);

      await service.findAll('comp-a');
      expect(prisma.maintenanceRequest.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: { property: { companyId: 'comp-a' } } }),
      );

      await service.findAll('comp-a', undefined, 'mgr-1');
      expect(prisma.maintenanceRequest.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { property: { companyId: 'comp-a', managerId: 'mgr-1' } },
        }),
      );

      await service.findAll('comp-a', undefined, undefined, 'owner-1');
      expect(prisma.maintenanceRequest.findMany).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          where: { property: { companyId: 'comp-a', ownerId: 'owner-1' } },
        }),
      );

      await service.findAll('comp-a', 'tenant-usr-1');
      expect(prisma.maintenanceRequest.findMany).toHaveBeenNthCalledWith(
        4,
        expect.objectContaining({
          where: {
            property: { companyId: 'comp-a' },
            tenant: { userId: 'tenant-usr-1' },
          },
        }),
      );
    });
  });

  describe('COLLECTION Role Removal — Guards & User Creation', () => {
    it('blocks legacy COLLECTION role across BillingController and TenantsController', () => {
      const guard = new RolesGuard(new Reflector());

      const billingInvoicesCtx = createMockContext(
        BillingController.prototype.findAllInvoices,
        BillingController,
        { id: 'u1', role: 'COLLECTION', companyId: 'comp-a' },
      );
      expect(() => guard.canActivate(billingInvoicesCtx)).toThrow(ForbiddenException);

      const billingCreatePaymentCtx = createMockContext(
        BillingController.prototype.recordPayment,
        BillingController,
        { id: 'u1', role: 'COLLECTION', companyId: 'comp-a' },
      );
      expect(() => guard.canActivate(billingCreatePaymentCtx)).toThrow(ForbiddenException);

      const tenantsListCtx = createMockContext(
        TenantsController.prototype.findAll,
        TenantsController,
        { id: 'u1', role: 'COLLECTION', companyId: 'comp-a' },
      );
      expect(() => guard.canActivate(tenantsListCtx)).toThrow(ForbiddenException);
    });

    it('preserves remaining 6 roles across core endpoints', () => {
      const guard = new RolesGuard(new Reflector());

      expect(
        guard.canActivate(
          createMockContext(BillingController.prototype.createInvoice, BillingController, {
            role: 'PROPERTY_MANAGER',
          }),
        ),
      ).toBe(true);
      expect(() =>
        guard.canActivate(
          createMockContext(BillingController.prototype.createInvoice, BillingController, {
            role: 'ADMIN',
          }),
        ),
      ).toThrow(ForbiddenException);
      expect(
        guard.canActivate(
          createMockContext(BillingController.prototype.findAllInvoices, BillingController, {
            role: 'OWNER',
          }),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(
          createMockContext(BillingController.prototype.findAllInvoices, BillingController, {
            role: 'TENANT',
          }),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(
          createMockContext(MaintenanceController.prototype.findAll, MaintenanceController, {
            role: 'STAFF',
          }),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(
          createMockContext(BillingController.prototype.getSuperAdminSummary, BillingController, {
            role: 'SUPER_ADMIN',
          }),
        ),
      ).toBe(true);
    });

    it('rejects COLLECTION and ADMIN role assignment when creating a user in UsersService', async () => {
      const prisma = {
        user: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(async ({ data }) => ({
            id: 'usr-new',
            ...data,
          })),
        },
        tenant: {
          create: jest.fn(),
        },
      } as any;
      const usersService = new UsersService(prisma);

      await expect(
        usersService.createForCompany(
          'comp-a',
          {
            fullName: 'Test User',
            email: 'testuser@example.com',
            role: 'COLLECTION',
          },
          'OWNER',
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        usersService.createForCompany(
          'comp-a',
          {
            fullName: 'Test Admin',
            email: 'testadmin@example.com',
            role: 'ADMIN',
          },
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });
});
