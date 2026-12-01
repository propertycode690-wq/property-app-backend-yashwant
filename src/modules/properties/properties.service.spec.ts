import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PropertiesService } from './properties.service';
import { PrismaService } from '../../database/prisma.service';

describe('PropertiesService (IDOR & Company Isolation)', () => {
  let service: PropertiesService;
  let prismaMock: {
    property: {
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    propertyUnit: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      property: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
        delete: jest.fn(),
      },
      propertyUnit: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new PropertiesService(prismaMock as unknown as PrismaService);
  });

  it('rejects Company A viewing, updating, or deleting Company B property', async () => {
    await expect(service.findOne('prop-b', 'comp-a')).rejects.toThrow(NotFoundException);
    expect(prismaMock.property.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'prop-b', companyId: 'comp-a' } }),
    );

    await expect(service.update('prop-b', { name: 'Hacked' }, 'comp-a')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.delete('prop-b', 'comp-a')).rejects.toThrow(NotFoundException);
    expect(prismaMock.property.update).not.toHaveBeenCalled();
    expect(prismaMock.property.delete).not.toHaveBeenCalled();
  });

  it('rejects Company A listing or creating units under Company B property', async () => {
    await expect(service.getUnits('prop-b', 'comp-a')).rejects.toThrow(NotFoundException);
    await expect(
      service.createUnit('prop-b', { unitNumber: '999', rentAmount: 1000 } as never, 'comp-a'),
    ).rejects.toThrow(NotFoundException);
    expect(prismaMock.propertyUnit.create).not.toHaveBeenCalled();
  });

  it('rejects Company A updating or deleting Company B unit by unitId', async () => {
    await expect(service.updateUnit('unit-b', { rentAmount: 1 }, 'comp-a')).rejects.toThrow(
      NotFoundException,
    );
    expect(prismaMock.propertyUnit.findFirst).toHaveBeenCalledWith({
      where: { id: 'unit-b', property: { companyId: 'comp-a' } },
    });

    await expect(service.deleteUnit('unit-b', 'comp-a')).rejects.toThrow(NotFoundException);
    expect(prismaMock.propertyUnit.update).not.toHaveBeenCalled();
    expect(prismaMock.propertyUnit.delete).not.toHaveBeenCalled();
  });

  it('rejects property creation when verified company context is missing', async () => {
    await expect(
      service.create({ name: 'P', address: 'A', city: 'C', state: 'S', zip: 'Z' } as never),
    ).rejects.toThrow(ForbiddenException);
  });
});
