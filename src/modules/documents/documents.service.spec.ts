import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { PrismaService } from '../../database/prisma.service';

describe('DocumentsService (Company Isolation)', () => {
  let service: DocumentsService;
  let prismaMock: {
    storedDocument: { findMany: jest.Mock; findFirst: jest.Mock; delete: jest.Mock };
  };

  beforeEach(() => {
    prismaMock = {
      storedDocument: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        delete: jest.fn(),
      },
    };
    service = new DocumentsService(prismaMock as unknown as PrismaService);
  });

  it('scopes findAll() and delete() to caller companyId', async () => {
    await service.findAll('comp-a');
    expect(prismaMock.storedDocument.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'comp-a' } }),
    );

    await expect(service.remove('doc-b', 'comp-a')).rejects.toThrow(NotFoundException);
    expect(prismaMock.storedDocument.delete).not.toHaveBeenCalled();
  });

  it('rejects document upload without verified companyId', async () => {
    await expect(
      service.create({
        name: 'lease.pdf',
        category: 'Leases',
        fileUrl: 'https://example.com/lease.pdf',
        fileSize: '1 MB',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
