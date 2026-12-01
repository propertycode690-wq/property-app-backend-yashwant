import { Injectable, NotFoundException } from '@nestjs/common';
import { MaintenanceCategory, MaintenanceStatus, Prisma, PriorityLevel } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class MaintenanceService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(companyId?: string, tenantUserId?: string) {
    const where: Prisma.MaintenanceRequestWhereInput = {};
    if (companyId) {
      where.property = { companyId };
    }
    if (tenantUserId) {
      where.tenant = { userId: tenantUserId };
    }

    const requests = await this.prisma.maintenanceRequest.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        property: true,
        tenant: true,
        workOrders: { include: { assignedUser: true } },
      },
      orderBy: { reportedDate: 'desc' },
    });

    return requests.map((req) => ({
      id: req.id,
      propertyId: req.propertyId,
      propertyName: req.property.name,
      tenantId: req.tenantId,
      tenantName: req.tenant?.name || null,
      title: req.title,
      category: req.category,
      priority: req.priority,
      status: req.status,
      reportedDate: req.reportedDate.toISOString().split('T')[0],
      estimatedCost: req.estimatedCost ? Number(req.estimatedCost) : 0,
      description: req.description,
      workOrders: req.workOrders.map((wo) => ({
        id: wo.id,
        assignedUserId: wo.assignedUserId,
        assignedTo: wo.assignedUser?.fullName || null,
        status: wo.status,
        instructions: wo.instructions,
        actualCost: wo.actualCost ? Number(wo.actualCost) : 0,
      })),
    }));
  }

  async create(
    dto: {
      propertyId: string;
      tenantId?: string;
      title: string;
      category?: MaintenanceCategory;
      priority?: PriorityLevel;
      estimatedCost?: number;
      description: string;
    },
    companyId?: string,
  ) {
    const property = await this.prisma.property.findFirst({
      where: companyId ? { id: dto.propertyId, companyId } : { id: dto.propertyId },
    });
    if (!property) throw new NotFoundException('Property not found');

    if (dto.tenantId && companyId) {
      const tenant = await this.prisma.tenant.findFirst({
        where: {
          id: dto.tenantId,
          OR: [
            { user: { companyId } },
            { leases: { some: { unit: { property: { companyId } } } } },
          ],
        },
      });
      if (!tenant) throw new NotFoundException('Tenant not found');
    }

    return this.prisma.maintenanceRequest.create({
      data: {
        propertyId: dto.propertyId,
        tenantId: dto.tenantId || null,
        title: dto.title,
        category: dto.category || MaintenanceCategory.GENERAL,
        priority: dto.priority || PriorityLevel.MEDIUM,
        status: MaintenanceStatus.OPEN,
        estimatedCost: dto.estimatedCost ?? null,
        description: dto.description,
      },
    });
  }

  async updateStatus(id: string, status: MaintenanceStatus, companyId?: string) {
    const existing = await this.prisma.maintenanceRequest.findFirst({
      where: companyId ? { id, property: { companyId } } : { id },
    });
    if (!existing) throw new NotFoundException('Maintenance request not found');

    return this.prisma.maintenanceRequest.update({
      where: { id },
      data: { status },
    });
  }

  async dispatchWorkOrder(
    requestId: string,
    dto: { assignedUserId?: string; instructions?: string; scheduledDate?: string },
    companyId?: string,
  ) {
    const request = await this.prisma.maintenanceRequest.findFirst({
      where: companyId ? { id: requestId, property: { companyId } } : { id: requestId },
    });
    if (!request) throw new NotFoundException('Maintenance request not found');

    return this.prisma.$transaction(async (tx) => {
      const workOrder = await tx.workOrder.create({
        data: {
          requestId,
          assignedUserId: dto.assignedUserId || null,
          instructions: dto.instructions || null,
          scheduledDate: dto.scheduledDate ? new Date(dto.scheduledDate) : null,
          status: MaintenanceStatus.SCHEDULED,
        },
      });

      await tx.maintenanceRequest.update({
        where: { id: requestId },
        data: { status: MaintenanceStatus.SCHEDULED },
      });

      return workOrder;
    });
  }
}
