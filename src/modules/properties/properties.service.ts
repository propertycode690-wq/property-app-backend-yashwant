import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { CreateUnitDto } from './dto/create-unit.dto';
import { PropertyType, PropertyStatus, UnitStatus, UserRole } from '@prisma/client';

@Injectable()
export class PropertiesService {
  private readonly logger = new Logger(PropertiesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(companyId?: string, managerId?: string, ownerId?: string) {
    const where: any = {};
    if (companyId) {
      where.companyId = companyId;
    }
    if (managerId) {
      where.managerId = managerId;
    }
    if (ownerId) {
      where.ownerId = ownerId;
    }

    const properties = await this.prisma.property.findMany({
      where,
      include: {
        units: {
          include: {
            leases: {
              where: { status: 'ACTIVE' },
              take: 1,
              include: {
                tenant: { select: { name: true } },
              },
            },
          },
        },
        company: {
          select: { id: true, name: true },
        },
        owner: {
          select: { id: true, fullName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Format properties for direct consumption by frontend
    return properties.map((prop) => {
      const unitsCount = prop.units.length > 0 ? prop.units.length : prop.totalUnits;
      const occupiedCount =
        prop.units.length > 0
          ? prop.units.filter((u) => u.status === 'OCCUPIED').length
          : prop.occupiedUnits;
      const occupancyRate =
        unitsCount > 0 ? Math.round((occupiedCount / unitsCount) * 100) : 100;

      const monthlyRevNum = Number(prop.monthlyRevenue) || 0;
      const formattedRevenue = `$${monthlyRevNum.toLocaleString()}`;

      return {
        id: prop.id,
        name: prop.name,
        type: prop.type.replace('_', ' '),
        owner: prop.owner?.fullName || prop.company?.name || 'Owner',
        ownerId: prop.ownerId || null,
        address: prop.city ? `${prop.address}, ${prop.city}, ${prop.state || ''}` : prop.address,
        rawAddress: prop.address,
        city: prop.city,
        state: prop.state,
        zip: prop.zip,
        units: unitsCount,
        occupancy: occupancyRate,
        revenue: formattedRevenue,
        monthlyRevenue: monthlyRevNum,
        status: prop.status === 'OCCUPIED' || prop.status === 'PARTIALLY_OCCUPIED' ? 'Active' : 'Draft',
        managerId: prop.managerId || null,
        manager: prop.manager || 'Unassigned',
        createdDate: prop.createdAt.toISOString().split('T')[0],
        unitsList: prop.units.map((u: any) => ({
          id: u.id,
          unitNumber: u.unitNumber,
          property: prop.name,
          propertyId: prop.id,
          floor: String(u.floor || '1'),
          beds: String(u.bedrooms),
          baths: String(u.bathrooms),
          sqft: String(u.sqft),
          rent: `$${Number(u.rentAmount).toLocaleString()}`,
          rentAmount: Number(u.rentAmount),
          tenant:
            u.leases?.[0]?.tenant?.name ||
            (u.status === 'OCCUPIED' ? 'Occupied' : 'Available'),
          status: u.status === 'OCCUPIED' ? 'Occupied' : 'Vacant',
        })),
      };
    });
  }

  async findOne(id: string, companyId?: string, managerId?: string, ownerId?: string) {
    const where: any = { id };
    if (companyId) where.companyId = companyId;
    if (managerId) where.managerId = managerId;
    if (ownerId) where.ownerId = ownerId;

    const property = await this.prisma.property.findFirst({
      where,
      include: {
        units: {
          include: {
            leases: {
              where: { status: 'ACTIVE' },
              include: {
                tenant: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    phone: true,
                    status: true,
                  },
                },
              },
            },
          },
        },
        company: true,
      },
    });

    if (!property) {
      throw new NotFoundException(`Property with ID ${id} not found`);
    }

    const sanitizedUnits = (property.units || []).map((unit: any) => ({
      ...unit,
      leases: (unit.leases || []).map((lease: any) => {
        if (!lease?.tenant) return lease;
        const t = lease.tenant;
        return {
          ...lease,
          tenant: {
            id: t.id,
            name: t.name,
            email: t.email,
            phone: t.phone,
            status: t.status,
          },
        };
      }),
    }));

    return {
      ...property,
      units: sanitizedUnits,
    };
  }

  private mapPropertyType(type?: string): PropertyType {
    if (!type) return PropertyType.MULTI_FAMILY;
    const clean = type.toUpperCase().replace(/[\s-]/g, '_');
    if (clean.includes('COMMERCIAL')) return PropertyType.COMMERCIAL;
    if (clean.includes('SINGLE')) return PropertyType.SINGLE_FAMILY;
    if (clean.includes('CONDO')) return PropertyType.LUXURY_CONDO;
    if (clean.includes('TOWN')) return PropertyType.TOWNHOUSE;
    return PropertyType.MULTI_FAMILY;
  }

  async create(
    dto: CreatePropertyDto,
    userCompanyId?: string,
    actingManagerId?: string,
    actingOwnerId?: string,
  ) {
    const targetCompanyId = userCompanyId || dto.companyId;
    if (!targetCompanyId) {
      throw new ForbiddenException('Verified company context is required to create a property');
    }
    if (actingOwnerId && dto.ownerId && dto.ownerId !== actingOwnerId) {
      throw new ForbiddenException('Property owners cannot create properties for another owner');
    }
    if (actingManagerId && dto.ownerId) {
      throw new ForbiddenException('Property managers cannot assign arbitrary property owners');
    }

    const typeEnum = this.mapPropertyType(dto.type);
    const resolvedManagerId = actingManagerId || dto.managerId || null;
    const resolvedOwnerId = actingOwnerId || dto.ownerId || null;

    if (resolvedManagerId) {
      const mgr = await this.prisma.user.findFirst({
        where: {
          id: resolvedManagerId,
          companyId: targetCompanyId,
          role: UserRole.PROPERTY_MANAGER,
        },
        select: { id: true },
      });
      if (!mgr) throw new NotFoundException('Assigned manager not found in company');
      if (actingOwnerId && this.prisma.property.count) {
        const conflictCount = await this.prisma.property.count({
          where: { managerId: resolvedManagerId, ownerId: { not: actingOwnerId } },
        });
        if (conflictCount > 0) {
          throw new ForbiddenException('Property manager belongs to another owner portfolio');
        }
      }
    }
    if (resolvedOwnerId && !actingOwnerId) {
      const owner = await this.prisma.user.findFirst({
        where: { id: resolvedOwnerId, companyId: targetCompanyId },
        select: { id: true },
      });
      if (!owner) throw new NotFoundException('Assigned owner not found in company');
    }

    const created = await this.prisma.property.create({
      data: {
        name: dto.name,
        address: dto.address,
        city: dto.city || 'Austin',
        state: dto.state || 'TX',
        zip: dto.zip || '78701',
        type: typeEnum,
        totalUnits: dto.totalUnits || 0,
        occupiedUnits: dto.occupiedUnits || 0,
        monthlyRevenue: dto.monthlyRevenue || 0.0,
        status: dto.status || PropertyStatus.OCCUPIED,
        manager: dto.manager || 'Assigned Manager',
        managerId: resolvedManagerId,
        ownerId: resolvedOwnerId,
        description: dto.description,
        companyId: targetCompanyId,
      },
      include: {
        units: true,
      },
    });

    return created;
  }

  async update(
    id: string,
    dto: Partial<CreatePropertyDto>,
    companyId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const existing = await this.findOne(id, companyId, managerId, ownerId);
    const targetCompanyId = companyId || existing.companyId;

    if (dto.managerId && !managerId) {
      const mgr = await this.prisma.user.findFirst({
        where: { id: dto.managerId, companyId: targetCompanyId },
        select: { id: true },
      });
      if (!mgr) throw new NotFoundException('Assigned manager not found in company');
      if (ownerId && this.prisma.user.count) {
        const pmCount = await this.prisma.user.count({
          where: { id: dto.managerId, companyId: targetCompanyId, role: UserRole.PROPERTY_MANAGER },
        });
        if (pmCount === 0) {
          throw new ForbiddenException('Assigned user must have PROPERTY_MANAGER role');
        }
      }
      if (ownerId && this.prisma.property.count) {
        const conflictCount = await this.prisma.property.count({
          where: { managerId: dto.managerId, ownerId: { not: ownerId } },
        });
        if (conflictCount > 0) {
          throw new ForbiddenException('Property manager belongs to another owner portfolio');
        }
      }
    }
    if (dto.ownerId !== undefined) {
      const normalizedIncomingOwnerId = dto.ownerId || null;
      const currentOwnerId = existing.ownerId || null;
      if ((managerId || ownerId) && normalizedIncomingOwnerId !== currentOwnerId) {
        throw new ForbiddenException('Property managers cannot reassign property ownership');
      }
      if (dto.ownerId) {
        const owner = await this.prisma.user.findFirst({
          where: { id: dto.ownerId, companyId: targetCompanyId },
          select: { id: true },
        });
        if (!owner) throw new NotFoundException('Assigned owner not found in company');
      }
    }

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.state !== undefined) data.state = dto.state;
    if (dto.zip !== undefined) data.zip = dto.zip;
    if (dto.totalUnits !== undefined) data.totalUnits = dto.totalUnits;
    if (dto.occupiedUnits !== undefined) data.occupiedUnits = dto.occupiedUnits;
    if (dto.monthlyRevenue !== undefined) data.monthlyRevenue = dto.monthlyRevenue;
    if (dto.manager !== undefined) data.manager = dto.manager;
    if (dto.managerId !== undefined && !managerId) data.managerId = dto.managerId || null;
    if (dto.ownerId !== undefined && !managerId && !ownerId) data.ownerId = dto.ownerId || null;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.type !== undefined) data.type = this.mapPropertyType(dto.type);

    return this.prisma.property.update({
      where: { id },
      data,
    });
  }

  async assignManager(
    id: string,
    managerId: string | null | undefined,
    companyId?: string,
    ownerId?: string,
  ) {
    const existing = await this.findOne(id, companyId, undefined, ownerId);
    const targetCompanyId = companyId || existing.companyId;
    const normalizedManagerId =
      typeof managerId === 'string' && managerId.trim().length > 0 ? managerId.trim() : null;

    if (normalizedManagerId) {
      const mgr = await this.prisma.user.findFirst({
        where: {
          id: normalizedManagerId,
          companyId: targetCompanyId,
          role: UserRole.PROPERTY_MANAGER,
        },
        select: { id: true, fullName: true },
      });
      if (!mgr) {
        throw new NotFoundException('Assigned property manager not found in company');
      }
      if (ownerId && this.prisma.property.count) {
        const conflictCount = await this.prisma.property.count({
          where: { managerId: mgr.id, ownerId: { not: ownerId } },
        });
        if (conflictCount > 0) {
          throw new ForbiddenException('Property manager belongs to another owner portfolio');
        }
      }

      return this.prisma.property.update({
        where: { id },
        data: {
          managerId: mgr.id,
          manager: mgr.fullName,
        },
      });
    }

    return this.prisma.property.update({
      where: { id },
      data: {
        managerId: null,
        manager: null,
      },
    });
  }

  async delete(id: string, companyId?: string, managerId?: string, ownerId?: string) {
    await this.findOne(id, companyId, managerId, ownerId);
    return this.prisma.property.delete({
      where: { id },
    });
  }

  async createUnit(
    propertyId: string,
    dto: CreateUnitDto,
    companyId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const property = await this.findOne(propertyId, companyId, managerId, ownerId);

    const unit = await this.prisma.propertyUnit.create({
      data: {
        propertyId: property.id,
        unitNumber: dto.unitNumber,
        bedrooms: dto.bedrooms || 1,
        bathrooms: dto.bathrooms || 1.0,
        sqft: dto.sqft || 650,
        rentAmount: dto.rentAmount,
        status: dto.status || UnitStatus.VACANT,
      },
    });

    // Update total units count on property
    await this.prisma.property.update({
      where: { id: propertyId },
      data: {
        totalUnits: { increment: 1 },
      },
    });

    return unit;
  }

  async getUnits(propertyId: string, companyId?: string, managerId?: string, ownerId?: string) {
    await this.findOne(propertyId, companyId, managerId, ownerId);
    return this.prisma.propertyUnit.findMany({
      where: { propertyId },
      include: {
        leases: {
          where: { status: 'ACTIVE' },
          include: { tenant: true },
        },
      },
    });
  }

  async updateUnit(
    unitId: string,
    dto: Partial<CreateUnitDto>,
    companyId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const propFilter: any = {};
    if (companyId) propFilter.companyId = companyId;
    if (managerId) propFilter.managerId = managerId;
    if (ownerId) propFilter.ownerId = ownerId;
    const existing = await this.prisma.propertyUnit.findFirst({
      where: Object.keys(propFilter).length > 0 ? { id: unitId, property: propFilter } : { id: unitId },
    });
    if (!existing) {
      throw new NotFoundException(`Unit with ID ${unitId} not found`);
    }

    return this.prisma.propertyUnit.update({
      where: { id: unitId },
      data: {
        unitNumber: dto.unitNumber,
        bedrooms: dto.bedrooms,
        bathrooms: dto.bathrooms,
        sqft: dto.sqft,
        rentAmount: dto.rentAmount,
        status: dto.status,
      },
    });
  }

  async deleteUnit(unitId: string, companyId?: string, managerId?: string, ownerId?: string) {
    const propFilter: any = {};
    if (companyId) propFilter.companyId = companyId;
    if (managerId) propFilter.managerId = managerId;
    if (ownerId) propFilter.ownerId = ownerId;
    const existing = await this.prisma.propertyUnit.findFirst({
      where: Object.keys(propFilter).length > 0 ? { id: unitId, property: propFilter } : { id: unitId },
    });
    if (!existing) {
      throw new NotFoundException(`Unit with ID ${unitId} not found`);
    }

    const deleted = await this.prisma.propertyUnit.delete({
      where: { id: unitId },
    });

    await this.prisma.property
      .update({
        where: { id: existing.propertyId },
        data: {
          totalUnits: { decrement: 1 },
        },
      })
      .catch(() => {});

    return deleted;
  }
}
