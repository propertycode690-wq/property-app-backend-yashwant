import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException, Optional } from '@nestjs/common';
import { MaintenanceCategory, MaintenanceStatus, Prisma, PriorityLevel, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async findAll(
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
    staffUserId?: string,
  ) {
    const where: Prisma.MaintenanceRequestWhereInput = {};
    if (companyId || managerId || ownerId) {
      where.property = {
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      };
    }
    if (tenantUserId) {
      where.tenant = { userId: tenantUserId };
    }
    if (staffUserId) {
      where.workOrders = { some: { assignedUserId: staffUserId } };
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
      description?: string;
    },
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const isTenant = role === 'TENANT' && Boolean(user?.id);

    let resolvedTenantId = dto.tenantId || null;
    if (isTenant && user?.id) {
      const ownTenant = await this.prisma.tenant.findFirst({ where: { userId: user.id } });
      if (!ownTenant) throw new NotFoundException('Tenant profile not found');
      resolvedTenantId = ownTenant.id;
    }

    const property = await this.prisma.property.findFirst({
      where: {
        id: dto.propertyId,
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(isTenant && resolvedTenantId
          ? {
              units: {
                some: {
                  leases: {
                    some: {
                      tenantId: resolvedTenantId,
                      status: { not: 'TERMINATED' },
                    },
                  },
                },
              },
            }
          : {}),
      },
    });
    if (!property) {
      if (isTenant) {
        throw new ForbiddenException('Tenants can only create maintenance requests for their leased property');
      }
      throw new NotFoundException('Property not found');
    }

    if (!isTenant && dto.tenantId && companyId) {
      const tenant = await this.prisma.tenant.findFirst({
        where: managerId
          ? {
              id: dto.tenantId,
              leases: { some: { unit: { property: { companyId, managerId } } } },
            }
          : {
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
        tenantId: resolvedTenantId,
        title: dto.title,
        category: dto.category || MaintenanceCategory.GENERAL,
        priority: dto.priority || PriorityLevel.MEDIUM,
        status: MaintenanceStatus.OPEN,
        estimatedCost: dto.estimatedCost ?? null,
        description: dto.description || '',
      },
    });
  }

  async updateStatus(
    id: string,
    status: MaintenanceStatus,
    companyId?: string,
    staffUserId?: string,
    managerId?: string,
  ) {
    const existing = await this.prisma.maintenanceRequest.findFirst({
      where: {
        id,
        ...(companyId || managerId
          ? {
              property: {
                ...(companyId ? { companyId } : {}),
                ...(managerId ? { managerId } : {}),
              },
            }
          : {}),
        ...(staffUserId ? { workOrders: { some: { assignedUserId: staffUserId } } } : {}),
      },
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
    managerId?: string,
  ) {
    const request = await this.prisma.maintenanceRequest.findFirst({
      where: {
        id: requestId,
        ...(companyId || managerId
          ? {
              property: {
                ...(companyId ? { companyId } : {}),
                ...(managerId ? { managerId } : {}),
              },
            }
          : {}),
      },
      include: {
        property: { select: { id: true, companyId: true } },
      },
    });
    if (!request) throw new NotFoundException('Maintenance request not found');

    const targetCompanyId = companyId || request.property?.companyId;

    if (dto.assignedUserId) {
      const assignee = await this.prisma.user.findFirst({
        where: {
          id: dto.assignedUserId,
          ...(targetCompanyId ? { companyId: targetCompanyId } : {}),
          role: UserRole.STAFF,
        },
        select: { id: true },
      });
      if (!assignee) {
        throw new NotFoundException('Assigned staff user not found in company');
      }

      if (this.prisma.propertyStaff) {
        const propertyAssignment = await this.prisma.propertyStaff.findFirst({
          where: {
            propertyId: request.propertyId,
            staffId: dto.assignedUserId,
          },
          select: { id: true },
        });
        if (!propertyAssignment) {
          throw new ForbiddenException('Staff member is not assigned to this property');
        }
      }
    }

    const workOrder = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workOrder.create({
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

      return created;
    });

    if (dto.assignedUserId && this.notificationsService) {
      try {
        await this.notificationsService.createNotification({
          userId: dto.assignedUserId,
          type: 'WORK_ORDER_ASSIGNED',
          title: 'New Work Order Assigned',
          message: request.title || 'A maintenance work order has been assigned to you.',
          actionRoute: '/maintenance',
        });
      } catch {
        // Non-fatal notification delivery failure
      }
    }

    return workOrder;
  }

  async getOverview(
    companyId?: string,
    managerId?: string,
    ownerId?: string,
    staffUserId?: string,
  ) {
    const propFilter: Prisma.PropertyWhereInput | undefined =
      companyId || managerId || ownerId
        ? {
            ...(companyId ? { companyId } : {}),
            ...(managerId ? { managerId } : {}),
            ...(ownerId ? { ownerId } : {}),
          }
        : undefined;

    const where: Prisma.MaintenanceRequestWhereInput = {
      ...(propFilter ? { property: propFilter } : {}),
      ...(staffUserId ? { workOrders: { some: { assignedUserId: staffUserId } } } : {}),
    };
    const woWhere: Prisma.WorkOrderWhereInput = {
      ...(propFilter ? { request: { property: propFilter } } : {}),
      ...(staffUserId ? { assignedUserId: staffUserId } : {}),
    };

    const [open, inProgress, scheduled, completed, urgent, totalWorkOrders] = await Promise.all([
      this.prisma.maintenanceRequest.count({ where: { ...where, status: MaintenanceStatus.OPEN } }),
      this.prisma.maintenanceRequest.count({
        where: { ...where, status: MaintenanceStatus.IN_PROGRESS },
      }),
      this.prisma.maintenanceRequest.count({
        where: { ...where, status: MaintenanceStatus.SCHEDULED },
      }),
      this.prisma.maintenanceRequest.count({
        where: { ...where, status: MaintenanceStatus.COMPLETED },
      }),
      this.prisma.maintenanceRequest.count({
        where: { ...where, priority: PriorityLevel.URGENT, status: { not: MaintenanceStatus.COMPLETED } },
      }),
      this.prisma.workOrder.count({ where: woWhere }),
    ]);
    return { open, inProgress, scheduled, completed, urgent, totalWorkOrders };
  }

  async findOne(
    id: string,
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
    staffUserId?: string,
  ) {
    const where: Prisma.MaintenanceRequestWhereInput = { id };
    if (companyId || managerId || ownerId) {
      where.property = {
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      };
    }
    if (tenantUserId) {
      where.tenant = { userId: tenantUserId };
    }
    if (staffUserId) {
      where.workOrders = { some: { assignedUserId: staffUserId } };
    }
    const req = await this.prisma.maintenanceRequest.findFirst({
      where,
      include: {
        property: { select: { id: true, name: true } },
        tenant: { select: { id: true, name: true } },
        workOrders: { include: { assignedUser: { select: { id: true, fullName: true } } } },
      },
    });
    if (!req) throw new NotFoundException('Maintenance request not found');
    return req;
  }

  async remove(id: string, companyId?: string, managerId?: string) {
    await this.findOne(id, companyId, undefined, managerId);
    await this.prisma.maintenanceRequest.delete({ where: { id } });
    return { deleted: true, id };
  }

  async listWorkOrders(
    companyId?: string,
    staffUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.WorkOrderWhereInput = {};
    if (companyId || managerId || ownerId) {
      where.request = {
        property: {
          ...(companyId ? { companyId } : {}),
          ...(managerId ? { managerId } : {}),
          ...(ownerId ? { ownerId } : {}),
        },
      };
    }
    if (staffUserId) where.assignedUserId = staffUserId;
    return this.prisma.workOrder.findMany({
      where,
      include: {
        request: {
          include: {
            property: { select: { id: true, name: true } },
            tenant: { select: { id: true, name: true } },
          },
        },
        assignedUser: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateWorkOrder(
    workOrderId: string,
    dto: {
      status?: MaintenanceStatus;
      assignedUserId?: string;
      instructions?: string;
      actualCost?: number;
      completedDate?: string;
    },
    companyId?: string,
    staffUserId?: string,
    managerId?: string,
  ) {
    const existing = await this.prisma.workOrder.findFirst({
      where: {
        id: workOrderId,
        ...(companyId || managerId
          ? {
              request: {
                property: {
                  ...(companyId ? { companyId } : {}),
                  ...(managerId ? { managerId } : {}),
                },
              },
            }
          : {}),
        ...(staffUserId ? { assignedUserId: staffUserId } : {}),
      },
    });
    if (!existing) throw new NotFoundException('Work order not found');

    if (staffUserId && dto.assignedUserId && dto.assignedUserId !== staffUserId) {
      throw new ForbiddenException('Staff cannot reassign work orders');
    }
    if (dto.assignedUserId && companyId) {
      const assignee = await this.prisma.user.findFirst({
        where: { id: dto.assignedUserId, companyId, role: UserRole.STAFF },
        select: { id: true },
      });
      if (!assignee) {
        throw new NotFoundException('Assigned staff user not found in company');
      }
      if (this.prisma.propertyStaff) {
        const req = await this.prisma.maintenanceRequest.findUnique({
          where: { id: existing.requestId },
          select: { propertyId: true },
        });
        if (req) {
          const propertyAssignment = await this.prisma.propertyStaff.findFirst({
            where: { propertyId: req.propertyId, staffId: dto.assignedUserId },
            select: { id: true },
          });
          if (!propertyAssignment) {
            throw new ForbiddenException('Staff member is not assigned to this property');
          }
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.workOrder.update({
        where: { id: workOrderId },
        data: {
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.assignedUserId !== undefined ? { assignedUserId: dto.assignedUserId } : {}),
          ...(dto.instructions !== undefined ? { instructions: dto.instructions } : {}),
          ...(dto.actualCost !== undefined ? { actualCost: dto.actualCost } : {}),
          ...(dto.completedDate !== undefined
            ? { completedDate: new Date(dto.completedDate) }
            : dto.status === MaintenanceStatus.COMPLETED
              ? { completedDate: new Date() }
              : {}),
        },
      });

      if (dto.status) {
        await tx.maintenanceRequest.update({
          where: { id: existing.requestId },
          data: { status: dto.status },
        });
      }

      return updated;
    });
  }

  async removeWorkOrder(workOrderId: string, companyId?: string, managerId?: string) {
    const existing = await this.prisma.workOrder.findFirst({
      where:
        companyId || managerId
          ? {
              id: workOrderId,
              request: {
                property: {
                  ...(companyId ? { companyId } : {}),
                  ...(managerId ? { managerId } : {}),
                },
              },
            }
          : { id: workOrderId },
    });
    if (!existing) throw new NotFoundException('Work order not found');
    await this.prisma.workOrder.delete({ where: { id: workOrderId } });
    return { deleted: true, id: workOrderId };
  }

  async listStaff(
    companyId?: string,
    propertyId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const scopedPropertyFilter: Prisma.PropertyWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(managerId ? { managerId } : {}),
      ...(ownerId ? { ownerId } : {}),
    };

    const where: Prisma.UserWhereInput = {
      ...(companyId ? { companyId } : {}),
      role: 'STAFF',
      ...(propertyId
        ? {
            staffAssignments: {
              some: {
                propertyId,
                property: scopedPropertyFilter,
              },
            },
          }
        : ownerId || managerId
          ? {
              OR: [
                { staffAssignments: { some: { property: scopedPropertyFilter } } },
                { assignedTasks: { some: { request: { property: scopedPropertyFilter } } } },
              ],
            }
          : {}),
    };

    return this.prisma.user.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        isVerified: true,
        lastActiveAt: true,
        staffAssignments: {
          ...(ownerId || managerId ? { where: { property: scopedPropertyFilter } } : {}),
          select: {
            propertyId: true,
            property: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { fullName: 'asc' },
    });
  }

  async createStaff(
    dto: { fullName: string; email: string; phone?: string; propertyId?: string },
    companyId?: string,
    managerId?: string,
  ) {
    if (!companyId) {
      throw new ForbiddenException('Verified company context is required');
    }
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new BadRequestException('A user with this email already exists');
    }

    if (dto.propertyId) {
      const property = await this.prisma.property.findFirst({
        where: {
          id: dto.propertyId,
          companyId,
          ...(managerId ? { managerId } : {}),
        },
        select: { id: true },
      });
      if (!property) {
        throw new NotFoundException('Assigned property not found');
      }
    }

    const passwordHash = await bcrypt.hash('Staff@123', 10);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          companyId,
          email: normalizedEmail,
          passwordHash,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() || null,
          role: UserRole.STAFF,
          isVerified: true,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          isVerified: true,
          lastActiveAt: true,
        },
      });

      if (dto.propertyId && (tx as any).propertyStaff) {
        await (tx as any).propertyStaff.create({
          data: {
            companyId,
            propertyId: dto.propertyId,
            staffId: created.id,
          },
        });
      }

      return created;
    });
  }

  async assignStaffToProperty(
    dto: { propertyId: string; staffId: string },
    companyId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    if (!dto.propertyId || !dto.staffId) {
      throw new BadRequestException('propertyId and staffId are required');
    }
    const property = await this.prisma.property.findFirst({
      where: {
        id: dto.propertyId,
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      },
      select: { id: true, companyId: true, ownerId: true, name: true },
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }

    const targetCompanyId = companyId || property.companyId;
    const staffUser = await this.prisma.user.findFirst({
      where: {
        id: dto.staffId,
        companyId: targetCompanyId,
        role: UserRole.STAFF,
      },
      select: { id: true, fullName: true, email: true },
    });
    if (!staffUser) {
      throw new NotFoundException('Staff member not found in company');
    }

    const effectiveOwnerId = ownerId || property.ownerId || undefined;
    if (effectiveOwnerId && this.prisma.propertyStaff?.findFirst) {
      const otherOwnerAssignment = await this.prisma.propertyStaff.findFirst({
        where: {
          staffId: staffUser.id,
          property: { ownerId: { not: effectiveOwnerId } },
        },
        select: { id: true },
      });
      if (otherOwnerAssignment) {
        throw new ForbiddenException('Staff member belongs to another owner portfolio');
      }
    }

    const existing = await this.prisma.propertyStaff.findUnique({
      where: {
        propertyId_staffId: {
          propertyId: property.id,
          staffId: staffUser.id,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Staff member is already assigned to this property');
    }

    return this.prisma.propertyStaff.create({
      data: {
        companyId: targetCompanyId,
        propertyId: property.id,
        staffId: staffUser.id,
      },
      include: {
        property: { select: { id: true, name: true } },
        staff: { select: { id: true, fullName: true, email: true } },
      },
    });
  }

  async unassignStaffFromProperty(
    dto: { propertyId: string; staffId: string },
    companyId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    if (!dto.propertyId || !dto.staffId) {
      throw new BadRequestException('propertyId and staffId are required');
    }
    const property = await this.prisma.property.findFirst({
      where: {
        id: dto.propertyId,
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      },
      select: { id: true },
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }
    await this.prisma.propertyStaff.deleteMany({
      where: {
        propertyId: property.id,
        staffId: dto.staffId,
      },
    });
    return { unassigned: true, propertyId: property.id, staffId: dto.staffId };
  }

  async listAssignedProperties(
    companyId?: string,
    staffUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    if (staffUserId) {
      const assignments = await this.prisma.propertyStaff.findMany({
        where: {
          staffId: staffUserId,
          ...(companyId ? { companyId } : {}),
        },
        include: {
          property: {
            select: { id: true, name: true, address: true, city: true, state: true, status: true },
          },
        },
      });
      return assignments.map((a) => a.property);
    }

    return this.prisma.property.findMany({
      where: {
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      },
      select: { id: true, name: true, address: true, city: true, state: true, status: true },
      orderBy: { name: 'asc' },
    });
  }

  async listInspections(
    companyId?: string,
    managerId?: string,
    ownerId?: string,
    staffUserId?: string,
  ) {
    const where: Prisma.PropertyInspectionWhereInput = {};
    if (companyId) where.companyId = companyId;
    if (managerId || ownerId) {
      where.property = {
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      };
    }
    if (staffUserId) {
      where.inspectorId = staffUserId;
    }
    return this.prisma.propertyInspection.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: { property: { select: { id: true, name: true } } },
      orderBy: { scheduledDate: 'desc' },
    });
  }

  async createInspection(
    dto: {
      propertyId: string;
      unitId?: string;
      inspectorId?: string;
      scheduledDate: string;
      notes?: string;
    },
    companyId?: string,
    managerId?: string,
  ) {
    if (!companyId) throw new ForbiddenException('Verified company context is required');
    const property = await this.prisma.property.findFirst({
      where: {
        id: dto.propertyId,
        companyId,
        ...(managerId ? { managerId } : {}),
      },
    });
    if (!property) throw new NotFoundException('Property not found');

    if (dto.unitId) {
      const unit = await this.prisma.propertyUnit.findFirst({
        where: { id: dto.unitId, propertyId: dto.propertyId, property: { companyId } },
        select: { id: true },
      });
      if (!unit) throw new NotFoundException('Unit not found on referenced property');
    }

    if (dto.inspectorId) {
      const inspector = await this.prisma.user.findFirst({
        where: { id: dto.inspectorId, companyId, role: UserRole.STAFF },
        select: { id: true },
      });
      if (!inspector) {
        throw new NotFoundException('Inspector must be a STAFF user in the company');
      }
      if (this.prisma.propertyStaff?.findFirst) {
        const assigned = await this.prisma.propertyStaff.findFirst({
          where: { propertyId: dto.propertyId, staffId: dto.inspectorId },
          select: { id: true },
        });
        if (!assigned) {
          throw new ForbiddenException('Inspector is not assigned to this property');
        }
      }
    }

    return this.prisma.propertyInspection.create({
      data: {
        companyId,
        propertyId: dto.propertyId,
        unitId: dto.unitId || null,
        inspectorId: dto.inspectorId || null,
        scheduledDate: new Date(dto.scheduledDate),
        status: 'SCHEDULED',
        notes: dto.notes || null,
      },
    });
  }

  async updateInspection(
    id: string,
    dto: { status?: string; notes?: string; findings?: string; scheduledDate?: string },
    companyId?: string,
    staffUserId?: string,
    managerId?: string,
  ) {
    const existing = await this.prisma.propertyInspection.findFirst({
      where: {
        id,
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { property: { managerId } } : {}),
        ...(staffUserId ? { inspectorId: staffUserId } : {}),
      },
    });
    if (!existing) throw new NotFoundException('Inspection not found');

    return this.prisma.propertyInspection.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.findings !== undefined ? { findings: dto.findings } : {}),
        ...(dto.scheduledDate !== undefined ? { scheduledDate: new Date(dto.scheduledDate) } : {}),
      },
    });
  }

  async removeInspection(id: string, companyId?: string, managerId?: string) {
    const existing = await this.prisma.propertyInspection.findFirst({
      where: {
        id,
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { property: { managerId } } : {}),
      },
    });
    if (!existing) throw new NotFoundException('Inspection not found');
    await this.prisma.propertyInspection.delete({ where: { id } });
    return { deleted: true, id };
  }
}
