import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(companyId?: string) {
    return this.prisma.storedDocument.findMany({
      where: companyId ? { companyId } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(dto: {
    companyId?: string;
    name: string;
    category: string;
    propertyName?: string;
    fileUrl: string;
    fileSize: string;
  }) {
    if (!dto.companyId) {
      throw new ForbiddenException('Verified company context is required to upload a document');
    }

    return this.prisma.storedDocument.create({
      data: {
        companyId: dto.companyId,
        name: dto.name,
        category: dto.category,
        propertyName: dto.propertyName || null,
        fileUrl: dto.fileUrl,
        fileSize: dto.fileSize,
      },
    });
  }

  async remove(id: string, companyId?: string) {
    const existing = await this.prisma.storedDocument.findFirst({
      where: companyId ? { id, companyId } : { id },
    });
    if (!existing) throw new NotFoundException('Document not found');
    await this.prisma.storedDocument.delete({ where: { id } });
    return { deleted: true, id };
  }
}
