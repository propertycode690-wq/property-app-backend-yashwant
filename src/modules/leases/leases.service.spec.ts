import { NotFoundException } from '@nestjs/common';
import { LeaseStatus } from '@prisma/client';
import { LeasesService } from './leases.service';
import { PrismaService } from '../../database/prisma.service';

describe('LeasesService (Company Isolation)', () => {
  let service: LeasesService;
  let prismaMock: {
    lease: { findMany: jest.Mock; findFirst: jest.Mock; update: jest.Mock; delete: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      lease: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn(async (cb) =>
        cb({
          propertyUnit: { findFirst: jest.fn().mockResolvedValue(null), update: jest.fn() },
          tenant: { findFirst: jest.fn().mockResolvedValue(null) },
          lease: { create: jest.fn(), update: jest.fn(), delete: jest.fn() },
        }),
      ),
    };
    service = new LeasesService(prismaMock as unknown as PrismaService);
  });

  it('scopes findAll() to caller companyId', async () => {
    await service.findAll('comp-a');
    expect(prismaMock.lease.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { unit: { property: { companyId: 'comp-a' } } },
      }),
    );
  });

  it('blocks creating, updating, or deleting Company B leases', async () => {
    await expect(
      service.create(
        {
          unitId: 'unit-b',
          tenantId: 'tenant-b',
          startDate: '2026-01-01',
          endDate: '2027-01-01',
          monthlyRent: 1500,
        },
        'comp-a',
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.updateStatus('lease-b', LeaseStatus.TERMINATED, 'comp-a'),
    ).rejects.toThrow(NotFoundException);

    await expect(service.remove('lease-b', 'comp-a')).rejects.toThrow(NotFoundException);
  });
});
