import { ForbiddenException } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { PrismaService } from '../../database/prisma.service';

describe('SettingsService (Company Isolation)', () => {
  let service: SettingsService;
  let prismaMock: {
    company: { findUnique: jest.Mock };
    companySetting: { upsert: jest.Mock };
  };

  beforeEach(() => {
    prismaMock = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'comp-a',
          name: 'Company A',
          plan: 'PRO',
          status: 'ACTIVE',
          settings: null,
        }),
      },
      companySetting: { upsert: jest.fn() },
    };
    service = new SettingsService(prismaMock as unknown as PrismaService);
  });

  it('rejects settings read or update when companyId is missing', async () => {
    await expect(service.getForCompany(undefined)).rejects.toThrow(ForbiddenException);
    await expect(service.updateForCompany(undefined, { gracePeriodDays: 7 })).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('queries settings strictly for the verified companyId', async () => {
    const res = await service.getForCompany('comp-a');
    expect(prismaMock.company.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'comp-a' } }),
    );
    expect(res.companyId).toBe('comp-a');
  });
});
