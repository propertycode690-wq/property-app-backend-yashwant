import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { BillingService } from './billing.service';
import { PrismaService } from '../../database/prisma.service';

describe('BillingService (Company Isolation)', () => {
  let service: BillingService;
  let prismaMock: {
    lease: { findFirst: jest.Mock };
    rentInvoice: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      lease: { findFirst: jest.fn().mockResolvedValue(null) },
      rentInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb) =>
        cb({
          tenant: { findFirst: jest.fn().mockResolvedValue(null) },
          rentInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
        }),
      ),
    };
    service = new BillingService(prismaMock as unknown as PrismaService);
  });

  it('blocks creating invoice on Company B lease or previewing Company B late fee', async () => {
    await expect(
      service.createInvoice({ leaseId: 'lease-b', amount: 1500, dueDate: '2026-12-01' }, 'comp-a'),
    ).rejects.toThrow(NotFoundException);

    await expect(service.previewLateFee('inv-b', 'comp-a')).rejects.toThrow(NotFoundException);
  });

  it('blocks recording payment on Company B tenant', async () => {
    await expect(
      service.recordPayment({ tenantId: 'tenant-b', amount: 500 }, 'comp-a'),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects owner summary without verified companyId', async () => {
    await expect(service.getOwnerFinancialSummary(undefined)).rejects.toThrow(ForbiddenException);
  });
});
