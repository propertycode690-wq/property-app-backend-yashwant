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

import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { RolesGuard } from '../common/guards/roles.guard';
import { CompanyScopeGuard } from '../common/guards/company-scope.guard';
import { AuthService } from './auth/auth.service';
import { JwtStrategy } from './auth/strategies/jwt.strategy';
import { UsersService } from './users/users.service';
import { UsersController } from './users/users.controller';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { PropertiesController } from './properties/properties.controller';
import { TenantsController } from './tenants/tenants.controller';
import { SettingsController } from './settings/settings.controller';
import { MaintenanceController } from './maintenance/maintenance.controller';

describe('P0.6 Security Remediation — Complete ADMIN Role Removal (5 Active Roles)', () => {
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

  it('1. AuthService.validateUser() rejects legacy ADMIN and COLLECTION roles', async () => {
    const hash = await bcrypt.hash('password123', 4);
    for (const legacyRole of ['ADMIN', 'COLLECTION']) {
      const usersServiceMock = {
        findByEmail: jest.fn().mockResolvedValue({
          id: 'usr-legacy',
          email: 'legacy@example.com',
          passwordHash: hash,
          isVerified: true,
          role: legacyRole,
          companyId: 'comp-a',
        }),
      } as any;
      const authService = new AuthService(
        usersServiceMock,
        { sign: jest.fn() } as any,
        {} as any,
      );

      await expect(authService.validateUser('legacy@example.com', 'password123')).rejects.toThrow(
        UnauthorizedException,
      );
    }
  });

  it('2. JwtStrategy.validate() rejects a valid JWT whose DB user has legacy ADMIN role', async () => {
    const configServiceMock = {
      getOrThrow: jest.fn().mockReturnValue('test-jwt-secret'),
    } as any;
    const usersServiceMock = {
      findById: jest.fn().mockResolvedValue({
        id: 'usr-legacy',
        email: 'admin@example.com',
        fullName: 'Legacy Admin',
        role: 'ADMIN',
        companyId: 'comp-a',
        isVerified: true,
      }),
    } as any;

    const strategy = new JwtStrategy(configServiceMock, usersServiceMock);
    await expect(
      strategy.validate({ sub: 'usr-legacy', email: 'admin@example.com', role: 'ADMIN', companyId: 'comp-a' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('3. RolesGuard rejects legacy ADMIN role across all core controllers', () => {
    const guard = new RolesGuard(new Reflector());
    const adminUser = { id: 'adm-1', role: 'ADMIN', companyId: 'comp-a' };

    const targets: Array<[any, any]> = [
      [BillingController.prototype.findAllInvoices, BillingController],
      [BillingController.prototype.createInvoice, BillingController],
      [BillingController.prototype.recordPayment, BillingController],
      [PropertiesController.prototype.findAll, PropertiesController],
      [PropertiesController.prototype.create, PropertiesController],
      [TenantsController.prototype.findAll, TenantsController],
      [TenantsController.prototype.create, TenantsController],
      [UsersController.prototype.listUsers, UsersController],
      [UsersController.prototype.createUser, UsersController],
      [SettingsController.prototype.getSettings, SettingsController],
      [MaintenanceController.prototype.findAll, MaintenanceController],
    ];

    for (const [handler, ctrl] of targets) {
      expect(() => guard.canActivate(createRolesCtx(handler, ctrl, adminUser))).toThrow(
        ForbiddenException,
      );
    }
  });

  it('4. UsersService rejects creating or updating a user to ADMIN even by SUPER_ADMIN', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({
          id: 'u-1',
          companyId: 'comp-a',
          role: UserRole.PROPERTY_MANAGER,
        }),
        create: jest.fn(),
        update: jest.fn(),
      },
      tenant: { create: jest.fn() },
    } as any;
    const usersService = new UsersService(prisma);

    await expect(
      usersService.createForCompany(
        'comp-a',
        { fullName: 'Blocked Admin', email: 'blocked@example.com', role: 'ADMIN' },
        'SUPER_ADMIN',
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      usersService.updateForCompany('comp-a', 'u-1', { role: 'ADMIN' }, 'sa-1', 'SUPER_ADMIN'),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('5. OWNER can create PM in own company, cannot create STAFF/SUPER_ADMIN/OWNER, and is company-scoped', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'u-new', ...data })),
      },
      tenant: { create: jest.fn() },
    } as any;
    const usersService = new UsersService(prisma);

    await usersService.createForCompany(
      'comp-a',
      { fullName: 'PM One', email: 'pm1@example.com', role: 'PROPERTY_MANAGER' },
      'OWNER',
    );
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ companyId: 'comp-a', role: UserRole.PROPERTY_MANAGER }),
      }),
    );

    await expect(
      usersService.createForCompany(
        'comp-a',
        { fullName: 'Tech One', email: 'tech1@example.com', role: 'STAFF' },
        'OWNER',
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      usersService.createForCompany(
        'comp-a',
        { fullName: 'Escalated', email: 'esc@example.com', role: 'SUPER_ADMIN' },
        'OWNER',
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      usersService.createForCompany(
        'comp-a',
        { fullName: 'Other Owner', email: 'own2@example.com', role: 'OWNER' },
        'OWNER',
      ),
    ).rejects.toThrow(ForbiddenException);

    const scopeGuard = new CompanyScopeGuard(new Reflector());
    const crossCompanyCtx = {
      getHandler: () => UsersController.prototype.listUsers,
      getClass: () => UsersController,
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'owner-1', role: 'OWNER', companyId: 'comp-a' },
          query: { companyId: 'comp-b' },
          params: {},
          body: {},
        }),
      }),
    } as unknown as ExecutionContext;
    expect(() => scopeGuard.canActivate(crossCompanyCtx)).toThrow(ForbiddenException);
  });

  it('6. SUPER_ADMIN retains platform-wide summary while OWNER is denied', async () => {
    const billingPrisma = {
      company: { count: jest.fn().mockResolvedValue(1), findMany: jest.fn().mockResolvedValue([]) },
      user: { count: jest.fn().mockResolvedValue(5), groupBy: jest.fn().mockResolvedValue([]) },
      property: { count: jest.fn().mockResolvedValue(1), findMany: jest.fn().mockResolvedValue([]) },
      propertyUnit: { count: jest.fn().mockResolvedValue(1) },
      tenant: { count: jest.fn().mockResolvedValue(1) },
      workOrder: { count: jest.fn().mockResolvedValue(0) },
      rentInvoice: { count: jest.fn().mockResolvedValue(0) },
      lease: { aggregate: jest.fn().mockResolvedValue({ _sum: { monthlyRent: 0 } }) },
      rentPayment: { aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }) },
    } as any;
    const billingService = new BillingService(billingPrisma);

    const summary = await billingService.getSuperAdminSummary('SUPER_ADMIN');
    expect(summary.totalCompanies).toBe(1);
    await expect(billingService.getSuperAdminSummary('OWNER')).rejects.toThrow(ForbiddenException);
  });

  it('7. Financial workflows remain intact for SUPER_ADMIN, PROPERTY_MANAGER, OWNER (read-only), and TENANT', () => {
    const guard = new RolesGuard(new Reflector());

    expect(
      guard.canActivate(
        createRolesCtx(BillingController.prototype.createInvoice, BillingController, {
          role: 'PROPERTY_MANAGER',
        }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        createRolesCtx(BillingController.prototype.recordPayment, BillingController, {
          role: 'PROPERTY_MANAGER',
        }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        createRolesCtx(BillingController.prototype.findAllInvoices, BillingController, {
          role: 'OWNER',
        }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        createRolesCtx(BillingController.prototype.quotePayment, BillingController, {
          role: 'TENANT',
        }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        createRolesCtx(BillingController.prototype.getSuperAdminSummary, BillingController, {
          role: 'SUPER_ADMIN',
        }),
      ),
    ).toBe(true);
  });
});
