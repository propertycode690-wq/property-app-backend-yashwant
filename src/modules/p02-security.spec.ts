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

import { ExecutionContext, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { UserRole, PaymentStatus, MaintenanceStatus } from '@prisma/client';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { CommunicationsController } from './communications/communications.controller';
import { CommunicationsService } from './communications/communications.service';
import { MaintenanceService } from './maintenance/maintenance.service';
import { LeasesService } from './leases/leases.service';
import { AuthService } from './auth/auth.service';
import { JwtStrategy } from './auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CompanyScopeGuard } from '../common/guards/company-scope.guard';
import { PrismaService } from '../database/prisma.service';

describe('P0.2 Security Remediation Suite', () => {
  describe('1. Users Privilege Escalation (Service)', () => {
    let usersService: UsersService;
    const prismaMock: any = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    beforeEach(async () => {
      jest.clearAllMocks();
      const mod = await Test.createTestingModule({
        providers: [
          UsersService,
          { provide: PrismaService, useValue: prismaMock },
        ],
      }).compile();
      usersService = mod.get(UsersService);
    });

    it('blocks PROPERTY_MANAGER from creating an ADMIN', async () => {
      await expect(
        usersService.createForCompany(
          'comp-1',
          { fullName: 'Rogue Admin', email: 'rogue@test.com', role: 'ADMIN' },
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks PROPERTY_MANAGER from promoting another user to ADMIN', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'u-2',
        companyId: 'comp-1',
        role: UserRole.TENANT,
      });
      await expect(
        usersService.updateForCompany(
          'comp-1',
          'u-2',
          { role: 'ADMIN' },
          'pm-1',
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks a user from elevating their own role', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'pm-1',
        companyId: 'comp-1',
        role: UserRole.PROPERTY_MANAGER,
      });
      await expect(
        usersService.updateForCompany(
          'comp-1',
          'pm-1',
          { role: 'SUPER_ADMIN' },
          'pm-1',
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks ADMIN from modifying or deleting SUPER_ADMIN', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'sa-1',
        companyId: 'comp-1',
        role: UserRole.SUPER_ADMIN,
      });
      await expect(
        usersService.deleteForCompany('comp-1', 'sa-1', 'admin-1', 'ADMIN'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows PROPERTY_MANAGER to create STAFF within their company', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);
      prismaMock.user.create.mockResolvedValue({
        id: 'staff-1',
        fullName: 'Tech One',
        email: 'tech@test.com',
        phone: null,
        role: UserRole.STAFF,
        isVerified: true,
      });
      const res = await usersService.createForCompany(
        'comp-1',
        { fullName: 'Tech One', email: 'tech@test.com', role: 'STAFF' },
        'PROPERTY_MANAGER',
      );
      expect(res.role).toBe('Maintenance Staff');
    });
  });

  describe('2. Auth & JWT Suspended Account Checks', () => {
    it('rejects login when user.isVerified is false', async () => {
      const hash = await bcrypt.hash('123456', 10);
      const usersServiceMock: any = {
        findByEmail: jest.fn().mockResolvedValue({
          id: 'u-susp',
          email: 'susp@test.com',
          passwordHash: hash,
          isVerified: false,
          role: UserRole.TENANT,
        }),
      };
      const authService = new AuthService(
        usersServiceMock,
        { sign: jest.fn() } as any,
        {} as any,
      );

      await expect(authService.validateUser('susp@test.com', '123456')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects JWT validation when user.isVerified is false', async () => {
      const configMock: any = { getOrThrow: jest.fn().mockReturnValue('test-jwt-secret-key-32-chars-long') };
      const usersServiceMock: any = {
        findById: jest.fn().mockResolvedValue({
          id: 'u-susp',
          email: 'susp@test.com',
          isVerified: false,
          role: UserRole.TENANT,
        }),
      };
      const strategy = new JwtStrategy(configMock, usersServiceMock);
      await expect(
        strategy.validate({ sub: 'u-susp', email: 'susp@test.com', role: 'TENANT' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('3. Billing, Payments & IDOR Service Checks', () => {
    let billingService: BillingService;
    const prismaMock: any = {
      company: { count: jest.fn(), findMany: jest.fn() },
      user: { count: jest.fn(), groupBy: jest.fn() },
      property: { count: jest.fn(), findMany: jest.fn() },
      propertyUnit: { count: jest.fn() },
      tenant: { count: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
      workOrder: { count: jest.fn() },
      rentInvoice: { count: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
      rentPayment: { aggregate: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn() },
      lease: { aggregate: jest.fn() },
      $transaction: jest.fn(async (cb: any) => cb(prismaMock)),
    };

    beforeEach(async () => {
      jest.clearAllMocks();
      const mod = await Test.createTestingModule({
        providers: [
          BillingService,
          { provide: PrismaService, useValue: prismaMock },
        ],
      }).compile();
      billingService = mod.get(BillingService);
    });

    it('blocks non-SUPER_ADMIN from getSuperAdminSummary', async () => {
      await expect(billingService.getSuperAdminSummary('PROPERTY_MANAGER')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(billingService.getSuperAdminSummary('ADMIN')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('blocks TENANT from self-recording a PAID payment', async () => {
      await expect(
        billingService.recordPayment(
          { tenantId: 't-1', invoiceId: 'inv-1', amount: 1000 },
          'comp-1',
          'user-t1',
          undefined,
          'TENANT',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents duplicate settlement on an already PAID invoice', async () => {
      prismaMock.tenant.findFirst.mockResolvedValue({ id: 't-1', balance: 0 });
      prismaMock.rentInvoice.findFirst.mockResolvedValue({
        id: 'inv-1',
        amount: 1000,
        status: PaymentStatus.PAID,
        payments: [{ amount: 1000 }],
      });

      await expect(
        billingService.recordPayment(
          { tenantId: 't-1', invoiceId: 'inv-1', amount: 1000 },
          'comp-1',
          undefined,
          undefined,
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow('Invoice is already paid');
    });

    it('enforces tenantUserId and ownerId on getInvoice and getPayment', async () => {
      prismaMock.rentInvoice.findFirst.mockResolvedValue(null);
      await expect(
        billingService.getInvoice('inv-other', 'comp-1', 'user-t1'),
      ).rejects.toThrow(NotFoundException);

      prismaMock.rentPayment.findFirst.mockResolvedValue(null);
      await expect(
        billingService.getPayment('pay-other', 'comp-1', 'user-t1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('4. Maintenance, Leases & Communications IDOR Checks', () => {
    it('prevents reading another company or unassigned maintenance request & work order', async () => {
      const prismaMock: any = {
        maintenanceRequest: { findFirst: jest.fn().mockResolvedValue(null) },
        workOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new MaintenanceService(prismaMock);
      await expect(svc.findOne('req-2', 'comp-1', 'tenant-u1')).rejects.toThrow(NotFoundException);
      await expect(
        svc.updateWorkOrder('wo-2', { status: MaintenanceStatus.COMPLETED }, 'comp-1', 'staff-u1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('prevents accessing unowned lease or PDF', async () => {
      const prismaMock: any = {
        lease: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new LeasesService(prismaMock);
      await expect(svc.findOne('lease-2', 'comp-1', undefined, undefined, 'owner-1')).rejects.toThrow(
        NotFoundException,
      );
      await expect(svc.getLeasePdf('lease-2', 'comp-1', 'tenant-u1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('prevents non-participants from marking another user conversation read and blocks tenant broadcasts', async () => {
      const prismaMock: any = {
        chatConversation: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const svc = new CommunicationsService(prismaMock);
      await expect(svc.markConversationRead('comp-1', 'conv-2', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        svc.createBroadcast(
          'comp-1',
          { title: 'Test', message: 'Hi', channel: 'SMS', recipients: 'All Residents' },
          'TENANT',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('5. HTTP Guard Integration Tests (NestJS + RolesGuard + CompanyScopeGuard)', () => {
    let app: INestApplication;
    let currentTestUser: any = { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' };

    const usersServiceMock: any = {
      listForCompany: jest.fn().mockResolvedValue([]),
      createForCompany: jest.fn().mockImplementation((_cid, dto, actorRole) => {
        if (dto.role === 'ADMIN' && actorRole !== 'SUPER_ADMIN' && actorRole !== 'ADMIN') {
          throw new ForbiddenException('Only ADMIN or SUPER_ADMIN can manage ADMIN accounts');
        }
        return { id: 'u-new', ...dto };
      }),
    };
    const billingServiceMock: any = {
      getSuperAdminSummary: jest.fn().mockResolvedValue({ totalProperties: 1 }),
      recordPayment: jest.fn().mockResolvedValue({ payment: { id: 'p-1' } }),
    };
    const commsServiceMock: any = {
      createBroadcast: jest.fn().mockResolvedValue({ id: 'bc-1' }),
    };

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [UsersController, BillingController, CommunicationsController],
        providers: [
          { provide: UsersService, useValue: usersServiceMock },
          { provide: BillingService, useValue: billingServiceMock },
          { provide: CommunicationsService, useValue: commsServiceMock },
          RolesGuard,
          CompanyScopeGuard,
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate: (ctx: ExecutionContext) => {
            const req = ctx.switchToHttp().getRequest();
            req.user = currentTestUser;
            return true;
          },
        })
        .compile();

      app = moduleRef.createNestApplication();
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('HTTP 403: PROPERTY_MANAGER cannot access GET /billing/superadmin-summary', async () => {
      currentTestUser = { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' };
      await request(app.getHttpServer()).get('/billing/superadmin-summary').expect(403);
    });

    it('HTTP 200: SUPER_ADMIN can access GET /billing/superadmin-summary', async () => {
      currentTestUser = { id: 'sa-1', role: 'SUPER_ADMIN', companyId: 'comp-1' };
      await request(app.getHttpServer()).get('/billing/superadmin-summary').expect(200);
    });

    it('HTTP 403: TENANT cannot call POST /payments', async () => {
      currentTestUser = { id: 't-1', role: 'TENANT', companyId: 'comp-1' };
      await request(app.getHttpServer())
        .post('/payments')
        .send({ tenantId: 't-1', invoiceId: 'inv-1', amount: 500 })
        .expect(403);
    });

    it('HTTP 403: TENANT cannot call POST /communications/broadcasts', async () => {
      currentTestUser = { id: 't-1', role: 'TENANT', companyId: 'comp-1' };
      await request(app.getHttpServer())
        .post('/communications/broadcasts')
        .send({ title: 'Spam', message: 'Hello' })
        .expect(403);
    });

    it('HTTP 403: Cross-company query blocked by CompanyScopeGuard', async () => {
      currentTestUser = { id: 'pm-1', role: 'PROPERTY_MANAGER', companyId: 'comp-1' };
      await request(app.getHttpServer())
        .get('/users?companyId=comp-other')
        .expect(403);
    });
  });
});
