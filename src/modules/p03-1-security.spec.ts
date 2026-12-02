import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TenantsService } from './tenants/tenants.service';
import { PropertiesService } from './properties/properties.service';

describe('P0.3.1 Security Remediation — Tenant Isolation & Property Update Ownership', () => {
  const createMockPrisma = () =>
    ({
      tenant: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'ten-new' }),
        update: jest.fn(),
        delete: jest.fn(),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'usr-new' }),
      },
      property: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      propertyUnit: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'unit-1' }),
      },
      lease: {
        create: jest.fn().mockResolvedValue({ id: 'lease-1' }),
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

  describe('TenantsService.create() — companyId persistence & managerId scoping', () => {
    it('sets companyId on both user.create and tenant.create when companyId is provided', async () => {
      const prisma = createMockPrisma();
      prisma.tenant.findFirst.mockResolvedValue({ id: 'ten-new', leases: [], payments: [] });
      const service = new TenantsService(prisma);

      await service.create(
        {
          firstName: 'Alice',
          lastName: 'Smith',
          email: 'alice@example.com',
          phone: '555-0100',
        } as any,
        'comp-a',
      );

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'alice@example.com',
            companyId: 'comp-a',
          }),
        }),
      );
      expect(prisma.tenant.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            companyId: 'comp-a',
            email: 'alice@example.com',
          }),
        }),
      );
    });

    it('infers resolvedCompanyId from unitId for SUPER_ADMIN and persists it on user, tenant, and unit check', async () => {
      const prisma = createMockPrisma();
      prisma.propertyUnit.findUnique.mockResolvedValue({
        id: 'unit-1',
        property: { companyId: 'comp-inferred' },
      });
      prisma.propertyUnit.findFirst.mockResolvedValue({ id: 'unit-1' });
      prisma.tenant.findFirst.mockResolvedValue({ id: 'ten-new', leases: [], payments: [] });
      const service = new TenantsService(prisma);

      await service.create(
        {
          firstName: 'Bob',
          lastName: 'Jones',
          email: 'bob@example.com',
          phone: '555-0101',
          unitId: 'unit-1',
        } as any,
        undefined,
      );

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ companyId: 'comp-inferred' }),
        }),
      );
      expect(prisma.tenant.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ companyId: 'comp-inferred' }),
        }),
      );
      expect(prisma.propertyUnit.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'unit-1',
          property: { companyId: 'comp-inferred' },
        },
      });
    });

    it('enforces managerId on propertyUnit.findFirst when PROPERTY_MANAGER creates a tenant with unitId', async () => {
      const prisma = createMockPrisma();
      prisma.propertyUnit.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await expect(
        service.create(
          {
            firstName: 'Carol',
            lastName: 'Lee',
            email: 'carol@example.com',
            phone: '555-0102',
            unitId: 'unit-other-mgr',
          } as any,
          'comp-a',
          'mgr-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.propertyUnit.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'unit-other-mgr',
          property: { companyId: 'comp-a', managerId: 'mgr-1' },
        },
      });
    });
  });

  describe('TenantsService Gate Passes & Packages — managerId / ownerId / tenant scoping', () => {
    it('scopes listGatePasses to managerId for PROPERTY_MANAGER', async () => {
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
    });

    it('rejects createGatePass when PROPERTY_MANAGER targets a tenant outside their managed properties', async () => {
      const prisma = createMockPrisma();
      prisma.tenant.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await expect(
        service.createGatePass(
          {
            tenantId: 'ten-unmanaged',
            visitorName: 'Visitor',
            visitDate: '2026-12-10',
          },
          'comp-a',
          { id: 'mgr-1', role: 'PROPERTY_MANAGER' },
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'ten-unmanaged',
          leases: {
            some: {
              unit: {
                property: { companyId: 'comp-a', managerId: 'mgr-1' },
              },
            },
          },
        },
      });
    });

    it('scopes updateGatePass and deleteGatePass to managerId for PROPERTY_MANAGER', async () => {
      const prisma = createMockPrisma();
      prisma.visitorPass.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await expect(
        service.updateGatePass('gp-1', { status: 'USED' }, 'comp-a', {
          id: 'mgr-1',
          role: 'PROPERTY_MANAGER',
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.deleteGatePass('gp-1', 'comp-a', { id: 'mgr-1', role: 'PROPERTY_MANAGER' }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.visitorPass.findFirst).toHaveBeenNthCalledWith(1, {
        where: {
          id: 'gp-1',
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
        include: { tenant: { select: { userId: true } } },
      });
      expect(prisma.visitorPass.findFirst).toHaveBeenNthCalledWith(2, {
        where: {
          id: 'gp-1',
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
        include: { tenant: { select: { userId: true } } },
      });
    });

    it('scopes listPackages, createPackage, updatePackage, and deletePackage to managerId for PROPERTY_MANAGER', async () => {
      const prisma = createMockPrisma();
      prisma.tenant.findFirst.mockResolvedValue(null);
      prisma.packageDelivery.findFirst.mockResolvedValue(null);
      const service = new TenantsService(prisma);

      await service.listPackages('comp-a', { id: 'mgr-1', role: 'PROPERTY_MANAGER' });
      expect(prisma.packageDelivery.findMany).toHaveBeenCalledWith(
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

      await expect(
        service.createPackage(
          { tenantId: 'ten-unmanaged', carrier: 'UPS' },
          'comp-a',
          { id: 'mgr-1', role: 'PROPERTY_MANAGER' },
        ),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.updatePackage('pkg-1', { status: 'COLLECTED' }, 'comp-a', {
          id: 'mgr-1',
          role: 'PROPERTY_MANAGER',
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.deletePackage('pkg-1', 'comp-a', { id: 'mgr-1', role: 'PROPERTY_MANAGER' }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.packageDelivery.findFirst).toHaveBeenLastCalledWith({
        where: {
          id: 'pkg-1',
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
      });
    });
  });

  describe('PropertiesService.update() — managerId/ownerId company validation & ownership protection', () => {
    it('rejects cross-company managerId on update', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        companyId: 'comp-a',
        ownerId: 'owner-a',
        managerId: 'mgr-a',
        units: [],
      });
      prisma.user.findFirst.mockResolvedValue(null);
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { managerId: 'mgr-comp-b' }, 'comp-a'),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'mgr-comp-b', companyId: 'comp-a' },
        select: { id: true },
      });
      expect(prisma.property.update).not.toHaveBeenCalled();
    });

    it('rejects cross-company ownerId on update', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        companyId: 'comp-a',
        ownerId: 'owner-a',
        managerId: 'mgr-a',
        units: [],
      });
      prisma.user.findFirst.mockResolvedValue(null);
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { ownerId: 'owner-comp-b' }, 'comp-a'),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'owner-comp-b', companyId: 'comp-a' },
        select: { id: true },
      });
      expect(prisma.property.update).not.toHaveBeenCalled();
    });

    it('blocks PROPERTY_MANAGER from reassigning property ownerId on update', async () => {
      const prisma = createMockPrisma();
      prisma.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        companyId: 'comp-a',
        ownerId: 'owner-a',
        managerId: 'mgr-a',
        units: [],
      });
      const service = new PropertiesService(prisma);

      await expect(
        service.update('prop-1', { ownerId: 'owner-other' }, 'comp-a', 'mgr-a'),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.property.update).not.toHaveBeenCalled();
    });
  });
});
