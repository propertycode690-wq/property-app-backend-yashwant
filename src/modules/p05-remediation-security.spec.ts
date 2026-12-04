jest.mock('../common/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: class MockJwtAuthGuard {},
}));

import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MaintenanceStatus, UnitStatus, UserRole } from '@prisma/client';
import { TenantsService } from './tenants/tenants.service';
import { MaintenanceController } from './maintenance/maintenance.controller';
import { MaintenanceService } from './maintenance/maintenance.service';

describe('P0.5 Remediation — Tenant Unit Assignment, PropertyStaff & Work Order Dispatch', () => {
  const createMockPrisma = () => {
    const tx: any = {
      user: {
        create: jest.fn().mockResolvedValue({
          id: 'staff-1',
          fullName: 'Tech One',
          email: 'tech1@example.com',
          role: UserRole.STAFF,
        }),
      },
      propertyStaff: {
        create: jest.fn().mockResolvedValue({ id: 'ps-1' }),
      },
      workOrder: {
        create: jest.fn().mockResolvedValue({ id: 'wo-1', status: MaintenanceStatus.SCHEDULED }),
      },
      maintenanceRequest: {
        update: jest.fn().mockResolvedValue({ id: 'req-1', status: MaintenanceStatus.SCHEDULED }),
      },
    };

    const prisma: any = {
      $transaction: jest.fn(async (cb: (t: any) => Promise<any>) => cb(tx)),
      __tx: tx,
      tenant: {
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'ten-1' }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'usr-ten-1' }),
      },
      property: {
        findFirst: jest.fn(),
      },
      propertyUnit: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'unit-1', status: UnitStatus.OCCUPIED }),
      },
      lease: {
        create: jest.fn().mockResolvedValue({ id: 'lease-1' }),
      },
      propertyStaff: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'ps-1' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      maintenanceRequest: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      workOrder: {
        findFirst: jest.fn(),
      },
    };
    return prisma;
  };

  describe('TenantsService.create() — unit assignment & manager scoping', () => {
    it('creates tenant and assigns unit under manager assigned property', async () => {
      const prisma = createMockPrisma();
      prisma.propertyUnit.findFirst.mockResolvedValue({ id: 'unit-1' });
      prisma.tenant.findFirst.mockResolvedValue({ id: 'ten-1', leases: [], payments: [] });
      const service = new TenantsService(prisma);

      await service.create(
        {
          firstName: 'Jane',
          lastName: 'Doe',
          email: 'jane@example.com',
          phone: '555-0199',
          propertyId: 'prop-1',
          unitId: 'unit-1',
        } as any,
        'comp-a',
        'mgr-1',
      );

      expect(prisma.propertyUnit.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'unit-1',
          property: { companyId: 'comp-a', managerId: 'mgr-1' },
        },
      });
      expect(prisma.lease.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ unitId: 'unit-1', tenantId: 'ten-1' }),
        }),
      );
      expect(prisma.propertyUnit.update).toHaveBeenCalledWith({
        where: { id: 'unit-1' },
        data: { status: UnitStatus.OCCUPIED },
      });
    });

    it('rejects propertyId + unitNumber when unit does not belong to manager property', async () => {
      const prisma = createMockPrisma();
      prisma.propertyUnit.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await expect(
        service.create(
          {
            firstName: 'Jane',
            lastName: 'Doe',
            email: 'jane2@example.com',
            phone: '555-0199',
            propertyId: 'prop-other-mgr',
            unitNumber: '101',
          } as any,
          'comp-a',
          'mgr-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.lease.create).not.toHaveBeenCalled();
    });
  });

  describe('MaintenanceService — PropertyStaff assignment', () => {
    it('allows PROPERTY_MANAGER to create STAFF and assign to assigned property', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue({ id: 'prop-1', companyId: 'comp-a', name: 'P1' });
      prisma.user.findFirst.mockResolvedValue({ id: 'staff-1', fullName: 'Tech One', email: 't@e.com' });
      prisma.propertyStaff.findUnique.mockResolvedValue(null);
      const service = new MaintenanceService(prisma);

      const created = await service.createStaff(
        { fullName: 'Tech One', email: 't@e.com', propertyId: 'prop-1' },
        'comp-a',
        'mgr-1',
      );
      expect(created.id).toBe('staff-1');
      expect(prisma.__tx.propertyStaff.create).toHaveBeenCalledWith({
        data: { companyId: 'comp-a', propertyId: 'prop-1', staffId: 'staff-1' },
      });

      await service.assignStaffToProperty({ propertyId: 'prop-1', staffId: 'staff-1' }, 'comp-a', 'mgr-1');
      expect(prisma.propertyStaff.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { companyId: 'comp-a', propertyId: 'prop-1', staffId: 'staff-1' },
        }),
      );
    });

    it('rejects duplicate, cross-company, non-STAFF, and unassigned-property assignments', async () => {
      const prisma = createMockPrisma();
      const service = new MaintenanceService(prisma);

      // 1. Unassigned property
      prisma.property.findFirst.mockResolvedValue(null);
      await expect(
        service.assignStaffToProperty({ propertyId: 'prop-other', staffId: 'staff-1' }, 'comp-a', 'mgr-1'),
      ).rejects.toThrow(NotFoundException);

      // 2. Non-STAFF or cross-company user
      prisma.property.findFirst.mockResolvedValue({ id: 'prop-1', companyId: 'comp-a', name: 'P1' });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.assignStaffToProperty({ propertyId: 'prop-1', staffId: 'non-staff-or-other-co' }, 'comp-a', 'mgr-1'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'non-staff-or-other-co', companyId: 'comp-a', role: UserRole.STAFF },
        select: { id: true, fullName: true, email: true },
      });

      // 3. Duplicate assignment
      prisma.user.findFirst.mockResolvedValue({ id: 'staff-1', fullName: 'Tech One', email: 't@e.com' });
      prisma.propertyStaff.findUnique.mockResolvedValue({ id: 'ps-existing' });
      await expect(
        service.assignStaffToProperty({ propertyId: 'prop-1', staffId: 'staff-1' }, 'comp-a', 'mgr-1'),
      ).rejects.toThrow(ConflictException);
      expect(prisma.propertyStaff.create).not.toHaveBeenCalled();
    });
  });

  describe('MaintenanceService.dispatchWorkOrder() — managerId, STAFF role & PropertyStaff checks', () => {
    it('succeeds for authorized manager dispatching to STAFF assigned to that property', async () => {
      const prisma = createMockPrisma();
      prisma.maintenanceRequest.findFirst.mockResolvedValue({
        id: 'req-1',
        propertyId: 'prop-1',
        property: { id: 'prop-1', companyId: 'comp-a' },
      });
      prisma.user.findFirst.mockResolvedValue({ id: 'staff-1' });
      prisma.propertyStaff.findFirst.mockResolvedValue({ id: 'ps-1' });
      const service = new MaintenanceService(prisma);
      const controller = new MaintenanceController(service);

      await controller.dispatchWorkOrder(
        'req-1',
        { assignedUserId: 'staff-1', instructions: 'Fix sink' } as any,
        { id: 'mgr-1', role: 'PROPERTY_MANAGER', companyId: 'comp-a' },
      );

      expect(prisma.maintenanceRequest.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'req-1',
          property: { companyId: 'comp-a', managerId: 'mgr-1' },
        },
        include: { property: { select: { id: true, companyId: true } } },
      });
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'staff-1', companyId: 'comp-a', role: UserRole.STAFF },
        select: { id: true },
      });
      expect(prisma.propertyStaff.findFirst).toHaveBeenCalledWith({
        where: { propertyId: 'prop-1', staffId: 'staff-1' },
        select: { id: true },
      });
      expect(prisma.__tx.workOrder.create).toHaveBeenCalled();
    });

    it('rejects dispatch to unassigned property, non-STAFF, or unassigned STAFF member', async () => {
      const prisma = createMockPrisma();
      const service = new MaintenanceService(prisma);

      // 1. Unassigned property
      prisma.maintenanceRequest.findFirst.mockResolvedValue(null);
      await expect(
        service.dispatchWorkOrder('req-other-mgr', { assignedUserId: 'staff-1' }, 'comp-a', 'mgr-1'),
      ).rejects.toThrow(NotFoundException);

      // 2. Non-STAFF or cross-company user
      prisma.maintenanceRequest.findFirst.mockResolvedValue({
        id: 'req-1',
        propertyId: 'prop-1',
        property: { id: 'prop-1', companyId: 'comp-a' },
      });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.dispatchWorkOrder('req-1', { assignedUserId: 'tenant-or-co-b' }, 'comp-a', 'mgr-1'),
      ).rejects.toThrow(NotFoundException);

      // 3. STAFF not assigned to that property
      prisma.user.findFirst.mockResolvedValue({ id: 'staff-2' });
      prisma.propertyStaff.findFirst.mockResolvedValue(null);
      await expect(
        service.dispatchWorkOrder('req-1', { assignedUserId: 'staff-2' }, 'comp-a', 'mgr-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.__tx.workOrder.create).not.toHaveBeenCalled();
    });

    it('preserves SUPER_ADMIN dispatch without managerId filter', async () => {
      const prisma = createMockPrisma();
      prisma.maintenanceRequest.findFirst.mockResolvedValue({
        id: 'req-1',
        propertyId: 'prop-1',
        property: { id: 'prop-1', companyId: 'comp-a' },
      });
      prisma.user.findFirst.mockResolvedValue({ id: 'staff-1' });
      prisma.propertyStaff.findFirst.mockResolvedValue({ id: 'ps-1' });
      const service = new MaintenanceService(prisma);

      await service.dispatchWorkOrder('req-1', { assignedUserId: 'staff-1' }, 'comp-a');
      expect(prisma.maintenanceRequest.findFirst).toHaveBeenCalledWith({
        where: { id: 'req-1', property: { companyId: 'comp-a' } },
        include: { property: { select: { id: true, companyId: true } } },
      });
      expect(prisma.__tx.workOrder.create).toHaveBeenCalled();
    });
  });
});
