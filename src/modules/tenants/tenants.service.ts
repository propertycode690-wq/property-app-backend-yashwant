import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { LeaseStatus, Prisma, UnitStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private buildCompanyScopeWhere(companyId?: string): Prisma.TenantWhereInput | undefined {
    if (!companyId) {
      return undefined;
    }
    return {
      OR: [
        { user: { companyId } },
        { leases: { some: { unit: { property: { companyId } } } } },
      ],
    };
  }

  async findAll(companyId?: string) {
    const tenants = await this.prisma.tenant.findMany({
      where: this.buildCompanyScopeWhere(companyId),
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

  async findOne(id: string, companyId?: string) {
    const where: Prisma.TenantWhereInput = companyId
      ? { AND: [{ id }, this.buildCompanyScopeWhere(companyId)!] }
      : { id };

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
        user: true,
        payments: true,
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant with ID ${id} not found`);
    }

    return tenant;
  }

  async create(dto: CreateTenantDto, companyId?: string) {
    if (!companyId) {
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
            companyId,
          },
        });
        userId = createdUser.id;
      } else {
        if (existingUser.companyId && existingUser.companyId !== companyId) {
          throw new ForbiddenException('Cannot link a user belonging to another company');
        }
        userId = existingUser.id;
      }
    }

    // 2. Create Tenant Profile
    const tenant = await this.prisma.tenant.create({
      data: {
        userId,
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

    // 3. Link Lease to Unit if unitId or propertyId/unitNumber provided (scoped to companyId)
    let targetUnitId = dto.unitId;
    if (!targetUnitId && dto.unitNumber) {
      let propId = dto.propertyId;
      if (!propId && dto.propertyName) {
        const prop = await this.prisma.property.findFirst({
          where: { name: dto.propertyName, companyId },
        });
        propId = prop?.id;
      }

      if (propId) {
        const unit = await this.prisma.propertyUnit.findFirst({
          where: {
            propertyId: propId,
            unitNumber: dto.unitNumber,
            property: { companyId },
          },
        });
        targetUnitId = unit?.id;
      }
    } else if (targetUnitId) {
      const ownedUnit = await this.prisma.propertyUnit.findFirst({
        where: { id: targetUnitId, property: { companyId } },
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

    return this.findOne(tenant.id, companyId);
  }

  async update(id: string, dto: UpdateTenantDto, companyId?: string) {
    await this.findOne(id, companyId);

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

    return this.findOne(id, companyId);
  }

  async delete(id: string, companyId?: string) {
    const tenant = await this.findOne(id, companyId);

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
}
