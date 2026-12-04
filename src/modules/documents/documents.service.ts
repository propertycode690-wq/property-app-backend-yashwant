import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createReadStream, existsSync, mkdirSync, unlinkSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../../database/prisma.service';
import { CreateDocumentDto, UploadDocumentDto } from './dto/document.dto';

export interface UploadedMulterFile {
  originalname: string;
  filename: string;
  mimetype: string;
  size: number;
}

export const DOCUMENTS_UPLOAD_DIR = join(process.cwd(), 'uploads', 'documents');

export function ensureDocumentsUploadDir(): void {
  if (!existsSync(DOCUMENTS_UPLOAD_DIR)) {
    mkdirSync(DOCUMENTS_UPLOAD_DIR, { recursive: true });
  }
}

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  private buildOwnerOrManagerScope(
    companyId?: string,
    user?: { id?: string; role?: string },
  ): Prisma.StoredDocumentWhereInput | null {
    const role = user?.role?.toUpperCase();
    if (!user?.id || (role !== 'OWNER' && role !== 'PROPERTY_MANAGER')) {
      return null;
    }

    const propFilter: Prisma.PropertyWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(role === 'OWNER' ? { ownerId: user.id } : { managerId: user.id }),
    };

    return {
      OR: [
        { property: propFilter },
        { lease: { unit: { property: propFilter } } },
        { tenant: { leases: { some: { unit: { property: propFilter } } } } },
        { uploadedByUserId: user.id },
      ],
    };
  }

  async findAll(companyId?: string, user?: { id?: string; role?: string }) {
    const where: Prisma.StoredDocumentWhereInput = {};
    if (companyId) {
      where.companyId = companyId;
    }

    if (user?.role?.toUpperCase() === 'TENANT' && user.id) {
      where.OR = [
        { tenant: { userId: user.id } },
        { lease: { tenant: { userId: user.id } } },
        { uploadedByUserId: user.id },
        {
          category: { in: ['Policy', 'Policies', 'Notice', 'Notices'] },
          property: {
            units: { some: { leases: { some: { tenant: { userId: user.id } } } } },
          },
        },
      ];
    } else {
      const scoped = this.buildOwnerOrManagerScope(companyId, user);
      if (scoped?.OR) {
        where.OR = scoped.OR;
      }
    }

    return this.prisma.storedDocument.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  private async validateDocumentRefs(
    companyId: string,
    refs: { propertyId?: string; tenantId?: string; leaseId?: string; category?: string },
    uploadedByUserId?: string,
    actorRole?: string,
  ): Promise<{ resolvedTenantId: string | null }> {
    const normalizedRole = actorRole?.toUpperCase();
    const isTenant = normalizedRole === 'TENANT';
    const ownerId = normalizedRole === 'OWNER' ? uploadedByUserId : undefined;
    const managerId = normalizedRole === 'PROPERTY_MANAGER' ? uploadedByUserId : undefined;
    if (isTenant) {
      const cat = (refs.category || '').trim().toLowerCase();
      if (['policy', 'policies', 'notice', 'notices'].includes(cat)) {
        throw new ForbiddenException('Tenants cannot upload policy or notice documents');
      }
    }

    let ownTenantId: string | null = null;
    if (isTenant && uploadedByUserId) {
      const ownTenant = await this.prisma.tenant.findFirst({
        where: { userId: uploadedByUserId },
        select: { id: true },
      });
      if (!ownTenant) {
        throw new ForbiddenException('Tenant profile is required to upload documents');
      }
      ownTenantId = ownTenant.id;
      if (refs.tenantId && refs.tenantId !== ownTenant.id) {
        throw new ForbiddenException('Tenants can only attach documents to their own tenant profile');
      }
    }

    const basePropertyScope: Prisma.PropertyWhereInput = {
      companyId,
      ...(ownerId ? { ownerId } : {}),
      ...(managerId ? { managerId } : {}),
    };
    const tenantScopedPropertyWhere: Prisma.PropertyWhereInput = {
      ...basePropertyScope,
      ...(isTenant && ownTenantId
        ? { units: { some: { leases: { some: { tenantId: ownTenantId } } } } }
        : {}),
    };

    if (refs.propertyId) {
      const prop = await this.prisma.property.findFirst({
        where: { id: refs.propertyId, ...tenantScopedPropertyWhere },
        select: { id: true },
      });
      if (!prop) throw new NotFoundException('Referenced property not found in authorized scope');
    }
    if (refs.tenantId) {
      const tenant = await this.prisma.tenant.findFirst({
        where: ownerId || managerId
          ? {
              id: refs.tenantId,
              leases: { some: { unit: { property: basePropertyScope } } },
            }
          : {
              id: refs.tenantId,
              OR: [
                { companyId },
                { user: { companyId } },
                { leases: { some: { unit: { property: { companyId } } } } },
              ],
            },
        select: { id: true },
      });
      if (!tenant) throw new NotFoundException('Referenced tenant not found in authorized scope');
    }
    if (refs.leaseId) {
      const lease = await this.prisma.lease.findFirst({
        where: {
          id: refs.leaseId,
          unit: { property: basePropertyScope },
          ...(isTenant && uploadedByUserId ? { tenant: { userId: uploadedByUserId } } : {}),
        },
        select: { id: true },
      });
      if (!lease) throw new NotFoundException('Referenced lease not found in authorized scope');
    }

    return { resolvedTenantId: isTenant ? ownTenantId : refs.tenantId || null };
  }

  async create(dto: CreateDocumentDto, uploadedByUserId?: string, actorRole?: string) {
    if (!dto.companyId) {
      throw new ForbiddenException('Verified company context is required to upload a document');
    }
    const { resolvedTenantId } = await this.validateDocumentRefs(
      dto.companyId,
      dto,
      uploadedByUserId,
      actorRole,
    );

    return this.prisma.storedDocument.create({
      data: {
        companyId: dto.companyId,
        propertyId: dto.propertyId || null,
        tenantId: resolvedTenantId,
        leaseId: dto.leaseId || null,
        uploadedByUserId: uploadedByUserId || null,
        name: dto.name,
        category: dto.category,
        propertyName: dto.propertyName || null,
        fileUrl: dto.fileUrl,
        fileSize: dto.fileSize,
      },
    });
  }

  private cleanupOrphanedFile(file?: UploadedMulterFile) {
    if (!file?.filename) return;
    const diskPath = join(DOCUMENTS_UPLOAD_DIR, file.filename);
    if (existsSync(diskPath)) {
      try {
        unlinkSync(diskPath);
      } catch {
        // Ignore cleanup errors for transient files
      }
    }
  }

  async uploadFile(
    file: UploadedMulterFile,
    dto: UploadDocumentDto,
    companyId?: string,
    uploadedByUserId?: string,
    actorRole?: string,
  ) {
    if (!companyId) {
      this.cleanupOrphanedFile(file);
      throw new ForbiddenException('Verified company context is required to upload a document');
    }
    if (!file) {
      throw new BadRequestException('A file is required');
    }

    try {
      const { resolvedTenantId } = await this.validateDocumentRefs(
        companyId,
        dto,
        uploadedByUserId,
        actorRole,
      );

      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      const formattedSize = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;

      const created = await this.prisma.storedDocument.create({
        data: {
          companyId,
          propertyId: dto.propertyId || null,
          tenantId: resolvedTenantId,
          leaseId: dto.leaseId || null,
          uploadedByUserId: uploadedByUserId || null,
          name: dto.name?.trim() || file.originalname,
          category: dto.category?.trim() || 'General',
          propertyName: dto.propertyName || null,
          fileUrl: '',
          storageKey: file.filename,
          mimeType: file.mimetype || 'application/pdf',
          fileSize: formattedSize,
        },
      });

      return await this.prisma.storedDocument.update({
        where: { id: created.id },
        data: { fileUrl: `/api/v1/documents/${created.id}/download` },
      });
    } catch (error) {
      this.cleanupOrphanedFile(file);
      throw error;
    }
  }

  async getDownloadStream(
    id: string,
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    const scoped = this.buildOwnerOrManagerScope(companyId, user);
    const where: Prisma.StoredDocumentWhereInput = {
      id,
      ...(companyId ? { companyId } : {}),
      ...(scoped?.OR ? { OR: scoped.OR } : {}),
    };
    const doc = await this.prisma.storedDocument.findFirst({
      where,
      include: {
        tenant: { select: { userId: true } },
        lease: { include: { tenant: { select: { userId: true } } } },
        property: {
          select: {
            units: {
              select: {
                leases: {
                  where: user?.id ? { tenant: { userId: user.id } } : undefined,
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    if (user?.role?.toUpperCase() === 'TENANT' && user.id) {
      const isLeasedPropertyNotice =
        ['Policy', 'Policies', 'Notice', 'Notices'].includes(doc.category) &&
        Boolean(doc.property?.units?.some((u) => (u.leases?.length ?? 0) > 0));
      const isOwner =
        doc.tenant?.userId === user.id ||
        doc.lease?.tenant?.userId === user.id ||
        doc.uploadedByUserId === user.id ||
        isLeasedPropertyNotice;
      if (!isOwner) {
        throw new ForbiddenException('You do not have permission to access this document');
      }
    }

    if (!doc.storageKey) {
      throw new NotFoundException('No binary file is stored for this document');
    }

    const filePath = join(DOCUMENTS_UPLOAD_DIR, doc.storageKey);
    if (!existsSync(filePath)) {
      throw new NotFoundException('Stored file not found on disk');
    }

    return {
      stream: createReadStream(filePath),
      filename: doc.name,
      mimeType: doc.mimeType || 'application/pdf',
    };
  }

  async remove(id: string, companyId?: string, user?: { id?: string; role?: string }) {
    const scoped = this.buildOwnerOrManagerScope(companyId, user);
    const existing = await this.prisma.storedDocument.findFirst({
      where: {
        id,
        ...(companyId ? { companyId } : {}),
        ...(scoped?.OR ? { OR: scoped.OR } : {}),
      },
    });
    if (!existing) throw new NotFoundException('Document not found');

    if (existing.storageKey) {
      const filePath = join(DOCUMENTS_UPLOAD_DIR, existing.storageKey);
      if (existsSync(filePath)) {
        try {
          unlinkSync(filePath);
        } catch {
          // Ignore disk cleanup failure if file was already removed
        }
      }
    }

    await this.prisma.storedDocument.delete({ where: { id } });
    return { deleted: true, id };
  }
}
