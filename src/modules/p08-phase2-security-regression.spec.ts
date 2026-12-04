import {
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { LeaseStatus, UserRole } from '@prisma/client';

jest.mock('../common/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: jest.fn().mockImplementation(() => ({
    canActivate: jest.fn(() => true),
  })),
}));
jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn().mockImplementation(() => ({ sign: jest.fn(), verify: jest.fn() })),
}));
jest.mock('@nestjs/passport', () => ({
  PassportStrategy: jest.fn(() => class {}),
  AuthGuard: jest.fn(() => class {}),
}));
jest.mock('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: jest.fn() },
  Strategy: jest.fn(),
}));

import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { calculateLateFee } from './billing/financial-calculator';
import { CommunicationsController } from './communications/communications.controller';
import { CommunicationsService } from './communications/communications.service';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { ExpensesController } from './expenses/expenses.controller';
import { ExpensesService } from './expenses/expenses.service';
import { LeasesController } from './leases/leases.controller';
import { LeasesService } from './leases/leases.service';
import { LeasingController } from './leases/leasing.controller';
import { LeasingService } from './leases/leasing.service';
import { MaintenanceController } from './maintenance/maintenance.controller';
import { MaintenanceService } from './maintenance/maintenance.service';
import { PropertiesController } from './properties/properties.controller';
import { PropertiesService } from './properties/properties.service';
import { SettingsService } from './settings/settings.service';
import { TenantsController } from './tenants/tenants.controller';
import { TenantsService } from './tenants/tenants.service';
import { UsersService } from './users/users.service';

const makeContext = (role: string, requiredRoles?: string[]): ExecutionContext =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user: { id: 'user-1', role, companyId: 'comp-1' } }),
    }),
    getHandler: () => (requiredRoles ? { requiredRoles } : {}),
    getClass: () => ({}),
  }) as unknown as ExecutionContext;

describe('P0.8 Phase 2 Security & Isolation Regression Suite', () => {
  describe('1. RolesGuard & Five-Role Surface', () => {
    it('denies SUPER_ADMIN on operational @Roles routes when SUPER_ADMIN is not explicitly listed', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(['OWNER', 'PROPERTY_MANAGER']),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      expect(() => guard.canActivate(makeContext('SUPER_ADMIN'))).toThrow(ForbiddenException);
    });

    it('denies legacy ADMIN and COLLECTION roles on @Roles routes', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(['SUPER_ADMIN', 'OWNER', 'PROPERTY_MANAGER', 'STAFF', 'TENANT']),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      expect(() => guard.canActivate(makeContext('ADMIN'))).toThrow(ForbiddenException);
      expect(() => guard.canActivate(makeContext('COLLECTION'))).toThrow(ForbiddenException);
    });

    it('allows SUPER_ADMIN only when SUPER_ADMIN is explicitly declared in @Roles', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(['SUPER_ADMIN']),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      expect(guard.canActivate(makeContext('SUPER_ADMIN'))).toBe(true);
    });

    it('verifies operational write handlers exclude SUPER_ADMIN, ADMIN, and COLLECTION', () => {
      const reflector = new Reflector();
      const targets: Array<[any, string]> = [
        [TenantsController, 'create'],
        [PropertiesController, 'create'],
        [LeasesController, 'create'],
        [LeasingController, 'createLead'],
        [LeasingController, 'listScreenings'],
        [BillingController, 'createInvoice'],
        [ExpensesController, 'create'],
        [MaintenanceController, 'create'],
        [DocumentsController, 'create'],
        [CommunicationsController, 'createBroadcast'],
      ];

      for (const [ControllerClass, method] of targets) {
        const roles: string[] | undefined = reflector.get<string[]>(
          ROLES_KEY,
          ControllerClass.prototype[method],
        );
        expect(roles).toBeDefined();
        expect(roles).not.toContain('SUPER_ADMIN');
        expect(roles).not.toContain('ADMIN');
        expect(roles).not.toContain('COLLECTION');
      }
    });
  });

  describe('2. Tenants PasswordHash Strip, Takeover Protection & STAFF Package Scoping', () => {
    it('findOne never selects passwordHash, scopes payments by ownerId/managerId, and strips PII for OWNER', async () => {
      const prisma: any = {
        tenant: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'ten-1',
            name: 'Alice Doe',
            email: 'alice@example.com',
            idNumber: 'SSN-999',
            govIdFile: '/secret/gov.pdf',
            incomeProofFile: '/secret/income.pdf',
            monthlyIncome: 5000,
            user: { id: 'u-t1', name: 'Alice', email: 'alice@example.com', role: UserRole.TENANT },
            leases: [],
            payments: [],
            documents: [],
          }),
        },
      };
      const service = new TenantsService(prisma);

      const res: any = await service.findOne('ten-1', 'comp-1', undefined, 'owner-A');
      const queryArg = prisma.tenant.findFirst.mock.calls[0][0];

      expect(queryArg.include.user.select.passwordHash).toBeUndefined();
      expect(queryArg.include.payments.where).toEqual({
        OR: [
          { invoice: { lease: { unit: { property: { companyId: 'comp-1', ownerId: 'owner-A' } } } } },
          { invoiceId: null },
        ],
      });
      expect(res.user.passwordHash).toBeUndefined();
      expect(res.idNumber).toBeNull();
      expect(res.govIdFile).toBeNull();
      expect(res.incomeProofFile).toBeNull();
      expect(res.monthlyIncome).toBeNull();
    });

    it('create blocks email takeover of existing OWNER or cross-company TENANT user', async () => {
      const prisma: any = {
        user: { findUnique: jest.fn() },
        tenant: { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn() },
        property: { findFirst: jest.fn() },
      };
      const service = new TenantsService(prisma);

      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'owner-1',
        email: 'owner@example.com',
        role: UserRole.OWNER,
        companyId: 'comp-1',
        isVerified: true,
        tenantProfile: null,
      });
      await expect(
        service.create({ firstName: 'X', lastName: 'Y', email: 'owner@example.com' } as any, 'comp-1'),
      ).rejects.toThrow(ConflictException);

      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'tenant-other',
        email: 'other@example.com',
        role: UserRole.TENANT,
        companyId: 'comp-other',
        isVerified: true,
        tenantProfile: null,
      });
      await expect(
        service.create({ firstName: 'X', lastName: 'Y', email: 'other@example.com' } as any, 'comp-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('listPackages scopes STAFF queries via PropertyStaff assignments', async () => {
      const prisma: any = {
        packageDelivery: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const service = new TenantsService(prisma);

      await service.listPackages('comp-1', { id: 'staff-1', role: 'STAFF' });
      const whereArg = prisma.packageDelivery.findMany.mock.calls[0][0].where;
      expect(whereArg.tenant.leases.some.unit.property.staffAssignments).toEqual({
        some: { staffId: 'staff-1' },
      });
    });
  });

  describe('3. Cross-Owner & Unassigned PM Isolation Across Modules', () => {
    it('PropertiesService.create blocks PROPERTY_MANAGER from passing arbitrary ownerId', async () => {
      const prisma: any = { property: { create: jest.fn() } };
      const service = new PropertiesService(prisma);

      await expect(
        service.create(
          { name: 'Spoofed Prop', address: '123 St', city: 'NYC', state: 'NY', zipCode: '10001', ownerId: 'owner-B' } as any,
          'comp-1',
          'pm-1',
          undefined,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.property.create).not.toHaveBeenCalled();
    });

    it('LeasesService.create scopes tenant lookup by companyId and excludes leases on other PM properties', async () => {
      const tx: any = {
        propertyUnit: { findFirst: jest.fn().mockResolvedValue({ id: 'unit-1', status: 'VACANT' }) },
        lease: { findFirst: jest.fn().mockResolvedValue(null) },
        tenant: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const prisma: any = {
        $transaction: jest.fn(async (cb: any) => cb(tx)),
      };
      const service = new LeasesService(prisma);

      await expect(
        service.create(
          { tenantId: 'ten-other', unitId: 'unit-1', startDate: '2026-01-01', endDate: '2026-12-31', monthlyRent: 1500 } as any,
          'comp-1',
          'pm-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(tx.tenant.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'ten-other',
          OR: [
            { companyId: 'comp-1' },
            { user: { companyId: 'comp-1' } },
            { leases: { some: { unit: { property: { companyId: 'comp-1' } } } } },
          ],
          leases: {
            none: {
              status: LeaseStatus.ACTIVE,
              unit: { property: { managerId: { not: 'pm-1' } } },
            },
          },
        },
      });
    });

    it('ExpensesService.create validates workOrderId against matching propertyId, companyId, and managerId', async () => {
      const prisma: any = {
        property: { findFirst: jest.fn().mockResolvedValue({ id: 'prop-1', companyId: 'comp-1', managerId: 'pm-1' }) },
        workOrder: { findFirst: jest.fn().mockResolvedValue(null) },
        expense: { create: jest.fn() },
      };
      const service = new ExpensesService(prisma);

      await expect(
        service.create(
          {
            title: 'Roof repair',
            amount: 500,
            category: 'MAINTENANCE',
            date: '2026-01-15',
            propertyId: 'prop-1',
            workOrderId: 'wo-foreign',
          } as any,
          'comp-1',
          'pm-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'wo-foreign',
          request: {
            propertyId: 'prop-1',
            property: { companyId: 'comp-1', managerId: 'pm-1' },
          },
        },
        select: { id: true },
      });
    });

    it('MaintenanceService.create rejects unassigned property for PM and non-leased property for TENANT', async () => {
      const prisma: any = {
        property: { findFirst: jest.fn().mockResolvedValue(null) },
        tenant: { findFirst: jest.fn() },
        maintenanceRequest: { create: jest.fn() },
      };
      const service = new MaintenanceService(prisma);

      await expect(
        service.create(
          { title: 'Leak', description: 'Pipe', category: 'PLUMBING', propertyId: 'prop-unassigned' } as any,
          'comp-1',
          { id: 'pm-1', role: 'PROPERTY_MANAGER' },
        ),
      ).rejects.toThrow(NotFoundException);

      prisma.property.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.create(
          { title: 'Leak', description: 'Pipe', category: 'PLUMBING', propertyId: 'prop-other' } as any,
          'comp-1',
          { id: 'u-tenant-1', role: 'TENANT' },
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('MaintenanceService.assignStaffToProperty blocks cross-owner staff assignment and createInspection requires PropertyStaff', async () => {
      const prisma: any = {
        property: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'prop-A',
            companyId: 'comp-1',
            ownerId: 'owner-A',
            managerId: 'pm-A',
          }),
        },
        user: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'staff-B',
            role: UserRole.STAFF,
            companyId: 'comp-1',
            fullName: 'Staff B',
            email: 'staffb@example.com',
          }),
        },
        propertyStaff: {
          findFirst: jest.fn()
            .mockResolvedValueOnce({ id: 'assign-other-owner' })
            .mockResolvedValueOnce(null),
          upsert: jest.fn(),
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn(),
        },
        propertyInspection: { create: jest.fn() },
      };
      const service = new MaintenanceService(prisma);

      await expect(
        service.assignStaffToProperty(
          { propertyId: 'prop-A', staffId: 'staff-B', role: 'MAINTENANCE' } as any,
          'comp-1',
          'pm-A',
          'owner-A',
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createInspection(
          {
            propertyId: 'prop-A',
            inspectorId: 'staff-B',
            scheduledDate: '2026-02-01',
          } as any,
          'comp-1',
          'pm-A',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('4. Billing Summary, Leasing PII, Late Fee & Settings', () => {
    it('BillingController.getOwnerSummary passes ownerId for OWNER and managerId for PROPERTY_MANAGER', async () => {
      const billingService = {
        getOwnerFinancialSummary: jest.fn().mockResolvedValue({ ok: true }),
      } as unknown as BillingService;
      const controller = new BillingController(billingService);

      await controller.getOwnerSummary('comp-1', { id: 'owner-1', role: 'OWNER', companyId: 'comp-1' });
      expect(billingService.getOwnerFinancialSummary).toHaveBeenCalledWith('comp-1', 'owner-1', undefined);

      await controller.getOwnerSummary('comp-1', { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' });
      expect(billingService.getOwnerFinancialSummary).toHaveBeenCalledWith('comp-1', undefined, 'pm-1');
    });

    it('BillingService.getOwnerFinancialSummary deducts recorded Expenses and unlinked WorkOrders without double counting', async () => {
      const prisma: any = {
        rentPayment: { findMany: jest.fn().mockResolvedValue([{ amount: 2000 }]) },
        workOrder: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'wo-1', actualCost: 300 },
            { id: 'wo-2', actualCost: 150 },
          ]),
        },
        expense: {
          findMany: jest.fn().mockResolvedValue([{ amount: 300, workOrderId: 'wo-1' }]),
        },
        companySetting: {
          findUnique: jest.fn().mockResolvedValue({ mgmtFeePct: 10 }),
        },
      };
      const service = new BillingService(prisma);

      const statement = await service.getOwnerFinancialSummary('comp-1', 'owner-1', undefined);
      expect(statement.grossCollected).toBe(2000);
      expect(statement.actualExpenses).toBe(450); // 300 Expense + 150 unlinked WO-2
      expect(statement.mgmtFee).toBe(200); // 10% of 2000
      expect(statement.netPayout).toBe(1350); // 2000 - 450 - 200
    });

    it('BillingService.getPayment strips private tenant PII for OWNER', async () => {
      const prisma: any = {
        rentPayment: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'pay-1',
            amount: 1500,
            tenant: {
              id: 'ten-1',
              name: 'Alice',
              email: 'alice@example.com',
              phone: '555-0100',
              status: 'ACTIVE',
              balance: 0,
            },
          }),
        },
      };
      const service = new BillingService(prisma);

      await service.getPayment('pay-1', 'comp-1', undefined, undefined, 'owner-1');
      const queryArg = prisma.rentPayment.findFirst.mock.calls[0][0];
      expect(queryArg.include.tenant).toEqual({
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          balance: true,
        },
      });
    });

    it('LeasingService omits screenings for OWNER in listApplications and getApplication', async () => {
      const prisma: any = {
        leaseApplication: {
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue({ id: 'app-1' }),
        },
      };
      const service = new LeasingService(prisma);

      await service.listApplications('comp-1', undefined, undefined, undefined, 'owner-1');
      expect(prisma.leaseApplication.findMany.mock.calls[0][0].include.screenings).toBeUndefined();

      await service.getApplication('app-1', 'comp-1', undefined, 'owner-1');
      expect(prisma.leaseApplication.findFirst.mock.calls[0][0].include.screenings).toBeUndefined();
    });

    it('calculateLateFee handles both FLAT and FIXED and SettingsService normalizes FLAT -> FIXED', async () => {
      const due = new Date('2026-01-01');
      const asOf = new Date('2026-01-10');
      const flatRes = calculateLateFee(2000, due, asOf, { lateFeeType: 'FLAT', lateFeeAmount: 75, gracePeriodDays: 3 });
      const fixedRes = calculateLateFee(2000, due, asOf, { lateFeeType: 'FIXED', lateFeeAmount: 75, gracePeriodDays: 3 });
      expect(flatRes.feeAmount).toBe(75);
      expect(fixedRes.feeAmount).toBe(75);

      const prisma: any = {
        companySetting: {
          upsert: jest.fn().mockResolvedValue({ id: 'cs-1', lateFeeType: 'FIXED', lateFeeAmount: 75 }),
        },
      };
      const settingsService = new SettingsService(prisma);
      await settingsService.updateForCompany('comp-1', { lateFeeType: 'FLAT', lateFeeAmount: 75 } as any);
      expect(prisma.companySetting.upsert.mock.calls[0][0].update.lateFeeType).toBe('FIXED');
    });
  });

  describe('5. Documents & Communications Scoping + Five-Role Users Hierarchy', () => {
    it('DocumentsService scopes TENANT Policy/Notice reads and blocks uploading to non-leased propertyId', async () => {
      const prisma: any = {
        tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'ten-1' }) },
        property: { findFirst: jest.fn().mockResolvedValue(null) },
        storedDocument: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
      };
      const service = new DocumentsService(prisma);

      await service.findAll('comp-1', { id: 'u-ten-1', role: 'TENANT' });
      const where = prisma.storedDocument.findMany.mock.calls[0][0].where;
      expect(where.OR).toContainEqual({
        category: { in: ['Policy', 'Policies', 'Notice', 'Notices'] },
        property: {
          units: { some: { leases: { some: { tenant: { userId: 'u-ten-1' } } } } },
        },
      });

      await expect(
        service.create(
          { companyId: 'comp-1', name: 'Doc', category: 'Lease', fileUrl: '/u/d.pdf', propertyId: 'prop-other' } as any,
          'u-ten-1',
          'TENANT',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('CommunicationsService scopes TENANT/STAFF directory and filters stale external conversations', async () => {
      const prisma: any = {
        lease: { findMany: jest.fn().mockResolvedValue([{ unit: { property: { managerId: 'pm-1' } } }]) },
        user: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'pm-1', fullName: 'PM One', email: 'pm1@example.com', role: UserRole.PROPERTY_MANAGER, phone: null, createdAt: new Date() },
          ]),
        },
        chatConversation: {
          deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
          findMany: jest.fn()
            .mockResolvedValueOnce([{ participantAId: 'pm-1', participantBId: 'u-ten-1' }])
            .mockResolvedValueOnce([
              {
                id: 'conv-valid',
                companyId: 'comp-1',
                name: 'PM One',
                role: 'PROPERTY_MANAGER',
                unreadCount: 0,
                updatedAt: new Date(),
                participantAId: 'u-ten-1',
                participantBId: 'pm-1',
                messages: [],
              },
              {
                id: 'conv-stale',
                companyId: 'comp-1',
                name: 'Foreign User',
                role: 'PROPERTY_MANAGER',
                unreadCount: 0,
                updatedAt: new Date(),
                participantAId: 'u-ten-1',
                participantBId: 'pm-foreign',
                messages: [],
              },
            ]),
          create: jest.fn(),
        },
        broadcastRecord: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const service = new CommunicationsService(prisma);

      const hub = await service.getHubData('comp-1', 'TENANT', 'u-ten-1');
      expect(hub.conversations.map((c: any) => c.id)).toEqual(['conv-valid']);
    });

    it('UsersService enforces 5-role hierarchy: SUPER_ADMIN->OWNER only, OWNER->PROPERTY_MANAGER only', async () => {
      const prisma: any = {
        user: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: 'u-new',
            fullName: 'Owner Two',
            email: 'o2@example.com',
            role: UserRole.OWNER,
            companyId: 'comp-2',
            isVerified: true,
          }),
        },
        company: {
          upsert: jest.fn().mockResolvedValue({ id: 'comp-2' }),
        },
      };
      const service = new UsersService(prisma);

      await expect(
        service.createForCompany(
          'comp-1',
          { fullName: 'Staff', email: 's@example.com', password: 'Password1!', role: UserRole.STAFF } as any,
          UserRole.SUPER_ADMIN,
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createForCompany(
          'comp-1',
          { fullName: 'Owner2', email: 'o2@example.com', password: 'Password1!', role: UserRole.OWNER } as any,
          UserRole.OWNER,
        ),
      ).rejects.toThrow(ForbiddenException);

      await service.createForCompany(
        'comp-2',
        { fullName: 'Owner2', email: 'o2@example.com', password: 'Password1!', role: UserRole.OWNER } as any,
        UserRole.SUPER_ADMIN,
      );
      expect(prisma.user.create).toHaveBeenCalled();
    });

    it('CommunicationsService restricts SUPER_ADMIN to OWNER-only messaging across platform', async () => {
      const prisma: any = {
        user: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'u-owner-1', fullName: 'Owner One', email: 'o1@example.com', role: UserRole.OWNER, companyId: 'comp-2' },
            { id: 'u-pm-1', fullName: 'PM One', email: 'pm1@example.com', role: UserRole.PROPERTY_MANAGER, companyId: 'comp-2' },
          ]),
          findUnique: jest.fn().mockResolvedValue({ role: UserRole.TENANT }),
        },
        chatConversation: {
          deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
          findMany: jest
            .fn()
            .mockResolvedValueOnce([{ participantAId: 'sa-1', participantBId: 'u-owner-1' }])
            .mockResolvedValueOnce([
              {
                id: 'conv-owner',
                companyId: 'comp-2',
                name: 'Owner One',
                role: 'Owner',
                propertyUnit: 'o1@example.com',
                avatarInitials: 'OO',
                avatarColor: '#8B5CF6',
                onlineStatus: 'online',
                unreadCount: 0,
                lastMessage: '',
                lastTime: '',
                participantAId: 'sa-1',
                participantBId: 'u-owner-1',
                messages: [],
              },
              {
                id: 'conv-pm',
                companyId: 'comp-2',
                name: 'PM One',
                role: 'Property Manager',
                propertyUnit: 'pm1@example.com',
                avatarInitials: 'PO',
                avatarColor: '#2563EB',
                onlineStatus: 'online',
                unreadCount: 0,
                lastMessage: '',
                lastTime: '',
                participantAId: 'sa-1',
                participantBId: 'u-pm-1',
                messages: [],
              },
            ]),
          findFirst: jest.fn().mockResolvedValue({
            id: 'conv-ten',
            companyId: 'comp-2',
            role: 'Tenant',
            participantAId: 'sa-1',
            participantBId: 'u-ten-1',
          }),
          create: jest.fn(),
        },
        broadcastRecord: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const service = new CommunicationsService(prisma);

      const hub = await service.getHubData('comp-default', 'SUPER_ADMIN', 'sa-1');
      expect(hub.conversations.map((c: any) => c.id)).toEqual(['conv-owner']);
      expect(prisma.user.findMany.mock.calls[0][0].where.companyId).toBeUndefined();
      expect(prisma.user.findMany.mock.calls[0][0].where.role).toBe('OWNER');

      await expect(
        service.createConversation(
          null,
          { name: 'PM One', role: 'Property Manager' } as any,
          'sa-1',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.sendMessage(null, 'conv-ten', { text: 'Hello' }, 'sa-1', 'SUPER_ADMIN'),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
