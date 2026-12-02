jest.mock('@nestjs/jwt', () => ({
  JwtService: class MockJwtService {
    sign() {
      return 'mock-token';
    }
  },
}));

jest.mock('@nestjs/passport', () => ({
  AuthGuard: () =>
    class MockAuthGuard {
      canActivate() {
        return true;
      }
    },
  PassportStrategy: (Base: any) =>
    class MockStrategy extends Base {
      constructor(..._args: any[]) {
        super({ jwtFromRequest: () => null, secretOrKey: 'mock' }, () => {});
      }
    },
}));

import { ExecutionContext, ForbiddenException, INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ExpensesController } from './expenses/expenses.controller';
import { ExpensesService } from './expenses/expenses.service';
import { MaintenanceService } from './maintenance/maintenance.service';
import { TenantsService } from './tenants/tenants.service';
import { LeasingService } from './leases/leasing.service';
import { PropertiesService } from './properties/properties.service';
import { DocumentsService } from './documents/documents.service';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { CommunicationsController } from './communications/communications.controller';
import { CommunicationsService } from './communications/communications.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CompanyScopeGuard } from '../common/guards/company-scope.guard';

describe('P0.3 Remaining Authorization & Prisma Scoping Suite', () => {
  describe('1. Expenses Prisma Scoping & FK Validation', () => {
    it('passes companyId and ownerId into expense.findMany and expense.count', async () => {
      const prismaMock: any = {
        expense: {
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(0),
        },
      };
      const svc = new ExpensesService(prismaMock);
      await svc.findAll('comp-1', {}, undefined, 'owner-1');

      expect(prismaMock.expense.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            companyId: 'comp-1',
            property: { companyId: 'comp-1', ownerId: 'owner-1' },
          }),
        }),
      );
    });

    it('passes companyId and managerId into expense.findFirst', async () => {
      const prismaMock: any = {
        expense: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new ExpensesService(prismaMock);
      await expect(svc.findOne('exp-1', 'comp-1', 'mgr-1')).rejects.toThrow(NotFoundException);

      expect(prismaMock.expense.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'exp-1',
            companyId: 'comp-1',
            property: { companyId: 'comp-1', managerId: 'mgr-1' },
          },
        }),
      );
    });

    it('rejects cross-company unitId when creating expense', async () => {
      const prismaMock: any = {
        property: { findFirst: jest.fn().mockResolvedValue({ id: 'prop-1' }) },
        propertyUnit: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new ExpensesService(prismaMock);
      await expect(
        svc.create(
          {
            propertyId: 'prop-1',
            unitId: 'unit-other-company',
            category: 'REPAIR',
            vendorName: 'Vendor',
            description: 'Fix',
            amount: 100,
            expenseDate: '2026-12-01',
          } as any,
          'comp-1',
          'mgr-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('2. Maintenance Inspections Prisma Scoping', () => {
    it('scopes listInspections by companyId, ownerId, and inspectorId', async () => {
      const prismaMock: any = {
        propertyInspection: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const svc = new MaintenanceService(prismaMock);
      await svc.listInspections('comp-1', undefined, 'owner-1', 'staff-1');

      expect(prismaMock.propertyInspection.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'comp-1',
            property: { companyId: 'comp-1', ownerId: 'owner-1' },
            inspectorId: 'staff-1',
          },
        }),
      );
    });

    it('scopes updateInspection by inspectorId for STAFF and managerId for PM', async () => {
      const prismaMock: any = {
        propertyInspection: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new MaintenanceService(prismaMock);
      await expect(
        svc.updateInspection('insp-1', { status: 'COMPLETED' }, 'comp-1', 'staff-1', 'mgr-1'),
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.propertyInspection.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'insp-1',
          companyId: 'comp-1',
          property: { managerId: 'mgr-1' },
          inspectorId: 'staff-1',
        },
      });
    });

    it('rejects cross-company inspectorId in createInspection', async () => {
      const prismaMock: any = {
        property: { findFirst: jest.fn().mockResolvedValue({ id: 'prop-1' }) },
        user: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new MaintenanceService(prismaMock);
      await expect(
        svc.createInspection(
          {
            propertyId: 'prop-1',
            inspectorId: 'user-other-comp',
            scheduledDate: '2026-12-10',
          },
          'comp-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('3. Tenants, Leasing & Properties Scoping + FK Validation', () => {
    it('passes managerId lease scope into TenantsService.findOne', async () => {
      const prismaMock: any = {
        tenant: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new TenantsService(prismaMock);
      await expect(svc.findOne('t-1', 'comp-1', 'mgr-1')).rejects.toThrow(NotFoundException);

      expect(prismaMock.tenant.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { id: 't-1' },
              {
                leases: {
                  some: {
                    unit: { property: { companyId: 'comp-1', managerId: 'mgr-1' } },
                  },
                },
              },
            ],
          },
        }),
      );
    });

    it('scopes LeasingService.listLeads by ownerId and rejects cross-company unitId in createApplication', async () => {
      const prismaMock: any = {
        lead: { findMany: jest.fn().mockResolvedValue([]) },
        property: { findFirst: jest.fn().mockResolvedValue({ id: 'prop-1' }) },
        propertyUnit: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new LeasingService(prismaMock);
      await svc.listLeads('comp-1', undefined, undefined, undefined, undefined, 'owner-1');
      expect(prismaMock.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'comp-1',
            property: { companyId: 'comp-1', ownerId: 'owner-1' },
          },
        }),
      );

      await expect(
        svc.createApplication(
          {
            propertyId: 'prop-1',
            unitId: 'unit-other',
            applicantName: 'Jane',
            applicantEmail: 'jane@test.com',
          } as any,
          'comp-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects cross-company ownerId in PropertiesService.create', async () => {
      const prismaMock: any = {
        user: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new PropertiesService(prismaMock);
      await expect(
        svc.create(
          {
            name: 'Test Prop',
            address: '123 Main',
            ownerId: 'owner-other-company',
          } as any,
          'comp-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('4. Documents Upload Tenant Isolation', () => {
    it('blocks TENANT from uploading Policy category documents', async () => {
      const svc = new DocumentsService({} as any);
      await expect(
        svc.create(
          {
            companyId: 'comp-1',
            name: 'Fake Policy',
            category: 'Policy',
            fileUrl: 'https://example.com/a.pdf',
            fileSize: '10 KB',
          },
          'user-t1',
          'TENANT',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks TENANT from attaching another tenantId', async () => {
      const prismaMock: any = {
        tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-own' }) },
      };
      const svc = new DocumentsService(prismaMock);
      await expect(
        svc.create(
          {
            companyId: 'comp-1',
            tenantId: 'tenant-other',
            name: 'ID Card',
            category: 'ID',
            fileUrl: 'https://example.com/id.pdf',
            fileSize: '10 KB',
          },
          'user-t1',
          'TENANT',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forces own tenantId and verifies lease belongs to authenticated tenant', async () => {
      const prismaMock: any = {
        tenant: {
          findFirst: jest
            .fn()
            .mockResolvedValueOnce({ id: 'tenant-own' })
            .mockResolvedValueOnce({ id: 'tenant-own' }),
        },
        lease: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new DocumentsService(prismaMock);
      await expect(
        svc.create(
          {
            companyId: 'comp-1',
            leaseId: 'lease-other',
            name: 'Receipt',
            category: 'Receipt',
            fileUrl: 'https://example.com/r.pdf',
            fileSize: '10 KB',
          },
          'user-t1',
          'TENANT',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.lease.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'lease-other',
          unit: { property: { companyId: 'comp-1' } },
          tenant: { userId: 'user-t1' },
        },
        select: { id: true },
      });
    });
  });

  describe('5. HTTP Guard & Controller Integration (Real RolesGuard + CompanyScopeGuard + UsersService)', () => {
    let app: INestApplication;
    let currentUser: any = { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' };

    const prismaMock: any = {
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    const expensesServiceMock: any = {
      findAll: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 }),
      findOne: jest.fn().mockResolvedValue({ id: 'exp-1' }),
      create: jest.fn().mockResolvedValue({ id: 'exp-1' }),
    };
    const commsServiceMock: any = {
      markConversationRead: jest.fn().mockResolvedValue({ id: 'conv-1', unreadCount: 0 }),
    };

    beforeAll(async () => {
      const mod = await Test.createTestingModule({
        controllers: [UsersController, ExpensesController, CommunicationsController],
        providers: [
          UsersService,
          { provide: ExpensesService, useValue: expensesServiceMock },
          { provide: CommunicationsService, useValue: commsServiceMock },
          { provide: 'PrismaService', useValue: prismaMock },
          {
            provide: (await import('../database/prisma.service')).PrismaService,
            useValue: prismaMock,
          },
          RolesGuard,
          CompanyScopeGuard,
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate: (ctx: ExecutionContext) => {
            ctx.switchToHttp().getRequest().user = currentUser;
            return true;
          },
        })
        .compile();

      app = mod.createNestApplication();
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('HTTP 403: PROPERTY_MANAGER cannot POST /users with role ADMIN (real UsersService)', async () => {
      currentUser = { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' };
      await request(app.getHttpServer())
        .post('/users')
        .send({ fullName: 'Rogue', email: 'rogue@test.com', role: 'ADMIN' })
        .expect(403);
    });

    it('HTTP 403: PROPERTY_MANAGER cannot PATCH /users/:id to self-elevate role', async () => {
      currentUser = { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' };
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'pm-1',
        companyId: 'comp-1',
        role: 'PROPERTY_MANAGER',
      });
      await request(app.getHttpServer())
        .patch('/users/pm-1')
        .send({ role: 'SUPER_ADMIN' })
        .expect(403);
    });

    it('HTTP 403: TENANT cannot POST /expenses', async () => {
      currentUser = { id: 't-1', role: 'TENANT', companyId: 'comp-1' };
      await request(app.getHttpServer())
        .post('/expenses')
        .send({ propertyId: 'prop-1', amount: 100 })
        .expect(403);
    });

    it('HTTP 200: OWNER GET /expenses passes ownerId to ExpensesService', async () => {
      currentUser = { id: 'owner-99', role: 'OWNER', companyId: 'comp-1' };
      await request(app.getHttpServer()).get('/expenses').expect(200);
      expect(expensesServiceMock.findAll).toHaveBeenCalledWith(
        'comp-1',
        expect.any(Object),
        undefined,
        'owner-99',
      );
    });

    it('HTTP 200: PATCH /communications/conversations/:id/read forwards authenticated user.id', async () => {
      currentUser = { id: 'u-55', role: 'TENANT', companyId: 'comp-1' };
      await request(app.getHttpServer())
        .patch('/communications/conversations/conv-1/read')
        .expect(200);
      expect(commsServiceMock.markConversationRead).toHaveBeenCalledWith('comp-1', 'conv-1', 'u-55');
    });
  });
});
