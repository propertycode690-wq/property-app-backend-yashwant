import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { LeaseStatus, Prisma, UnitStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private buildCompanyScopeWhere(
    companyId?: string,
    managerId?: string,
    ownerId?: string,
  ): Prisma.TenantWhereInput | undefined {
    if (managerId) {
      return {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                managerId,
              },
            },
          },
        },
      };
    }
    if (ownerId) {
      return {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                ownerId,
              },
            },
          },
        },
      };
    }
    if (!companyId) {
      return undefined;
    }
    return {
      OR: [
        { companyId },
        { user: { companyId } },
        { leases: { some: { unit: { property: { companyId } } } } },
      ],
    };
  }

  async findAll(companyId?: string, managerId?: string, ownerId?: string) {
    const tenants = await this.prisma.tenant.findMany({
      where: this.buildCompanyScopeWhere(companyId, managerId, ownerId),
      include: {
        leases: {
          where: { status: 'ACTIVE' },
          include: {
            unit: {
              include: {
                property: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        user: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return tenants.map((t) => {
      const activeLease = t.leases[0];
      const nameParts = t.name.split(' ');
      const fName = nameParts[0] || 'Resident';
      const lName = nameParts.slice(1).join(' ') || '';
      const initials = `${fName[0] || 'R'}${lName[0] || ''}`.toUpperCase();

      return {
        id: t.id,
        initials,
        avatarBg: '#1765F5',
        firstName: fName,
        lastName: lName,
        preferredName: t.name,
        fullName: t.name,
        dob: t.dob || '01-01-1995',
        gender: t.gender || 'Male',
        nationality: t.nationality || 'American',
        email: t.email,
        phone: t.phone,
        alternatePhone: t.alternatePhone || '',
        property: activeLease?.unit?.property?.name || 'Unassigned',
        propertyId: activeLease?.unit?.property?.id || '',
        unitNumber: activeLease?.unit?.unitNumber || 'N/A',
        unitId: activeLease?.unit?.id || '',
        balanceDue: Number(t.balance) || 0,
        monthlyRent: activeLease ? Number(activeLease.monthlyRent) : 0,
        securityDeposit: activeLease ? Number(activeLease.securityDeposit) : 0,
        leaseStart: activeLease ? activeLease.startDate.toISOString().split('T')[0] : '',
        leaseEnd: activeLease ? activeLease.endDate.toISOString().split('T')[0] : '',
        status: (t.status || 'Active') as 'Active' | 'Pending' | 'Past / Evicted',
        idType: t.idType || 'Driver License',
        idNumber: t.idNumber || '',
        emergencyName: t.emergencyContact || '',
        emergencyRelation: t.emergencyRelation || '',
        emergencyPhone: t.emergencyPhone || '',
        employerName: t.employerName || '',
        jobPosition: t.jobPosition || '',
        monthlyIncome: t.monthlyIncome || '',
        employmentStatus: t.employmentStatus || 'Full-Time',
        currentAddress: t.currentAddress || '',
        previousAddress: t.previousAddress || '',
        pets: t.pets ? (Array.isArray(t.pets) ? t.pets : JSON.parse(String(t.pets))) : [],
        vehicles: t.vehicles ? (Array.isArray(t.vehicles) ? t.vehicles : JSON.parse(String(t.vehicles))) : [],
        photoFile: t.photoFile || undefined,
        govIdFile: t.govIdFile || undefined,
        incomeProofFile: t.incomeProofFile || undefined,
      };
    });
  }

  async findOne(id: string, companyId?: string, managerId?: string, ownerId?: string) {
    const scopeWhere = this.buildCompanyScopeWhere(companyId, managerId, ownerId);
    const where: Prisma.TenantWhereInput = scopeWhere ? { AND: [{ id }, scopeWhere] } : { id };

    const propPaymentFilter: Prisma.PropertyWhereInput | undefined =
      companyId || managerId || ownerId
        ? {
            ...(companyId ? { companyId } : {}),
            ...(managerId ? { managerId } : {}),
            ...(ownerId ? { ownerId } : {}),
          }
        : undefined;

    const tenant = await this.prisma.tenant.findFirst({
      where,
      include: {
        leases: {
          include: {
            unit: {
              include: {
                property: true,
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            role: true,
            companyId: true,
            isVerified: true,
          },
        },
        payments: propPaymentFilter
          ? {
              where: {
                OR: [
                  { invoice: { lease: { unit: { property: propPaymentFilter } } } },
                  { invoiceId: null },
                ],
              },
            }
          : true,
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant with ID ${id} not found`);
    }

    if ((tenant as any).user && 'passwordHash' in (tenant as any).user) {
      const { passwordHash: _ph, ...safeUser } = (tenant as any).user;
      (tenant as any).user = safeUser;
    }

    if (ownerId) {
      return {
        ...tenant,
        idNumber: null,
        govIdFile: null,
        incomeProofFile: null,
        monthlyIncome: null,
      };
    }

    return tenant;
  }

  async create(dto: CreateTenantDto, companyId?: string, managerId?: string) {
    let resolvedCompanyId = companyId;
    if (!resolvedCompanyId && dto.unitId) {
      const unit = await this.prisma.propertyUnit.findUnique({
        where: { id: dto.unitId },
        include: { property: { select: { companyId: true } } },
      });
      resolvedCompanyId = unit?.property?.companyId;
    }
    if (!resolvedCompanyId) {
      throw new ForbiddenException('Verified company context is required to create a tenant');
    }

    const fullName = `${dto.firstName.trim()} ${dto.lastName.trim()}`.trim();

    // 1. Optionally create or link User
    let userId: string | undefined = undefined;
    if (dto.email) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: dto.email.toLowerCase().trim() },
      });

      if (!existingUser) {
        const defaultPassword = dto.password || '123456';
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(defaultPassword, salt);

        const createdUser = await this.prisma.user.create({
          data: {
            email: dto.email.toLowerCase().trim(),
            passwordHash: hashedPassword,
            fullName,
            phone: dto.phone,
            role: UserRole.TENANT,
            companyId: resolvedCompanyId,
          },
        });
        userId = createdUser.id;
      } else {
        if (existingUser.role !== UserRole.TENANT) {
          throw new ConflictException(
            'This email address belongs to an existing staff, manager, or owner account and cannot be linked to a tenant profile',
          );
        }
        if (!existingUser.companyId || existingUser.companyId !== resolvedCompanyId) {
          throw new ForbiddenException('Cannot link a user belonging to another company');
        }
        if (existingUser.isVerified === false) {
          throw new ForbiddenException('Cannot link an inactive or suspended user account');
        }
        const existingTenantProfile = await this.prisma.tenant.findFirst({
          where: { userId: existingUser.id },
          select: { id: true },
        });
        if (existingTenantProfile) {
          throw new ConflictException('A tenant profile already exists for this email address');
        }
        userId = existingUser.id;
      }
    }

    // 2. Create Tenant Profile
    const tenant = await this.prisma.tenant.create({
      data: {
        userId,
        companyId: resolvedCompanyId,
        name: fullName,
        email: dto.email.toLowerCase().trim(),
        phone: dto.phone,
        alternatePhone: dto.alternatePhone,
        dob: dto.dob,
        gender: dto.gender || 'Male',
        nationality: dto.nationality || 'American',
        idType: dto.idType || 'Driver License',
        idNumber: dto.idNumber,
        emergencyContact: dto.emergencyName,
        emergencyRelation: dto.emergencyRelation,
        emergencyPhone: dto.emergencyPhone,
        employerName: dto.employerName,
        jobPosition: dto.jobPosition,
        monthlyIncome: dto.monthlyIncome,
        employmentStatus: dto.employmentStatus || 'Full-Time',
        currentAddress: dto.currentAddress,
        previousAddress: dto.previousAddress,
        pets: dto.pets ? (typeof dto.pets === 'string' ? JSON.parse(dto.pets) : dto.pets) : [],
        vehicles: dto.vehicles ? (typeof dto.vehicles === 'string' ? JSON.parse(dto.vehicles) : dto.vehicles) : [],
        photoFile: dto.photoFile,
        govIdFile: dto.govIdFile,
        incomeProofFile: dto.incomeProofFile,
        status: dto.status || 'Active',
        balance: dto.openingBalance || 0.0,
      },
    });

    // 3. Link Lease to Unit if unitId or propertyId/unitNumber provided (scoped to resolvedCompanyId)
    let targetUnitId = dto.unitId;
    if (!targetUnitId && dto.unitNumber) {
      let propId = dto.propertyId;
      if (!propId && dto.propertyName) {
        const prop = await this.prisma.property.findFirst({
          where: {
            name: dto.propertyName,
            companyId: resolvedCompanyId,
            ...(managerId ? { managerId } : {}),
          },
        });
        propId = prop?.id;
      }

      if (propId) {
        const unit = await this.prisma.propertyUnit.findFirst({
          where: {
            propertyId: propId,
            unitNumber: dto.unitNumber,
            property: {
              companyId: resolvedCompanyId,
              ...(managerId ? { managerId } : {}),
            },
          },
        });
        targetUnitId = unit?.id;
      }
      if (!targetUnitId) {
        throw new NotFoundException('Property unit not found');
      }
    } else if (targetUnitId) {
      const ownedUnit = await this.prisma.propertyUnit.findFirst({
        where: {
          id: targetUnitId,
          property: {
            companyId: resolvedCompanyId,
            ...(managerId ? { managerId } : {}),
          },
        },
      });
      if (!ownedUnit) {
        throw new NotFoundException('Property unit not found');
      }
    }

    if (targetUnitId) {
      const startDate = dto.leaseStart ? new Date(dto.leaseStart) : new Date();
      const endDate = dto.leaseEnd
        ? new Date(dto.leaseEnd)
        : new Date(new Date().setFullYear(startDate.getFullYear() + 1));

      await this.prisma.lease.create({
        data: {
          unitId: targetUnitId,
          tenantId: tenant.id,
          startDate,
          endDate,
          monthlyRent: dto.monthlyRent || 1500.0,
          securityDeposit: dto.securityDeposit || 1500.0,
          status: LeaseStatus.ACTIVE,
        },
      });

      // Update unit status to OCCUPIED
      await this.prisma.propertyUnit.update({
        where: { id: targetUnitId },
        data: { status: UnitStatus.OCCUPIED },
      });
    }

    return this.findOne(tenant.id, resolvedCompanyId);
  }

  async update(id: string, dto: UpdateTenantDto, companyId?: string, managerId?: string) {
    await this.findOne(id, companyId, managerId);

    const updateData: any = {};
    if (dto.firstName || dto.lastName) {
      const existing = await this.prisma.tenant.findUnique({ where: { id } });
      const currentParts = existing?.name.split(' ') || [];
      const f = dto.firstName || currentParts[0] || '';
      const l = dto.lastName || currentParts.slice(1).join(' ') || '';
      updateData.name = `${f} ${l}`.trim();
    }
    if (dto.email !== undefined) updateData.email = dto.email;
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    if (dto.alternatePhone !== undefined) updateData.alternatePhone = dto.alternatePhone;
    if (dto.dob !== undefined) updateData.dob = dto.dob;
    if (dto.gender !== undefined) updateData.gender = dto.gender;
    if (dto.nationality !== undefined) updateData.nationality = dto.nationality;
    if (dto.idType !== undefined) updateData.idType = dto.idType;
    if (dto.idNumber !== undefined) updateData.idNumber = dto.idNumber;
    if (dto.emergencyName !== undefined) updateData.emergencyContact = dto.emergencyName;
    if (dto.emergencyRelation !== undefined) updateData.emergencyRelation = dto.emergencyRelation;
    if (dto.emergencyPhone !== undefined) updateData.emergencyPhone = dto.emergencyPhone;
    if (dto.employerName !== undefined) updateData.employerName = dto.employerName;
    if (dto.jobPosition !== undefined) updateData.jobPosition = dto.jobPosition;
    if (dto.monthlyIncome !== undefined) updateData.monthlyIncome = dto.monthlyIncome;
    if (dto.employmentStatus !== undefined) updateData.employmentStatus = dto.employmentStatus;
    if (dto.currentAddress !== undefined) updateData.currentAddress = dto.currentAddress;
    if (dto.previousAddress !== undefined) updateData.previousAddress = dto.previousAddress;
    if (dto.pets !== undefined) updateData.pets = dto.pets;
    if (dto.vehicles !== undefined) updateData.vehicles = dto.vehicles;
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.openingBalance !== undefined) updateData.balance = dto.openingBalance;

    await this.prisma.tenant.update({
      where: { id },
      data: updateData,
    });

    return this.findOne(id, companyId, managerId);
  }

  async delete(id: string, companyId?: string, managerId?: string) {
    const tenant = await this.findOne(id, companyId, managerId);

    // Free up units associated with active leases
    for (const lease of tenant.leases) {
      if (lease.status === 'ACTIVE' && lease.unitId) {
        await this.prisma.propertyUnit
          .update({
            where: { id: lease.unitId },
            data: { status: UnitStatus.VACANT },
          })
          .catch(() => {});
      }
    }

    return this.prisma.tenant.delete({
      where: { id },
    });
  }

  async findMe(userId?: string) {
    if (!userId) {
      throw new NotFoundException('Authenticated user not found');
    }
    const tenant = await this.prisma.tenant.findFirst({
      where: { userId },
      include: {
        leases: {
          orderBy: { createdAt: 'desc' },
          include: { unit: { include: { property: true } } },
        },
      },
    });
    if (!tenant) {
      throw new NotFoundException('Tenant profile not found for this user');
    }
    return tenant;
  }

  private buildServiceTenantFilter(
    companyId?: string,
    user?: { id?: string; role?: string },
  ): Record<string, unknown> | undefined {
    const role = user?.role?.toUpperCase();
    if (role === 'PROPERTY_MANAGER' && user?.id) {
      return {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                managerId: user.id,
              },
            },
          },
        },
      };
    }
    if (role === 'OWNER' && user?.id) {
      return {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                ownerId: user.id,
              },
            },
          },
        },
      };
    }
    if (role === 'STAFF' && user?.id) {
      return {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                staffAssignments: { some: { staffId: user.id } },
              },
            },
          },
        },
      };
    }
    return undefined;
  }

  private buildServiceRecordWhere(
    id: string,
    companyId?: string,
    user?: { id?: string; role?: string },
  ): Record<string, unknown> {
    const where: Record<string, unknown> = { id };
    if (companyId) where.companyId = companyId;
    const tenantScope = this.buildServiceTenantFilter(companyId, user);
    if (tenantScope) where.tenant = tenantScope;
    return where;
  }

  private async resolveTenantIdForService(
    companyId: string | undefined,
    user?: { id?: string; role?: string },
    requestedTenantId?: string,
  ): Promise<string> {
    const role = user?.role?.toUpperCase();
    if (role === 'TENANT' && user?.id) {
      const own = await this.prisma.tenant.findFirst({ where: { userId: user.id } });
      if (!own) throw new NotFoundException('Tenant profile not found');
      return own.id;
    }
    if (!requestedTenantId) {
      throw new BadRequestException('tenantId is required');
    }
    const tenantScope = this.buildServiceTenantFilter(companyId, user);
    const where: Record<string, unknown> = tenantScope
      ? { id: requestedTenantId, ...tenantScope }
      : companyId
        ? {
            id: requestedTenantId,
            OR: [
              { companyId },
              { user: { companyId } },
              { leases: { some: { unit: { property: { companyId } } } } },
            ],
          }
        : { id: requestedTenantId };

    const tenant = await this.prisma.tenant.findFirst({ where });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant.id;
  }

  async listGatePasses(
    companyId?: string,
    user?: { id?: string; role?: string },
    tenantId?: string,
  ) {
    const where: Record<string, unknown> = {};
    if (companyId) where.companyId = companyId;
    if (user?.role?.toUpperCase() === 'TENANT' && user.id) {
      where.tenant = { userId: user.id };
    } else {
      if (tenantId) where.tenantId = tenantId;
      const tenantScope = this.buildServiceTenantFilter(companyId, user);
      if (tenantScope) where.tenant = tenantScope;
    }
    return this.prisma.visitorPass.findMany({
      where,
      include: { tenant: { select: { id: true, name: true } } },
      orderBy: { visitDate: 'desc' },
    });
  }

  async createGatePass(
    dto: {
      tenantId?: string;
      visitorName: string;
      visitorPhone?: string;
      purpose?: string;
      visitDate: string;
    },
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    if (!companyId) throw new ForbiddenException('Verified company context is required');
    const tenantId = await this.resolveTenantIdForService(companyId, user, dto.tenantId);
    const passCode = `GP-${Math.floor(100000 + Math.random() * 900000)}`;
    return this.prisma.visitorPass.create({
      data: {
        companyId,
        tenantId,
        visitorName: dto.visitorName,
        visitorPhone: dto.visitorPhone || null,
        purpose: dto.purpose || null,
        visitDate: new Date(dto.visitDate),
        passCode,
        status: 'ACTIVE',
      },
    });
  }

  async updateGatePass(
    id: string,
    dto: { status?: string; visitorName?: string; purpose?: string; visitDate?: string },
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    const existing = await this.prisma.visitorPass.findFirst({
      where: this.buildServiceRecordWhere(id, companyId, user),
      include: { tenant: { select: { userId: true } } },
    });
    if (!existing) throw new NotFoundException('Visitor pass not found');
    if (user?.role?.toUpperCase() === 'TENANT' && existing.tenant.userId !== user.id) {
      throw new ForbiddenException('Cannot modify another tenant visitor pass');
    }
    return this.prisma.visitorPass.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.visitorName !== undefined ? { visitorName: dto.visitorName } : {}),
        ...(dto.purpose !== undefined ? { purpose: dto.purpose } : {}),
        ...(dto.visitDate !== undefined ? { visitDate: new Date(dto.visitDate) } : {}),
      },
    });
  }

  async deleteGatePass(
    id: string,
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    const existing = await this.prisma.visitorPass.findFirst({
      where: this.buildServiceRecordWhere(id, companyId, user),
      include: { tenant: { select: { userId: true } } },
    });
    if (!existing) throw new NotFoundException('Visitor pass not found');
    if (user?.role?.toUpperCase() === 'TENANT' && existing.tenant.userId !== user.id) {
      throw new ForbiddenException('Cannot delete another tenant visitor pass');
    }
    await this.prisma.visitorPass.delete({ where: { id } });
    return { deleted: true, id };
  }

  async listPackages(
    companyId?: string,
    user?: { id?: string; role?: string },
    tenantId?: string,
  ) {
    const where: Record<string, unknown> = {};
    if (companyId) where.companyId = companyId;
    if (user?.role?.toUpperCase() === 'TENANT' && user.id) {
      where.tenant = { userId: user.id };
    } else {
      if (tenantId) where.tenantId = tenantId;
      const tenantScope = this.buildServiceTenantFilter(companyId, user);
      if (tenantScope) where.tenant = tenantScope;
    }
    return this.prisma.packageDelivery.findMany({
      where,
      include: { tenant: { select: { id: true, name: true } } },
      orderBy: { receivedAt: 'desc' },
    });
  }

  async createPackage(
    dto: {
      tenantId: string;
      carrier: string;
      trackingNo?: string;
      description?: string;
      lockerCode?: string;
    },
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    if (!companyId) throw new ForbiddenException('Verified company context is required');
    const tenantId = await this.resolveTenantIdForService(companyId, user, dto.tenantId);
    return this.prisma.packageDelivery.create({
      data: {
        companyId,
        tenantId,
        carrier: dto.carrier,
        trackingNo: dto.trackingNo || null,
        description: dto.description || null,
        lockerCode: dto.lockerCode || `L-${Math.floor(100 + Math.random() * 900)}`,
        status: 'RECEIVED',
      },
    });
  }

  async updatePackage(
    id: string,
    dto: { status?: string; lockerCode?: string },
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    const existing = await this.prisma.packageDelivery.findFirst({
      where: this.buildServiceRecordWhere(id, companyId, user),
      include: { tenant: { select: { userId: true } } },
    });
    if (!existing) throw new NotFoundException('Package delivery not found');
    if (user?.role?.toUpperCase() === 'TENANT') {
      if (existing.tenant.userId !== user.id) {
        throw new ForbiddenException('Cannot modify another tenant package');
      }
      return this.prisma.packageDelivery.update({
        where: { id },
        data: {
          status: 'COLLECTED',
          collectedAt: new Date(),
        },
      });
    }
    return this.prisma.packageDelivery.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.lockerCode !== undefined ? { lockerCode: dto.lockerCode } : {}),
        ...(dto.status === 'COLLECTED' ? { collectedAt: new Date() } : {}),
      },
    });
  }

  async deletePackage(
    id: string,
    companyId?: string,
    user?: { id?: string; role?: string },
  ) {
    const existing = await this.prisma.packageDelivery.findFirst({
      where: this.buildServiceRecordWhere(id, companyId, user),
    });
    if (!existing) throw new NotFoundException('Package delivery not found');
    await this.prisma.packageDelivery.delete({ where: { id } });
    return { deleted: true, id };
  }
}
