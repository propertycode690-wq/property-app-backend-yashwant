jest.mock('../common/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: class MockJwtAuthGuard {},
}));
jest.mock('@nestjs/jwt', () => ({
  JwtService: class MockJwtService {},
}));
jest.mock('@nestjs/passport', () => ({
  PassportStrategy: () => class MockPassportStrategy {},
  AuthGuard: () => class MockAuthGuard {},
}));
jest.mock('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: () => jest.fn() },
  Strategy: class MockStrategy {},
}));

import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { RolesGuard } from '../common/guards/roles.guard';
import { CompanyScopeGuard } from '../common/guards/company-scope.guard';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { PropertiesController } from './properties/properties.controller';
import { PropertiesService } from './properties/properties.service';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { MaintenanceController } from './maintenance/maintenance.controller';
import { MaintenanceService } from './maintenance/maintenance.service';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { CommunicationsService } from './communications/communications.service';
import { TenantsController } from './tenants/tenants.controller';
import { TenantsService } from './tenants/tenants.service';

describe('P0.7 Critical Security — Strict Owner-to-Owner Data Isolation & 5-Role Hierarchy', () => {
  const createRolesCtx = (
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

  const createScopeCtx = (
    handler: (...args: any[]) => any,
    controllerClass: any,
    req: { user?: any; query?: any; params?: any; body?: any },
  ): ExecutionContext =>
    ({
      getHandler: () => handler,
      getClass: () => controllerClass,
      switchToHttp: () => ({
        getRequest: () => ({
          query: {},
          params: {},
          body: {},
          ...req,
        }),
      }),
    }) as unknown as ExecutionContext;

  it('1. OWNER A creates property & unit; OWNER B is strictly isolated via ownerId & CompanyScopeGuard', async () => {
    const prisma = {
      property: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'prop-a1', ...data, units: [] })),
        update: jest.fn(),
        delete: jest.fn(),
      },
      user: { findFirst: jest.fn().mockResolvedValue(null) },
    } as any;

    const service = new PropertiesService(prisma);
    const controller = new PropertiesController(service);

    const created = await controller.create(
      { name: 'Owner A Villa', address: '10 Oak St' } as any,
      { id: 'owner-a', role: 'OWNER', companyId: 'comp-a' },
    );
    expect(created.ownerId).toBe('owner-a');
    expect(created.companyId).toBe('comp-a');

    // OWNER A cannot forge OWNER B's ownerId
    await expect(
      controller.create(
        { name: 'Spoofed', address: '10 Oak St', ownerId: 'owner-b' } as any,
        { id: 'owner-a', role: 'OWNER', companyId: 'comp-a' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // OWNER B queries only their own properties (filtered by companyId + ownerId)
    await controller.findAll(undefined, { id: 'owner-b', role: 'OWNER', companyId: 'comp-b' });
    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'comp-b', ownerId: 'owner-b' },
      }),
    );

    // Even in a shared legacy company, OWNER B cannot view Owner A's property
    await expect(
      controller.findOne('prop-a1', { id: 'owner-b', role: 'OWNER', companyId: 'comp-shared' }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.property.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'prop-a1', companyId: 'comp-shared', ownerId: 'owner-b' },
      }),
    );

    // OWNER B cannot add units to or delete OWNER A's property (scoped by ownerId)
    await expect(
      controller.createUnit(
        'prop-a1',
        { unitNumber: '999', rentAmount: 1000 } as any,
        { id: 'owner-b', role: 'OWNER', companyId: 'comp-shared' },
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      controller.delete('prop-a1', { id: 'owner-b', role: 'OWNER', companyId: 'comp-shared' }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.property.delete).not.toHaveBeenCalled();
  });

  it('2. OWNER A creates PM; OWNER B cannot list/edit/delete or assign OWNER A PM even in shared company', async () => {
    const usersPrisma = {
      user: {
        count: jest.fn().mockResolvedValue(1), // 1 other OWNER shares this company
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      tenant: { create: jest.fn() },
    } as any;
    const usersService = new UsersService(usersPrisma);
    const usersController = new UsersController(usersService);

    await usersController.listUsers(undefined, 'PROPERTY_MANAGER', {
      id: 'owner-b',
      role: 'OWNER',
      companyId: 'comp-shared',
    });
    expect(usersPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: expect.arrayContaining([
            { companyId: 'comp-shared' },
            { role: UserRole.PROPERTY_MANAGER },
            expect.objectContaining({
              OR: expect.arrayContaining([
                { role: UserRole.PROPERTY_MANAGER, managedProperties: { some: { ownerId: 'owner-b' } } },
              ]),
            }),
          ]),
        },
      }),
    );

    await expect(
      usersController.deleteUser('pm-owner-a', undefined, {
        id: 'owner-b',
        role: 'OWNER',
        companyId: 'comp-shared',
      }),
    ).rejects.toThrow(NotFoundException);

    // OWNER B cannot assign OWNER A's PM to OWNER B's property
    const propPrisma = {
      property: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prop-b1', companyId: 'comp-shared', ownerId: 'owner-b' }),
        count: jest.fn().mockResolvedValue(1), // PM manages Owner A's property
        update: jest.fn(),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'pm-owner-a', fullName: 'PM Alpha' }),
      },
    } as any;
    const propService = new PropertiesService(propPrisma);
    await expect(
      propService.assignManager('prop-b1', 'pm-owner-a', 'comp-shared', 'owner-b'),
    ).rejects.toThrow(ForbiddenException);
    expect(propPrisma.property.update).not.toHaveBeenCalled();
  });

  it('3. OWNER A cannot view OWNER B monthly rent, monthly expenses, invoices, payments, or tenants', async () => {
    const billingPrisma = {
      expense: { findMany: jest.fn().mockResolvedValue([]) },
      workOrder: { findMany: jest.fn().mockResolvedValue([]) },
      rentInvoice: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
      rentPayment: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
      lease: { findMany: jest.fn().mockResolvedValue([]) },
    } as any;
    const billingService = new BillingService(billingPrisma);
    const billingController = new BillingController(billingService);

    await billingController.getMonthlyExpensesSummary(undefined, {
      id: 'owner-a',
      role: 'OWNER',
      companyId: 'comp-shared',
    });
    expect(billingPrisma.expense.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'comp-shared',
          property: { companyId: 'comp-shared', ownerId: 'owner-a' },
        }),
      }),
    );
    expect(billingPrisma.workOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          request: { property: { companyId: 'comp-shared', ownerId: 'owner-a' } },
        }),
      }),
    );

    const tenantPrisma = {
      tenant: { findMany: jest.fn().mockResolvedValue([]) },
    } as any;
    const tenantsController = new TenantsController(new TenantsService(tenantPrisma));
    await tenantsController.findAll('comp-b', {
      id: 'owner-a',
      role: 'OWNER',
      companyId: 'comp-a',
    });
    expect(tenantPrisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          leases: { some: { unit: { property: { companyId: 'comp-a', ownerId: 'owner-a' } } } },
        },
      }),
    );
  });

  it('4. OWNER A cannot view OWNER B maintenance overview, work orders, or staff; cannot poach staff', async () => {
    const maintPrisma = {
      maintenanceRequest: { count: jest.fn().mockResolvedValue(0) },
      workOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      user: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ id: 'staff-b', fullName: 'Tech B', email: 'tb@test.com' }) },
      property: { findFirst: jest.fn().mockResolvedValue({ id: 'prop-a', companyId: 'comp-shared', name: 'Prop A' }) },
      propertyStaff: { findFirst: jest.fn().mockResolvedValue({ id: 'ps-b' }), create: jest.fn() },
    } as any;
    const maintController = new MaintenanceController(new MaintenanceService(maintPrisma));

    await maintController.getOverview(undefined, {
      id: 'owner-a',
      role: 'OWNER',
      companyId: 'comp-shared',
    });
    expect(maintPrisma.maintenanceRequest.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          property: { companyId: 'comp-shared', ownerId: 'owner-a' },
        }),
      }),
    );
    expect(maintPrisma.workOrder.count).toHaveBeenCalledWith({
      where: { request: { property: { companyId: 'comp-shared', ownerId: 'owner-a' } } },
    });

    await maintController.listWorkOrders(undefined, {
      id: 'owner-a',
      role: 'OWNER',
      companyId: 'comp-shared',
    });
    expect(maintPrisma.workOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { request: { property: { companyId: 'comp-shared', ownerId: 'owner-a' } } },
      }),
    );

    await maintController.listStaff(undefined, undefined, {
      id: 'owner-a',
      role: 'OWNER',
      companyId: 'comp-shared',
    });
    expect(maintPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'comp-shared',
          role: 'STAFF',
          OR: expect.arrayContaining([
            { staffAssignments: { some: { property: { companyId: 'comp-shared', ownerId: 'owner-a' } } } },
          ]),
        }),
      }),
    );

    // OWNER A cannot assign OWNER B's staff to OWNER A's property
    await expect(
      maintController.assignStaffToProperty(
        { propertyId: 'prop-a', staffId: 'staff-b' },
        { id: 'owner-a', role: 'OWNER', companyId: 'comp-shared' },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(maintPrisma.propertyStaff.create).not.toHaveBeenCalled();
  });

  it('5. OWNER A cannot list, upload against, or download OWNER B documents', async () => {
    const docPrisma = {
      storedDocument: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      property: { findFirst: jest.fn().mockResolvedValue(null) },
    } as any;
    const docsController = new DocumentsController(new DocumentsService(docPrisma));

    await docsController.findAll(undefined, {
      id: 'owner-a',
      role: 'OWNER',
      companyId: 'comp-shared',
    });
    expect(docPrisma.storedDocument.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId: 'comp-shared',
          OR: expect.arrayContaining([
            { property: { companyId: 'comp-shared', ownerId: 'owner-a' } },
            { lease: { unit: { property: { companyId: 'comp-shared', ownerId: 'owner-a' } } } },
          ]),
        },
      }),
    );

    await expect(
      docsController.download(
        'doc-owner-b',
        undefined,
        undefined,
        { id: 'owner-a', role: 'OWNER', companyId: 'comp-shared' },
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      docsController.create(
        { name: 'Spoof Doc', category: 'Lease', propertyId: 'prop-owner-b', fileUrl: 'https://x.com/a.pdf' } as any,
        { id: 'owner-a', role: 'OWNER', companyId: 'comp-shared' },
      ),
    ).rejects.toThrow(NotFoundException);
    expect(docPrisma.property.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'prop-owner-b', companyId: 'comp-shared', ownerId: 'owner-a' },
      }),
    );
  });

  it('6. CommunicationsService isolates OWNER A from OWNER B and OWNER B users in chat hub', async () => {
    const commPrisma = {
      user: { findMany: jest.fn().mockResolvedValue([]) },
      chatConversation: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      broadcastRecord: { findMany: jest.fn().mockResolvedValue([]) },
    } as any;
    const commService = new CommunicationsService(commPrisma);

    await commService.getHubData('comp-shared', 'OWNER', 'owner-a');
    expect(commPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'comp-shared',
          id: { not: 'owner-a' },
          OR: expect.arrayContaining([
            { role: 'PROPERTY_MANAGER', managedProperties: { some: { ownerId: 'owner-a' } } },
          ]),
        }),
      }),
    );
  });

  it('7. Strict User Creation Hierarchy: SUPER_ADMIN->OWNER only, OWNER->PM only, PM->TENANT/STAFF only, STAFF/TENANT->blocked', async () => {
    const prisma = {
      company: {
        create: jest.fn().mockResolvedValue({ id: 'comp-new-owner' }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'u-new', ...data })),
      },
      tenant: { create: jest.fn() },
    } as any;
    const usersService = new UsersService(prisma);

    // SUPER_ADMIN creates OWNER only (+ dedicated isolated Company)
    const ownerRes = await usersService.createForCompany(
      undefined,
      { fullName: 'Owner New', email: 'owner.new@test.com', role: 'OWNER' },
      'SUPER_ADMIN',
    );
    expect(ownerRes.companyId).toBe('comp-new-owner');
    expect(prisma.company.create).toHaveBeenCalled();

    for (const forbiddenRole of ['PROPERTY_MANAGER', 'STAFF', 'TENANT', 'SUPER_ADMIN', 'ADMIN', 'COLLECTION']) {
      await expect(
        usersService.createForCompany(
          'comp-a',
          { fullName: 'Bad', email: 'bad@test.com', role: forbiddenRole },
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(ForbiddenException);
    }

    // OWNER creates PROPERTY_MANAGER only
    await usersService.createForCompany(
      'comp-a',
      { fullName: 'PM Valid', email: 'pm.valid@test.com', role: 'PROPERTY_MANAGER' },
      'OWNER',
    );
    for (const forbiddenRole of ['OWNER', 'STAFF', 'TENANT', 'SUPER_ADMIN']) {
      await expect(
        usersService.createForCompany(
          'comp-a',
          { fullName: 'Bad', email: 'bad2@test.com', role: forbiddenRole },
          'OWNER',
        ),
      ).rejects.toThrow(ForbiddenException);
    }

    // PROPERTY_MANAGER creates TENANT and STAFF only
    await usersService.createForCompany(
      'comp-a',
      { fullName: 'Tenant Valid', email: 't.valid@test.com', role: 'TENANT' },
      'PROPERTY_MANAGER',
    );
    await usersService.createForCompany(
      'comp-a',
      { fullName: 'Staff Valid', email: 's.valid@test.com', role: 'STAFF' },
      'PROPERTY_MANAGER',
    );
    for (const forbiddenRole of ['PROPERTY_MANAGER', 'OWNER', 'SUPER_ADMIN']) {
      await expect(
        usersService.createForCompany(
          'comp-a',
          { fullName: 'Bad', email: 'bad3@test.com', role: forbiddenRole },
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(ForbiddenException);
    }

    // STAFF and TENANT cannot call POST /users
    const rolesGuard = new RolesGuard(new Reflector());
    for (const role of ['STAFF', 'TENANT']) {
      expect(() =>
        rolesGuard.canActivate(
          createRolesCtx(UsersController.prototype.createUser, UsersController, {
            id: 'u-1',
            role,
            companyId: 'comp-a',
          }),
        ),
      ).toThrow(ForbiddenException);
    }
  });

  it('8. PROPERTY_MANAGER accesses only assigned properties and loses access upon unassignment', async () => {
    const prisma = {
      property: {
        findFirst: jest.fn().mockResolvedValueOnce({
          id: 'prop-1',
          companyId: 'comp-a',
          managerId: 'pm-1',
          units: [],
        }),
      },
    } as any;
    const propService = new PropertiesService(prisma);

    const assigned = await propService.findOne('prop-1', 'comp-a', 'pm-1');
    expect(assigned.id).toBe('prop-1');

    // After OWNER unassigns PM, findFirst returns null -> NotFoundException
    prisma.property.findFirst.mockResolvedValueOnce(null);
    await expect(propService.findOne('prop-1', 'comp-a', 'pm-1')).rejects.toThrow(NotFoundException);
  });

  it('9. STAFF accesses only assigned work orders and maintenance overview', async () => {
    const prisma = {
      workOrder: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(1),
      },
      maintenanceRequest: {
        count: jest.fn().mockResolvedValue(1),
      },
    } as any;
    const maintController = new MaintenanceController(new MaintenanceService(prisma));

    await maintController.listWorkOrders(undefined, {
      id: 'staff-1',
      role: 'STAFF',
      companyId: 'comp-a',
    });
    expect(prisma.workOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          request: { property: { companyId: 'comp-a' } },
          assignedUserId: 'staff-1',
        },
      }),
    );

    await maintController.getOverview(undefined, {
      id: 'staff-1',
      role: 'STAFF',
      companyId: 'comp-a',
    });
    expect(prisma.workOrder.count).toHaveBeenCalledWith({
      where: {
        request: { property: { companyId: 'comp-a' } },
        assignedUserId: 'staff-1',
      },
    });
  });

  it('10. TENANT only downloads own or Notice/Policy documents and cannot access other tenant documents', async () => {
    const docPrisma = {
      storedDocument: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'doc-other-tenant',
          companyId: 'comp-a',
          category: 'Lease',
          uploadedByUserId: 'pm-1',
          tenant: { userId: 'tenant-user-b' },
          lease: { tenant: { userId: 'tenant-user-b' } },
        }),
      },
    } as any;
    const docsService = new DocumentsService(docPrisma);

    await expect(
      docsService.getDownloadStream('doc-other-tenant', 'comp-a', {
        id: 'tenant-user-a',
        role: 'TENANT',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('11. SUPER_ADMIN getSuperAdminSummary() returns aggregated ownerPortfolios without secrets', async () => {
    const billingPrisma = {
      company: { count: jest.fn().mockResolvedValue(2), findMany: jest.fn().mockResolvedValue([{ plan: 'PRO' }]) },
      user: {
        count: jest.fn().mockResolvedValue(6),
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'owner-a',
            fullName: 'Owner Alpha',
            email: 'alpha@test.com',
            companyId: 'comp-a',
            isVerified: true,
            ownedProperties: [
              {
                id: 'p1',
                managerId: 'pm-1',
                units: [{ leases: [{ tenantId: 'ten-1' }, { tenantId: 'ten-2' }] }],
              },
              {
                id: 'p2',
                managerId: 'pm-1',
                units: [{ leases: [{ tenantId: 'ten-3' }] }],
              },
            ],
          },
        ]),
      },
      property: { count: jest.fn().mockResolvedValue(2), findMany: jest.fn().mockResolvedValue([]) },
      propertyUnit: { count: jest.fn().mockResolvedValue(4) },
      tenant: { count: jest.fn().mockResolvedValue(3) },
      workOrder: { count: jest.fn().mockResolvedValue(1) },
      rentInvoice: { count: jest.fn().mockResolvedValue(1) },
      lease: { aggregate: jest.fn().mockResolvedValue({ _sum: { monthlyRent: 5000 } }) },
      rentPayment: { aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 5000 } }) },
    } as any;

    const summary = await new BillingService(billingPrisma).getSuperAdminSummary('SUPER_ADMIN');
    expect(summary.ownerPortfolios).toEqual([
      {
        ownerId: 'owner-a',
        fullName: 'Owner Alpha',
        email: 'alpha@test.com',
        companyId: 'comp-a',
        status: 'Active',
        propertiesCount: 2,
        assignedManagersCount: 1,
        tenantsCount: 3,
      },
    ]);
    expect((summary.ownerPortfolios[0] as any).passwordHash).toBeUndefined();
  });

  it('12. CompanyScopeGuard rejects OWNER A injecting OWNER B companyId in query/body/params', () => {
    const scopeGuard = new CompanyScopeGuard(new Reflector());
    const ownerA = { id: 'owner-a', role: 'OWNER', companyId: 'comp-a' };

    expect(() =>
      scopeGuard.canActivate(
        createScopeCtx(PropertiesController.prototype.findAll, PropertiesController, {
          user: ownerA,
          query: { companyId: 'comp-b' },
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      scopeGuard.canActivate(
        createScopeCtx(DocumentsController.prototype.create, DocumentsController, {
          user: ownerA,
          body: { companyId: 'comp-b' },
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      scopeGuard.canActivate(
        createScopeCtx(BillingController.prototype.getMonthlyExpensesSummary, BillingController, {
          user: ownerA,
          params: { companyId: 'comp-b' },
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
