import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { LeaseStatus, Prisma, UnitStatus } from '@prisma/client';
import { existsSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../../database/prisma.service';
import { DOCUMENTS_UPLOAD_DIR } from '../documents/documents.service';
import { buildLeasePdfBuffer } from '../documents/pdf-builder.util';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class LeasesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async findAll(companyId?: string, tenantUserId?: string, managerId?: string, ownerId?: string) {
    const where: Prisma.LeaseWhereInput = {};
    if (companyId || managerId || ownerId) {
      where.unit = {
        property: {
          ...(companyId ? { companyId } : {}),
          ...(managerId ? { managerId } : {}),
          ...(ownerId ? { ownerId } : {}),
        },
      };
    }
    if (tenantUserId) {
      where.tenant = { userId: tenantUserId };
    }

    const leases = await this.prisma.lease.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        tenant: true,
        unit: { include: { property: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return leases.map((lease) => ({
      id: lease.id,
      unitId: lease.unitId,
      unitNumber: lease.unit.unitNumber,
      propertyId: lease.unit.propertyId,
      propertyName: lease.unit.property.name,
      tenantId: lease.tenantId,
      tenantName: lease.tenant.name,
      startDate: lease.startDate.toISOString().split('T')[0],
      endDate: lease.endDate.toISOString().split('T')[0],
      monthlyRent: Number(lease.monthlyRent),
      securityDeposit: Number(lease.securityDeposit),
      status: lease.status,
    }));
  }

  async findOne(
    id: string,
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.LeaseWhereInput = { id };
    if (companyId || managerId || ownerId) {
      where.unit = {
        property: {
          ...(companyId ? { companyId } : {}),
          ...(managerId ? { managerId } : {}),
          ...(ownerId ? { ownerId } : {}),
        },
      };
    }
    if (tenantUserId) {
      where.tenant = { userId: tenantUserId };
    }
    const lease = await this.prisma.lease.findFirst({
      where,
      include: {
        tenant: true,
        unit: { include: { property: true } },
        invoices: { orderBy: { dueDate: 'desc' } },
      },
    });
    if (!lease) throw new NotFoundException('Lease not found');
    return lease;
  }

  async create(
    dto: {
      unitId: string;
      tenantId: string;
      startDate: string;
      endDate: string;
      monthlyRent: number;
      securityDeposit?: number;
    },
    companyId?: string,
    managerId?: string,
  ) {
    let recipientUserId: string | null = null;
    let unitNumberLabel = '';
    const createdLease = await this.prisma.$transaction(async (tx) => {
      const unit = await tx.propertyUnit.findFirst({
        where:
          companyId || managerId
            ? {
                id: dto.unitId,
                property: {
                  ...(companyId ? { companyId } : {}),
                  ...(managerId ? { managerId } : {}),
                },
              }
            : { id: dto.unitId },
      });
      if (!unit) throw new NotFoundException('Property unit not found');
      unitNumberLabel = unit.unitNumber || '';

      const activeLease = await tx.lease.findFirst({
        where: { unitId: dto.unitId, status: LeaseStatus.ACTIVE },
      });
      if (activeLease) {
        throw new BadRequestException('Property unit already has an active lease');
      }

      const tenant = await tx.tenant.findFirst({
        where: companyId
          ? {
              id: dto.tenantId,
              OR: [
                { companyId },
                { user: { companyId } },
                { leases: { some: { unit: { property: { companyId } } } } },
              ],
              ...(managerId
                ? {
                    leases: {
                      none: {
                        status: LeaseStatus.ACTIVE,
                        unit: { property: { managerId: { not: managerId } } },
                      },
                    },
                  }
                : {}),
            }
          : { id: dto.tenantId },
      });
      if (!tenant) throw new NotFoundException('Tenant not found');
      recipientUserId = tenant.userId || null;

      const lease = await tx.lease.create({
        data: {
          unitId: dto.unitId,
          tenantId: dto.tenantId,
          startDate: new Date(dto.startDate),
          endDate: new Date(dto.endDate),
          monthlyRent: dto.monthlyRent,
          securityDeposit: dto.securityDeposit ?? 0,
          status: LeaseStatus.ACTIVE,
        },
      });

      await tx.propertyUnit.update({
        where: { id: dto.unitId },
        data: { status: UnitStatus.OCCUPIED },
      });

      return lease;
    }, { maxWait: 15000, timeout: 30000 });

    if (recipientUserId && this.notificationsService) {
      try {
        await this.notificationsService.createNotification({
          userId: recipientUserId,
          type: 'LEASE_CREATED',
          title: 'Lease Activated',
          message: `Your lease${unitNumberLabel ? ` for Unit ${unitNumberLabel}` : ''} has been activated.`,
          actionRoute: '/leasing',
        });
      } catch {
        // Non-fatal notification delivery failure
      }
    }

    return createdLease;
  }

  async updateStatus(id: string, status: LeaseStatus, companyId?: string, managerId?: string) {
    const existing = await this.prisma.lease.findFirst({
      where:
        companyId || managerId
          ? {
              id,
              unit: {
                property: {
                  ...(companyId ? { companyId } : {}),
                  ...(managerId ? { managerId } : {}),
                },
              },
            }
          : { id },
    });
    if (!existing) throw new NotFoundException('Lease not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lease.update({
        where: { id },
        data: { status },
      });

      if (status === LeaseStatus.TERMINATED) {
        await tx.propertyUnit.update({
          where: { id: existing.unitId },
          data: { status: UnitStatus.VACANT },
        });
      }

      return updated;
    });
  }

  async remove(id: string, companyId?: string, managerId?: string) {
    const existing = await this.prisma.lease.findFirst({
      where:
        companyId || managerId
          ? {
              id,
              unit: {
                property: {
                  ...(companyId ? { companyId } : {}),
                  ...(managerId ? { managerId } : {}),
                },
              },
            }
          : { id },
    });
    if (!existing) throw new NotFoundException('Lease not found');

    return this.prisma.$transaction(async (tx) => {
      await tx.lease.delete({ where: { id } });
      await tx.propertyUnit.update({
        where: { id: existing.unitId },
        data: { status: UnitStatus.VACANT },
      });
      return { deleted: true, id };
    });
  }

  async getLeasePdf(
    id: string,
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
  ): Promise<{ buffer?: Buffer; filePath?: string; filename: string }> {
    const where: Prisma.LeaseWhereInput = { id };
    if (companyId || managerId || ownerId) {
      where.unit = {
        property: {
          ...(companyId ? { companyId } : {}),
          ...(managerId ? { managerId } : {}),
          ...(ownerId ? { ownerId } : {}),
        },
      };
    }
    if (tenantUserId) {
      where.tenant = { userId: tenantUserId };
    }

    const lease = await this.prisma.lease.findFirst({
      where,
      include: {
        tenant: true,
        unit: { include: { property: true } },
        documents: {
          where: { storageKey: { not: null } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!lease) {
      throw new NotFoundException('Lease not found');
    }

    const attached = lease.documents[0];
    if (attached?.storageKey) {
      const filePath = join(DOCUMENTS_UPLOAD_DIR, attached.storageKey);
      if (existsSync(filePath)) {
        return {
          filePath,
          filename: attached.name.endsWith('.pdf') ? attached.name : `${attached.name}.pdf`,
        };
      }
    }

    const buffer = buildLeasePdfBuffer({
      id: lease.id,
      status: lease.status,
      startDate: lease.startDate,
      endDate: lease.endDate,
      monthlyRent: Number(lease.monthlyRent),
      securityDeposit: Number(lease.securityDeposit),
      tenantName: lease.tenant.name,
      tenantEmail: lease.tenant.email,
      tenantPhone: lease.tenant.phone,
      propertyName: lease.unit.property.name,
      propertyAddress: `${lease.unit.property.address}, ${lease.unit.property.city}, ${lease.unit.property.state} ${lease.unit.property.zip}`,
      unitNumber: lease.unit.unitNumber,
    });

    const safeTenant = lease.tenant.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      buffer,
      filename: `Lease_${safeTenant}_${lease.unit.unitNumber}.pdf`,
    };
  }
}
