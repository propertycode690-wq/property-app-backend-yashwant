import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { PrismaService } from '../../database/prisma.service';

describe('TenantsService (Company Isolation)', () => {
  let service: TenantsService;
  let prismaMock: {
    tenant: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      tenant: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new TenantsService(prismaMock as unknown as PrismaService);
  });

  it('scopes findAll() to the caller companyId via user or lease property', async () => {
    await service.findAll('comp-a');

    expect(prismaMock.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { companyId: 'comp-a' },
            { user: { companyId: 'comp-a' } },
            { leases: { some: { unit: { property: { companyId: 'comp-a' } } } } },
          ],
        },
      }),
    );
  });

  it('throws NotFoundException when Company A requests Company B tenant details, update, or delete', async () => {
    prismaMock.tenant.findFirst.mockResolvedValue(null);

    await expect(service.findOne('tenant-b', 'comp-a')).rejects.toThrow(NotFoundException);
    await expect(service.update('tenant-b', { phone: '555' }, 'comp-a')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.delete('tenant-b', 'comp-a')).rejects.toThrow(NotFoundException);

    expect(prismaMock.tenant.update).not.toHaveBeenCalled();
    expect(prismaMock.tenant.delete).not.toHaveBeenCalled();
  });

  it('rejects tenant creation when verified companyId is missing', async () => {
    await expect(
      service.create({
        firstName: 'Jane',
        lastName: 'Doe',
        email: 'jane@example.com',
        phone: '1234567890',
      } as never),
    ).rejects.toThrow(ForbiddenException);
  });
});
