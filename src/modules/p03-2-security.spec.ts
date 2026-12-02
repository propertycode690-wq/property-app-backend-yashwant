import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PropertiesService } from './properties/properties.service';
import { TenantsService } from './tenants/tenants.service';

describe('P0.3.2 Security Remediation — Property Owner Clearing & TenantsService OWNER Scoping', () => {
  const createMockPrisma = () =>
    ({
      property: {
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'prop-1', name: 'Updated' }),
      },
      user: {
        findFirst: jest.fn(),
      },
      tenant: {
        findFirst: jest.fn(),
      },
      visitorPass: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'gp-1' }),
        update: jest.fn().mockResolvedValue({ id: 'gp-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'gp-1' }),
      },
      packageDelivery: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'pkg-1' }),
        update: jest.fn().mockResolvedValue({ id: 'pkg-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'pkg-1' }),
      },
    }) as any;

  describe('PropertiesService.update() — PROPERTY_MANAGER ownerId bypass prevention', () => {
    const existingProperty = {
      id: 'prop-1',
      companyId: 'comp-a',
      ownerId: 'owner-a',
      managerId: 'mgr-a',
      units: [],
    };

    it('preserves existing ownerId when ownerId is omitted by PROPERTY_MANAGER', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(existingProperty);
      const service = new PropertiesService(prisma);

      await service.update('prop-1', { name: 'Renamed Property' }, 'comp-a', 'mgr-a');

      expect(prisma.property.update).toHaveBeenCalledWith({
        where: { id: 'prop-1' },
        data: { name: 'Renamed Property' },
      });
    });

    it('rejects PROPERTY_MANAGER setting ownerId to another valid ID', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(existingProperty);
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { ownerId: 'owner-b' }, 'comp-a', 'mgr-a'),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.property.update).not.toHaveBeenCalled();
    });

    it('rejects PROPERTY_MANAGER setting ownerId to null', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(existingProperty);
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { ownerId: null as any }, 'comp-a', 'mgr-a'),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.property.update).not.toHaveBeenCalled();
    });

    it('rejects PROPERTY_MANAGER setting ownerId to empty string', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(existingProperty);
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { ownerId: '' }, 'comp-a', 'mgr-a'),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.property.update).not.toHaveBeenCalled();
    });

    it('preserves legitimate ADMIN / SUPER_ADMIN ownerId update and clear behavior', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue(existingProperty);
      prisma.user.findFirst.mockResolvedValue({ id: 'owner-b' });
      const service = new PropertiesService(prisma);

      await service.update('prop-1', { ownerId: 'owner-b' }, 'comp-a');

      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'owner-b', companyId: 'comp-a' },
        select: { id: true },
      });
      expect(prisma.property.update).toHaveBeenCalledWith({
        where: { id: 'prop-1' },
        data: { ownerId: 'owner-b' },
      });

      await service.update('prop-1', { ownerId: null as any }, 'comp-a');

      expect(prisma.property.update).toHaveBeenLastCalledWith({
        where: { id: 'prop-1' },
        data: { ownerId: null },
      });
    });
  });

  describe('TenantsService.buildServiceTenantFilter() — OWNER scoping across gate passes & packages', () => {
    const expectedOwnerTenantFilter = {
      leases: {
        some: {
          unit: {
            property: {
              companyId: 'comp-a',
              ownerId: 'owner-1',
            },
          },
        },
      },
    };

    it('scopes listGatePasses to authenticated OWNER id in Prisma query', async () => {
      const prisma = createMockPrisma();
      const service = new TenantsService(prisma);

      await service.listGatePasses('comp-a', { id: 'owner-1', role: 'OWNER' });

      expect(prisma.visitorPass.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'comp-a',
            tenant: expectedOwnerTenantFilter,
          },
        }),
      );
    });

    it('blocks OWNER from creating a gate pass for another owner tenant', async () => {
      const prisma = createMockPrisma();
      prisma.tenant.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await expect(
        service.createGatePass(
          {
            tenantId: 'ten-other-owner',
            visitorName: 'Guest',
            visitDate: '2026-12-15',
          },
          'comp-a',
          { id: 'owner-1', role: 'OWNER' },
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'ten-other-owner',
          ...expectedOwnerTenantFilter,
        },
      });
      expect(prisma.visitorPass.create).not.toHaveBeenCalled();
    });

    it('scopes updateGatePass and deleteGatePass to OWNER id in Prisma findFirst', async () => {
      const prisma = createMockPrisma();
      prisma.visitorPass.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await expect(
        service.updateGatePass('gp-other', { status: 'USED' }, 'comp-a', {
          id: 'owner-1',
          role: 'OWNER',
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.deleteGatePass('gp-other', 'comp-a', { id: 'owner-1', role: 'OWNER' }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.visitorPass.findFirst).toHaveBeenNthCalledWith(1, {
        where: {
          id: 'gp-other',
          companyId: 'comp-a',
          tenant: expectedOwnerTenantFilter,
        },
        include: { tenant: { select: { userId: true } } },
      });
      expect(prisma.visitorPass.findFirst).toHaveBeenNthCalledWith(2, {
        where: {
          id: 'gp-other',
          companyId: 'comp-a',
          tenant: expectedOwnerTenantFilter,
        },
        include: { tenant: { select: { userId: true } } },
      });
    });

    it('scopes listPackages, createPackage, updatePackage, and deletePackage to OWNER id', async () => {
      const prisma = createMockPrisma();
      prisma.tenant.findFirst.mockResolvedValue(null);
      prisma.packageDelivery.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await service.listPackages('comp-a', { id: 'owner-1', role: 'OWNER' });
      expect(prisma.packageDelivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'comp-a',
            tenant: expectedOwnerTenantFilter,
          },
        }),
      );

      await expect(
        service.createPackage(
          { tenantId: 'ten-other-owner', carrier: 'FedEx' },
          'comp-a',
          { id: 'owner-1', role: 'OWNER' },
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'ten-other-owner',
          ...expectedOwnerTenantFilter,
        },
      });
      expect(prisma.packageDelivery.create).not.toHaveBeenCalled();

      await expect(
        service.updatePackage('pkg-other', { status: 'COLLECTED' }, 'comp-a', {
          id: 'owner-1',
          role: 'OWNER',
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.deletePackage('pkg-other', 'comp-a', { id: 'owner-1', role: 'OWNER' }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.packageDelivery.findFirst).toHaveBeenLastCalledWith({
        where: {
          id: 'pkg-other',
          companyId: 'comp-a',
          tenant: expectedOwnerTenantFilter,
        },
      });
    });

    it('preserves PROPERTY_MANAGER and TENANT scoping on gate passes and packages', async () => {
      const prisma = createMockPrisma();
      const service = new TenantsService(prisma);

      await service.listGatePasses('comp-a', { id: 'mgr-1', role: 'PROPERTY_MANAGER' });
      expect(prisma.visitorPass.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'comp-a',
            tenant: {
              leases: {
                some: {
                  unit: {
                    property: { companyId: 'comp-a', managerId: 'mgr-1' },
                  },
                },
              },
            },
          },
        }),
      );

      await service.listPackages('comp-a', { id: 'usr-ten-1', role: 'TENANT' });
      expect(prisma.packageDelivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'comp-a',
            tenant: { userId: 'usr-ten-1' },
          },
        }),
      );
    });
  });
});
