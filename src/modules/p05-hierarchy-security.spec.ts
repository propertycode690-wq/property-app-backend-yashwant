jest.mock('../common/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: class MockJwtAuthGuard {},
}));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PropertiesService } from './properties/properties.service';
import { TenantsService } from './tenants/tenants.service';
import { MaintenanceService } from './maintenance/maintenance.service';
import { UsersService } from './users/users.service';

describe('P0.5 Property Hierarchy — SUPER_ADMIN / OWNER -> PROPERTY_MANAGER -> TENANTS + STAFF', () => {
  const createMockPrisma = () =>
    ({
      property: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'prop-new', units: [] }),
        update: jest.fn().mockResolvedValue({ id: 'prop-1', managerId: 'mgr-1', manager: 'Mgr One' }),
        delete: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'usr-new', ...data })),
      },
      tenant: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'ten-new' }),
      },
      propertyUnit: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      lease: {
        create: jest.fn(),
      },
      maintenanceRequest: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    }) as any;

  describe('SUPER_ADMIN / OWNER property creation & manager assignment', () => {
    it('locks ownerId to authenticated OWNER on create and rejects cross-owner creation', async () => {
      const prisma = createMockPrisma();
      const service = new PropertiesService(prisma);

      await expect(
        service.create(
          { name: 'Tower A', address: '1 Main', ownerId: 'other-owner' } as any,
          'comp-a',
          undefined,
          'owner-1',
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.property.create).not.toHaveBeenCalled();

      await service.create(
        { name: 'Tower A', address: '1 Main' } as any,
        'comp-a',
        undefined,
        'owner-1',
      );
      expect(prisma.property.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            companyId: 'comp-a',
            ownerId: 'owner-1',
          }),
        }),
      );
    });

    it('allows OWNER to assign, change, and remove PROPERTY_MANAGER on owned property', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        companyId: 'comp-a',
        ownerId: 'owner-1',
        units: [],
      });
      prisma.user.findFirst.mockResolvedValue({ id: 'mgr-1', fullName: 'Manager One' });
      const service = new PropertiesService(prisma);

      await service.assignManager('prop-1', 'mgr-1', 'comp-a', 'owner-1');
      expect(prisma.property.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'prop-1', companyId: 'comp-a', ownerId: 'owner-1' },
        }),
      );
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'mgr-1', companyId: 'comp-a', role: UserRole.PROPERTY_MANAGER },
        select: { id: true, fullName: true },
      });
      expect(prisma.property.update).toHaveBeenCalledWith({
        where: { id: 'prop-1' },
        data: { managerId: 'mgr-1', manager: 'Manager One' },
      });

      await service.assignManager('prop-1', null, 'comp-a', 'owner-1');
      expect(prisma.property.update).toHaveBeenLastCalledWith({
        where: { id: 'prop-1' },
        data: { managerId: null, manager: null },
      });
    });

    it('rejects assigning a non-PROPERTY_MANAGER or cross-owner property assignment', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(null);
      const service = new PropertiesService(prisma);

      await expect(
        service.assignManager('prop-other', 'mgr-1', 'comp-a', 'owner-1'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.property.update).not.toHaveBeenCalled();

      prisma.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        companyId: 'comp-a',
        ownerId: 'owner-1',
        units: [],
      });
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(
        service.assignManager('prop-1', 'staff-not-mgr', 'comp-a', 'owner-1'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.property.update).not.toHaveBeenCalled();
    });

    it('prevents OWNER from reassigning or clearing ownerId via update()', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        companyId: 'comp-a',
        ownerId: 'owner-1',
        units: [],
      });
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { ownerId: 'owner-2' }, 'comp-a', undefined, 'owner-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.property.update).not.toHaveBeenCalled();
    });
  });

  describe('PROPERTY_MANAGER, OWNER, TENANT, and STAFF hierarchy scoping', () => {
    it('denies PROPERTY_MANAGER access after manager assignment is removed', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(null);
      const service = new PropertiesService(prisma);

      await expect(service.findOne('prop-1', 'comp-a', 'mgr-removed')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.property.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'prop-1', companyId: 'comp-a', managerId: 'mgr-removed' },
        }),
      );
    });

    it('scopes OWNER tenant list to owned properties in TenantsService.findAll()', async () => {
      const prisma = createMockPrisma();
      const service = new TenantsService(prisma);

      await service.findAll('comp-a', undefined, 'owner-1');
      expect(prisma.tenant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            leases: {
              some: {
                unit: {
                  property: { companyId: 'comp-a', ownerId: 'owner-1' },
                },
              },
            },
          },
        }),
      );
    });

    it('allows PROPERTY_MANAGER to create STAFF and filters STAFF maintenance to assigned workOrders', async () => {
      const prisma = createMockPrisma();
      const usersService = new UsersService(prisma);
      await usersService.createForCompany(
        'comp-a',
        { fullName: 'Tech One', email: 'tech1@example.com', role: 'STAFF' },
        'PROPERTY_MANAGER',
      );
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ companyId: 'comp-a', role: UserRole.STAFF }),
        }),
      );

      const maintenanceService = new MaintenanceService(prisma);
      await maintenanceService.findAll('comp-a', undefined, undefined, undefined, 'staff-1');
      expect(prisma.maintenanceRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            property: { companyId: 'comp-a' },
            workOrders: { some: { assignedUserId: 'staff-1' } },
          },
        }),
      );
    });
  });
});
