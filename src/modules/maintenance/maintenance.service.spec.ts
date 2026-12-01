import { NotFoundException } from '@nestjs/common';
import { MaintenanceStatus } from '@prisma/client';
import { MaintenanceService } from './maintenance.service';
import { PrismaService } from '../../database/prisma.service';

describe('MaintenanceService (Company Isolation)', () => {
  let service: MaintenanceService;
  let prismaMock: {
    property: { findFirst: jest.Mock };
    maintenanceRequest: { findMany: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
  };

  beforeEach(() => {
    prismaMock = {
      property: { findFirst: jest.fn().mockResolvedValue(null) },
      maintenanceRequest: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
    };
    service = new MaintenanceService(prismaMock as unknown as PrismaService);
  });

  it('scopes findAll() to caller companyId', async () => {
    await service.findAll('comp-a');
    expect(prismaMock.maintenanceRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { property: { companyId: 'comp-a' } } }),
    );
  });

  it('blocks creating, updating, or dispatching work orders on Company B properties/requests', async () => {
    await expect(
      service.create({ propertyId: 'prop-b', title: 'Leak', description: 'Pipe' }, 'comp-a'),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.updateStatus('req-b', MaintenanceStatus.COMPLETED, 'comp-a'),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.dispatchWorkOrder('req-b', { instructions: 'Fix' }, 'comp-a'),
    ).rejects.toThrow(NotFoundException);
  });
});
