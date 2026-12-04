jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn(),
}));

import { BadRequestException, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { PaymentMethod, PaymentStatus, UserRole } from '@prisma/client';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'fs';
import { join } from 'path';
import { BillingService } from './billing/billing.service';
import { CreateInvoiceDto, QuotePaymentDto, RecordPaymentDto, UpdateInvoiceDto } from './billing/dto/billing.dto';
import { CreateUserDto, UpdateUserDto, UpdateUserStatusDto } from './users/dto/users.dto';
import { AssignManagerDto, UpdatePropertyDto, UpdateUnitDto } from './properties/dto/update-property.dto';
import { AuthService } from './auth/auth.service';
import { PropertiesService } from './properties/properties.service';
import { DocumentsService, DOCUMENTS_UPLOAD_DIR } from './documents/documents.service';
import { NotificationsService } from './notifications/notifications.service';
import { MaintenanceService } from './maintenance/maintenance.service';
import { LeasesService } from './leases/leases.service';

describe('Phase 3.3 Remediation Security & Functional Regression Suite', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
  });

  describe('1. DTO Validation Enforcement (Billing, Users, Properties)', () => {
    it('accepts valid RecordPaymentDto methods and rejects WIRE_TRANSFER / invalid amounts / extra fields', async () => {
      for (const method of [
        PaymentMethod.ACH_BANK_TRANSFER,
        PaymentMethod.CREDIT_CARD,
        PaymentMethod.AUTO_PAY,
        PaymentMethod.CHECK,
        PaymentMethod.CASH,
      ]) {
        const dto = await validationPipe.transform(
          { tenantId: 'ten-1', amount: 1200, method, referenceNo: 'REF-1001' },
          { type: 'body', metatype: RecordPaymentDto },
        );
        expect(dto.method).toBe(method);
      }

      await expect(
        validationPipe.transform(
          { tenantId: 'ten-1', amount: 1200, method: 'WIRE_TRANSFER' },
          { type: 'body', metatype: RecordPaymentDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { tenantId: 'ten-1', amount: -50 },
          { type: 'body', metatype: RecordPaymentDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { tenantId: 'ten-1', amount: 500, roleOverride: 'SUPER_ADMIN' },
          { type: 'body', metatype: RecordPaymentDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('validates CreateInvoiceDto, UpdateInvoiceDto, and QuotePaymentDto strictly', async () => {
      await expect(
        validationPipe.transform(
          { leaseId: '', amount: 1000, dueDate: 'not-a-date' },
          { type: 'body', metatype: CreateInvoiceDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { status: 'INVALID_STATUS' },
          { type: 'body', metatype: UpdateInvoiceDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const quote = await validationPipe.transform(
        { amount: 1500, method: PaymentMethod.CREDIT_CARD },
        { type: 'body', metatype: QuotePaymentDto },
      );
      expect(quote.amount).toBe(1500);
    });

    it('validates CreateUserDto, UpdateUserDto, UpdateUserStatusDto, UpdatePropertyDto, UpdateUnitDto, AssignManagerDto', async () => {
      await expect(
        validationPipe.transform(
          { fullName: 'Bob', email: 'not-an-email' },
          { type: 'body', metatype: CreateUserDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { fullName: 'Bob', unknownField: true },
          { type: 'body', metatype: UpdateUserDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { status: 'DeletedForever' },
          { type: 'body', metatype: UpdateUserStatusDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { name: 'Valid Prop', companyId: 'spoof-comp' },
          { type: 'body', metatype: UpdatePropertyDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validationPipe.transform(
          { rentAmount: -10 },
          { type: 'body', metatype: UpdateUnitDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const validAssign = await validationPipe.transform(
        { managerId: 'mgr-1' },
        { type: 'body', metatype: AssignManagerDto },
      );
      expect(validAssign.managerId).toBe('mgr-1');
    });
  });

  describe('2. Billing Payment Security & Duplicate Reference Guard', () => {
    it('records authorized PM payment, notifies tenant user, and blocks duplicate referenceNo', async () => {
      const notificationsCreate = jest.fn().mockResolvedValue({ id: 'notif-1' });
      const notificationsMock = {
        createNotification: notificationsCreate,
      } as unknown as NotificationsService;

      const prismaMock: any = {
        tenant: {
          findFirst: jest.fn().mockResolvedValue({ id: 'ten-1', userId: 'user-ten-1', balance: 1500 }),
          update: jest.fn().mockResolvedValue({ id: 'ten-1', balance: 0 }),
        },
        rentPayment: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: 'pay-1',
            tenantId: 'ten-1',
            amount: 1500,
            status: PaymentStatus.PAID,
            method: PaymentMethod.ACH_BANK_TRANSFER,
            referenceNo: 'REF-UNIQUE-1',
          }),
        },
        rentInvoice: {
          findFirst: jest.fn(),
          findUnique: jest.fn(),
          update: jest.fn(),
        },
        $transaction: jest.fn(async (cb: any) => cb(prismaMock)),
      };

      const billing = new BillingService(prismaMock, notificationsMock);
      const res = await billing.recordPayment(
        { tenantId: 'ten-1', amount: 1500, method: PaymentMethod.ACH_BANK_TRANSFER, referenceNo: 'REF-UNIQUE-1' },
        'comp-1',
        undefined,
        'pm-1',
        'PROPERTY_MANAGER',
      );
      expect(res.payment.referenceNo).toBe('REF-UNIQUE-1');
      expect(notificationsCreate).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-ten-1', type: 'RENT_PAYMENT_RECORDED' }),
      );

      // Duplicate reference rejection
      prismaMock.rentPayment.findFirst.mockResolvedValueOnce({ id: 'pay-1' });
      await expect(
        billing.recordPayment(
          { tenantId: 'ten-1', amount: 500, method: PaymentMethod.ACH_BANK_TRANSFER, referenceNo: 'REF-UNIQUE-1' },
          'comp-1',
          undefined,
          'pm-1',
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects TENANT direct recordPayment and blocks cross-account invoice settlement', async () => {
      const prismaMock: any = {
        tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'ten-1', balance: 1000 }) },
        rentInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
        rentPayment: { findFirst: jest.fn().mockResolvedValue(null) },
        $transaction: jest.fn(async (cb: any) => cb(prismaMock)),
      };
      const billing = new BillingService(prismaMock);

      await expect(
        billing.recordPayment(
          { tenantId: 'ten-1', invoiceId: 'inv-1', amount: 1000 },
          'comp-1',
          'user-ten-1',
          undefined,
          'TENANT',
        ),
      ).rejects.toThrow(ForbiddenException);

      // Cross-account / unauthorized invoice attempt by PM returns NotFoundException
      await expect(
        billing.recordPayment(
          { tenantId: 'ten-1', invoiceId: 'inv-other-owner', amount: 1000 },
          'comp-1',
          undefined,
          'pm-1',
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('3. Public Registration Role Restriction', () => {
    it('blocks OWNER, PROPERTY_MANAGER, STAFF, SUPER_ADMIN self-signup and allows only TENANT without company auto-creation', async () => {
      const usersMock = {
        findByEmail: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async (d) => ({ id: 'u-1', ...d, avatar: null })),
      } as any;
      const jwtMock = { sign: jest.fn().mockReturnValue('tok') } as any;
      const prismaMock = { company: { create: jest.fn() } } as any;
      const auth = new AuthService(usersMock, jwtMock, prismaMock);

      for (const blocked of [
        UserRole.OWNER,
        UserRole.PROPERTY_MANAGER,
        UserRole.STAFF,
        UserRole.SUPER_ADMIN,
      ]) {
        await expect(
          auth.register({
            email: 'u@example.com',
            password: 'password123',
            fullName: 'User',
            role: blocked,
            companyName: 'Hijack Corp',
          }),
        ).rejects.toThrow(ForbiddenException);
      }
      expect(prismaMock.company.create).not.toHaveBeenCalled();

      const ok = await auth.register({
        email: 'tenant-signup@example.com',
        password: 'password123',
        fullName: 'Valid Tenant',
        role: UserRole.TENANT,
        companyName: 'Ignored Corp',
      });
      expect(ok.user.role).toBe(UserRole.TENANT);
      expect(usersMock.create).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.TENANT, companyId: undefined }),
      );
      expect(prismaMock.company.create).not.toHaveBeenCalled();
    });
  });

  describe('4. Property Details KYC PII Redaction & Owner Isolation', () => {
    it('redacts tenant KYC fields in PropertiesService.findOne and isolates Owner A from Owner B', async () => {
      const prismaMock: any = {
        property: {
          findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
            if (where.ownerId === 'owner-b' || where.id !== 'prop-a') return null;
            return {
              id: 'prop-a',
              name: 'Oak Ridge',
              ownerId: 'owner-a',
              units: [
                {
                  id: 'u-1',
                  unitNumber: '101',
                  leases: [
                    {
                      id: 'l-1',
                      tenant: {
                        id: 'ten-1',
                        name: 'Jane Doe',
                        email: 'jane@test.com',
                        phone: '555-1234',
                        status: 'Active',
                        idNumber: 'SSN-999-99-9999',
                        dob: '1990-01-01',
                        govIdFile: '/secret/gov.pdf',
                        incomeProofFile: '/secret/paystub.pdf',
                        monthlyIncome: '9000',
                        emergencyContact: 'Mom',
                      },
                    },
                  ],
                },
              ],
            };
          }),
        },
      };
      const service = new PropertiesService(prismaMock);

      const prop = await service.findOne('prop-a', 'comp-1', undefined, 'owner-a');
      const returnedTenant: any = prop.units[0].leases[0].tenant;
      expect(returnedTenant).toEqual({
        id: 'ten-1',
        name: 'Jane Doe',
        email: 'jane@test.com',
        phone: '555-1234',
        status: 'Active',
      });
      expect(returnedTenant.idNumber).toBeUndefined();
      expect(returnedTenant.govIdFile).toBeUndefined();
      expect(returnedTenant.incomeProofFile).toBeUndefined();
      expect(returnedTenant.monthlyIncome).toBeUndefined();

      await expect(service.findOne('prop-a', 'comp-1', undefined, 'owner-b')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('5. Documents Upload Failure Disk Cleanup', () => {
    it('removes transient uploaded disk file when uploadFile validation fails', async () => {
      mkdirSync(DOCUMENTS_UPLOAD_DIR, { recursive: true });
      const tempName = `test-orphan-${Date.now()}.pdf`;
      const tempPath = join(DOCUMENTS_UPLOAD_DIR, tempName);
      writeFileSync(tempPath, 'dummy pdf');

      const prismaMock: any = {
        property: { findFirst: jest.fn().mockResolvedValue(null) },
        storedDocument: { create: jest.fn() },
      };
      const service = new DocumentsService(prismaMock);

      await expect(
        service.uploadFile(
          { originalname: 'doc.pdf', filename: tempName, mimetype: 'application/pdf', size: 128 },
          { propertyId: 'foreign-prop', category: 'General' } as any,
          'comp-a',
          'pm-a',
          'PROPERTY_MANAGER',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(existsSync(tempPath)).toBe(false);
      if (existsSync(tempPath)) unlinkSync(tempPath);
    });
  });

  describe('6. DB-Backed Notifications Producer, Dedupe & Recipient Isolation', () => {
    it('dedupes unread notifications, isolates recipients, and notifies staff on work order dispatch & tenant on lease creation', async () => {
      const store: any[] = [];
      const prismaMock: any = {
        notification: {
          findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
            if (where.id) {
              return store.find((n) => n.id === where.id && n.userId === where.userId) || null;
            }
            return (
              store.find(
                (n) =>
                  n.userId === where.userId &&
                  n.type === where.type &&
                  n.title === where.title &&
                  n.message === where.message &&
                  n.read === false,
              ) || null
            );
          }),
          findMany: jest.fn().mockImplementation(async ({ where }: any) =>
            store.filter((n) => n.userId === where.userId),
          ),
          create: jest.fn().mockImplementation(async ({ data }: any) => {
            const row = { id: `n-${store.length + 1}`, read: false, createdAt: new Date(), ...data };
            store.push(row);
            return row;
          }),
          update: jest.fn().mockImplementation(async ({ where, data }: any) => {
            const row = store.find((n) => n.id === where.id);
            Object.assign(row, data);
            return row;
          }),
        },
        maintenanceRequest: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'req-1',
            propertyId: 'prop-1',
            title: 'Leaking pipe',
            property: { id: 'prop-1', companyId: 'comp-1' },
          }),
          update: jest.fn(),
        },
        user: {
          findFirst: jest.fn().mockResolvedValue({ id: 'staff-1' }),
        },
        propertyStaff: {
          findFirst: jest.fn().mockResolvedValue({ id: 'ps-1' }),
        },
        workOrder: {
          create: jest.fn().mockResolvedValue({ id: 'wo-1', requestId: 'req-1', assignedUserId: 'staff-1' }),
        },
        propertyUnit: {
          findFirst: jest.fn().mockResolvedValue({ id: 'u-1', unitNumber: '204' }),
          update: jest.fn(),
        },
        lease: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 'lease-1' }),
        },
        tenant: {
          findFirst: jest.fn().mockResolvedValue({ id: 'ten-1', userId: 'ten-user-1' }),
        },
        $transaction: jest.fn(async (cb: any) => cb(prismaMock)),
      };

      const notificationsService = new NotificationsService(prismaMock);
      const maintService = new MaintenanceService(prismaMock, notificationsService);
      const leasesService = new LeasesService(prismaMock, notificationsService);

      await maintService.dispatchWorkOrder(
        'req-1',
        { assignedUserId: 'staff-1', instructions: 'Fix sink' },
        'comp-1',
        'pm-1',
      );
      // Dispatching again quickly triggers dedupe
      await maintService.dispatchWorkOrder(
        'req-1',
        { assignedUserId: 'staff-1', instructions: 'Fix sink' },
        'comp-1',
        'pm-1',
      );

      await leasesService.create(
        {
          unitId: 'u-1',
          tenantId: 'ten-1',
          startDate: '2026-11-01',
          endDate: '2027-11-01',
          monthlyRent: 2000,
        },
        'comp-1',
        'pm-1',
      );

      const staffInbox = await notificationsService.findAllForUser('staff-1');
      expect(staffInbox.items).toHaveLength(1);
      expect(staffInbox.items[0].type).toBe('WORK_ORDER_ASSIGNED');

      const tenantInbox = await notificationsService.findAllForUser('ten-user-1');
      expect(tenantInbox.items).toHaveLength(1);
      expect(tenantInbox.items[0].type).toBe('LEASE_CREATED');

      // Other user cannot read or mark staff's notification read
      const intruderInbox = await notificationsService.findAllForUser('other-user');
      expect(intruderInbox.items).toHaveLength(0);
      await expect(
        notificationsService.markAsRead(staffInbox.items[0].id, 'other-user'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
