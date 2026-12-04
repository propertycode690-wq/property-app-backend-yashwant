import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, User, UserRole } from '@prisma/client';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  }

  async findAuthUserById(id: string): Promise<Pick<
    User,
    'id' | 'email' | 'fullName' | 'role' | 'companyId' | 'isVerified'
  > | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        companyId: true,
        isVerified: true,
      },
    });
  }

  async findById(id: string): Promise<Omit<User, 'passwordHash'> | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        company: true,
        tenantProfile: true,
      },
    });

    if (!user) {
      return null;
    }

    const { passwordHash: _passwordHash, ...result } = user;
    return result as unknown as Omit<User, 'passwordHash'>;
  }

  async create(data: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    role?: UserRole;
    companyId?: string;
  }): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: data.email.toLowerCase().trim(),
        passwordHash: data.passwordHash,
        fullName: data.fullName,
        phone: data.phone,
        role: data.role || UserRole.PROPERTY_MANAGER,
        companyId: data.companyId,
      },
    });
  }

  async updateProfile(
    id: string,
    data: {
      fullName?: string;
      phone?: string;
      email?: string;
      entityName?: string;
      taxId?: string;
      payoutBankAccount?: string;
    },
  ): Promise<Omit<User, 'passwordHash'>> {
    let normalizedEmail: string | undefined;
    if (data.email !== undefined) {
      normalizedEmail = data.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new BadRequestException('Please enter a valid email address');
      }
      const existing = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException('Email address is already in use by another account');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(data.fullName !== undefined ? { fullName: data.fullName.trim() } : {}),
        ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(data.entityName !== undefined ? { entityName: data.entityName.trim() } : {}),
        ...(data.taxId !== undefined ? { taxId: data.taxId.trim() } : {}),
        ...(data.payoutBankAccount !== undefined ? { payoutBankAccount: data.payoutBankAccount.trim() } : {}),
      },
      include: {
        company: true,
        tenantProfile: true,
      },
    });

    const { passwordHash: _passwordHash, ...result } = updated;
    return result as unknown as Omit<User, 'passwordHash'>;
  }

  private mapRoleInput(role?: string): UserRole {
    const r = (role || '').toUpperCase().replace(/\s+/g, '_');
    if (r.includes('SUPER')) return UserRole.SUPER_ADMIN;
    if (r === 'ADMIN' || r === 'COMPANY_ADMIN' || r.includes('COLLECTION')) {
      throw new ForbiddenException('The requested role is not supported');
    }
    if (r.includes('OWNER')) return UserRole.OWNER;
    if (r.includes('TENANT')) return UserRole.TENANT;
    if (r.includes('MAINTENANCE') || r.includes('INSPECTION') || r.includes('STAFF')) {
      return UserRole.STAFF;
    }
    return UserRole.PROPERTY_MANAGER;
  }

  private assertCanCreateTargetRole(actorRole: string | undefined, targetRole: UserRole) {
    const actor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (actor === 'SUPER_ADMIN') {
      if (targetRole !== UserRole.OWNER) {
        throw new ForbiddenException('SUPER_ADMIN can only create OWNER accounts');
      }
      return;
    }
    if (actor === 'OWNER') {
      if (targetRole !== UserRole.PROPERTY_MANAGER) {
        throw new ForbiddenException('OWNER can only create PROPERTY_MANAGER accounts');
      }
      return;
    }
    if (actor === 'PROPERTY_MANAGER') {
      if (targetRole !== UserRole.TENANT && targetRole !== UserRole.STAFF) {
        throw new ForbiddenException('PROPERTY_MANAGER can only create TENANT and STAFF accounts');
      }
      return;
    }
    throw new ForbiddenException('Your role is not permitted to create user accounts');
  }

  private assertCanManageTargetRole(
    actorRole: string | undefined,
    targetRole: UserRole,
    nextRole?: UserRole,
  ) {
    const actor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (actor === 'SUPER_ADMIN') {
      if (nextRole !== undefined && nextRole !== targetRole && nextRole !== UserRole.OWNER) {
        throw new ForbiddenException('SUPER_ADMIN can only assign the OWNER role');
      }
      return;
    }
    if (targetRole === UserRole.SUPER_ADMIN || nextRole === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only SUPER_ADMIN can manage SUPER_ADMIN accounts');
    }
    if (targetRole === UserRole.OWNER || nextRole === UserRole.OWNER) {
      throw new ForbiddenException('Only SUPER_ADMIN can manage OWNER accounts');
    }
    if (actor === 'OWNER') {
      if (targetRole !== UserRole.PROPERTY_MANAGER || (nextRole !== undefined && nextRole !== UserRole.PROPERTY_MANAGER)) {
        throw new ForbiddenException('OWNER can only manage PROPERTY_MANAGER accounts');
      }
      return;
    }
    if (actor === 'PROPERTY_MANAGER') {
      if (targetRole === UserRole.PROPERTY_MANAGER || nextRole === UserRole.PROPERTY_MANAGER) {
        throw new ForbiddenException('PROPERTY_MANAGER cannot manage PROPERTY_MANAGER accounts');
      }
    }
  }

  private async buildActorVisibilityWhere(
    companyId: string | null | undefined,
    actorId?: string,
    actorRole?: string,
  ): Promise<Prisma.UserWhereInput | null> {
    const actor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (!actor || actor === 'SUPER_ADMIN') {
      return null;
    }
    if (!actorId) {
      return { id: '__unauthorized__' };
    }

    if (actor === 'OWNER') {
      const otherOwnerCount =
        companyId && this.prisma.user.count
          ? await this.prisma.user.count({
              where: {
                companyId,
                role: UserRole.OWNER,
                id: { not: actorId },
              },
            })
          : 0;

      const ownerPmCondition: Prisma.UserWhereInput =
        otherOwnerCount > 0
          ? {
              role: UserRole.PROPERTY_MANAGER,
              managedProperties: { some: { ownerId: actorId } },
            }
          : { role: UserRole.PROPERTY_MANAGER };

      return {
        OR: [
          ownerPmCondition,
          {
            role: UserRole.STAFF,
            OR: [
              { staffAssignments: { some: { property: { ownerId: actorId } } } },
              { assignedTasks: { some: { request: { property: { ownerId: actorId } } } } },
            ],
          },
          {
            role: UserRole.TENANT,
            tenantProfile: {
              leases: { some: { unit: { property: { ownerId: actorId } } } },
            },
          },
        ],
      };
    }

    if (actor === 'PROPERTY_MANAGER') {
      return {
        OR: [
          {
            role: UserRole.STAFF,
            OR: [
              { staffAssignments: { some: { property: { managerId: actorId } } } },
              { assignedTasks: { some: { request: { property: { managerId: actorId } } } } },
            ],
          },
          {
            role: UserRole.TENANT,
            tenantProfile: {
              leases: { some: { unit: { property: { managerId: actorId } } } },
            },
          },
        ],
      };
    }

    return { id: actorId };
  }

  private formatRoleLabel(role: UserRole): string {
    switch (role) {
      case UserRole.SUPER_ADMIN:
        return 'Super Admin';
      case UserRole.PROPERTY_MANAGER:
        return 'Property Manager';
      case UserRole.STAFF:
        return 'Maintenance Staff';
      case UserRole.OWNER:
        return 'Owner';
      case UserRole.TENANT:
        return 'Tenant';
      default:
        return 'Staff';
    }
  }

  async listForCompany(
    companyId?: string | null,
    roleFilter?: string,
    actorId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (!companyId && normalizedActor !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Verified company context is required');
    }

    const clauses: Prisma.UserWhereInput[] = [];
    if (companyId) {
      clauses.push({ companyId });
    }
    if (roleFilter && roleFilter.trim()) {
      clauses.push({ role: this.mapRoleInput(roleFilter) });
    }
    const visibility = await this.buildActorVisibilityWhere(companyId, actorId, actorRole);
    if (visibility) {
      clauses.push(visibility);
    }

    const where: Prisma.UserWhereInput =
      clauses.length === 0 ? {} : clauses.length === 1 ? clauses[0] : { AND: clauses };

    const includeOwnerPortfolioCounts =
      normalizedActor === 'SUPER_ADMIN' &&
      Boolean(roleFilter && roleFilter.trim()) &&
      this.mapRoleInput(roleFilter) === UserRole.OWNER;

    const canUseRawPortfolioQuery =
      includeOwnerPortfolioCounts && typeof this.prisma.$queryRaw === 'function';

    const [users, rawPortfolioRows] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          isVerified: true,
          ...(includeOwnerPortfolioCounts && !canUseRawPortfolioQuery
            ? {
                ownedProperties: {
                  select: {
                    id: true,
                    managerId: true,
                    units: {
                      select: {
                        leases: {
                          where: { status: 'ACTIVE' },
                          select: { tenantId: true },
                        },
                      },
                    },
                  },
                },
              }
            : {}),
        },
      }),
      canUseRawPortfolioQuery
        ? this.prisma.$queryRaw<
            Array<{
              ownerId: string;
              propertiesCount: bigint | number;
              assignedManagersCount: bigint | number;
              tenantsCount: bigint | number;
            }>
          >`
            SELECT
              p.owner_id AS ownerId,
              COUNT(DISTINCT p.id) AS propertiesCount,
              COUNT(DISTINCT p.manager_id) AS assignedManagersCount,
              COUNT(DISTINCT l.tenant_id) AS tenantsCount
            FROM properties p
            LEFT JOIN property_units u ON u.property_id = p.id
            LEFT JOIN leases l ON l.unit_id = u.id AND l.status = 'ACTIVE'
            WHERE p.owner_id IS NOT NULL
            GROUP BY p.owner_id
          `
        : Promise.resolve([]),
    ]);

    const portfolioByOwner = new Map<
      string,
      { propertiesCount: number; assignedManagersCount: number; tenantsCount: number }
    >();
    if (Array.isArray(rawPortfolioRows)) {
      for (const row of rawPortfolioRows) {
        if (row?.ownerId) {
          portfolioByOwner.set(String(row.ownerId), {
            propertiesCount: Number(row.propertiesCount ?? 0),
            assignedManagersCount: Number(row.assignedManagersCount ?? 0),
            tenantsCount: Number(row.tenantsCount ?? 0),
          });
        }
      }
    }

    return users.map((u: any) => {
      const base = {
        id: u.id,
        name: u.fullName,
        email: u.email,
        phone: u.phone || '',
        role: this.formatRoleLabel(u.role),
        status: u.isVerified ? 'Active' : 'Suspended',
      };
      if (!includeOwnerPortfolioCounts) {
        return base;
      }
      if (canUseRawPortfolioQuery) {
        const counts = portfolioByOwner.get(String(u.id));
        return {
          ...base,
          propertiesCount: counts?.propertiesCount ?? 0,
          assignedManagersCount: counts?.assignedManagersCount ?? 0,
          tenantsCount: counts?.tenantsCount ?? 0,
        };
      }
      const props = u.ownedProperties || [];
      const managerIds = new Set(
        props.map((p: any) => p.managerId).filter((id: any): id is string => Boolean(id)),
      );
      const tenantIds = new Set<string>();
      for (const p of props) {
        for (const unit of p.units || []) {
          for (const lease of unit.leases || []) {
            if (lease.tenantId) tenantIds.add(lease.tenantId);
          }
        }
      }
      return {
        ...base,
        propertiesCount: props.length,
        assignedManagersCount: managerIds.size,
        tenantsCount: tenantIds.size,
      };
    });
  }

  async createForCompany(
    companyId: string | null | undefined,
    dto: { fullName: string; email: string; phone?: string; role?: string; password?: string },
    actorRole?: string,
  ) {
    const targetRole = this.mapRoleInput(dto.role);
    this.assertCanCreateTargetRole(actorRole, targetRole);

    const normalizedEmail = dto.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new BadRequestException('Please enter a valid email address');
    }
    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    const actor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    let resolvedCompanyId = companyId;
    if (actor === 'SUPER_ADMIN' && targetRole === UserRole.OWNER && this.prisma.company?.create) {
      const ownerCompany = await this.prisma.company.create({
        data: {
          name: `${dto.fullName.trim()} Portfolio`,
          settings: {
            create: {
              lateFeeType: 'PERCENTAGE',
              lateFeeAmount: 5.0,
              gracePeriodDays: 5,
              mgmtFeePct: 8.0,
            },
          },
        },
      });
      resolvedCompanyId = ownerCompany.id;
    }

    if (!resolvedCompanyId) {
      throw new ForbiddenException('Verified company context is required');
    }

    const passwordHash = await bcrypt.hash(dto.password?.trim() || 'Staff@123', 10);
    const created = await this.prisma.user.create({
      data: {
        companyId: resolvedCompanyId,
        fullName: dto.fullName.trim(),
        email: normalizedEmail,
        phone: dto.phone?.trim() || null,
        role: targetRole,
        passwordHash,
        isVerified: true,
      },
    });

    if (targetRole === UserRole.TENANT) {
      await this.prisma.tenant.create({
        data: {
          companyId: resolvedCompanyId,
          userId: created.id,
          name: created.fullName,
          email: created.email,
          phone: created.phone || '',
          status: 'Active',
        },
      });
    }

    return {
      id: created.id,
      companyId: resolvedCompanyId,
      name: created.fullName,
      email: created.email,
      phone: created.phone || '',
      role: this.formatRoleLabel(created.role),
      status: created.isVerified ? 'Active' : 'Suspended',
    };
  }

  async updateForCompany(
    companyId: string | null | undefined,
    id: string,
    dto: { fullName?: string; email?: string; phone?: string; role?: string },
    actorId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (!companyId && normalizedActor !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Verified company context is required');
    }
    const visibility =
      actorId && id === actorId
        ? null
        : await this.buildActorVisibilityWhere(companyId, actorId, actorRole);
    const idAndCompanyFilter: Prisma.UserWhereInput = companyId ? { id, companyId } : { id };
    const existing = await this.prisma.user.findFirst({
      where: visibility ? { AND: [idAndCompanyFilter, visibility] } : idAndCompanyFilter,
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    if (actorId && id === actorId && dto.role !== undefined) {
      const requestedRole = this.mapRoleInput(dto.role);
      if (requestedRole !== existing.role) {
        throw new ForbiddenException('You cannot modify your own role');
      }
    }

    const nextRole = dto.role !== undefined ? this.mapRoleInput(dto.role) : undefined;
    this.assertCanManageTargetRole(actorRole, existing.role, nextRole);

    let normalizedEmail: string | undefined;
    if (dto.email !== undefined) {
      normalizedEmail = dto.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new BadRequestException('Please enter a valid email address');
      }
      const conflict = await this.findByEmail(normalizedEmail);
      if (conflict && conflict.id !== id) {
        throw new ConflictException('A user with this email already exists');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(nextRole !== undefined ? { role: nextRole } : {}),
      },
    });

    if (updated.role === UserRole.TENANT) {
      const targetCompanyId = companyId || updated.companyId;
      const existingTenant = await this.prisma.tenant.findUnique({
        where: { userId: updated.id },
        select: { id: true },
      });
      if (!existingTenant && targetCompanyId) {
        await this.prisma.tenant.create({
          data: {
            companyId: targetCompanyId,
            userId: updated.id,
            name: updated.fullName,
            email: updated.email,
            phone: updated.phone || '',
            status: 'Active',
          },
        });
      }
    }

    return {
      id: updated.id,
      name: updated.fullName,
      email: updated.email,
      phone: updated.phone || '',
      role: this.formatRoleLabel(updated.role),
      status: updated.isVerified ? 'Active' : 'Suspended',
    };
  }

  async updateStatusForCompany(
    companyId: string | null | undefined,
    id: string,
    status: 'Active' | 'Suspended' | 'Revoked',
    actorId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (!companyId && normalizedActor !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Verified company context is required');
    }
    if (actorId && id === actorId && status !== 'Active') {
      throw new BadRequestException('You cannot suspend or revoke your own account');
    }
    const visibility = await this.buildActorVisibilityWhere(companyId, actorId, actorRole);
    const idAndCompanyFilter: Prisma.UserWhereInput = companyId ? { id, companyId } : { id };
    const existing = await this.prisma.user.findFirst({
      where: visibility ? { AND: [idAndCompanyFilter, visibility] } : idAndCompanyFilter,
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }
    this.assertCanManageTargetRole(actorRole, existing.role);
    const isVerified = status === 'Active';
    await this.prisma.user.update({
      where: { id },
      data: { isVerified },
    });
    return { id, status };
  }

  async deleteForCompany(
    companyId: string | null | undefined,
    id: string,
    currentUserId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = (actorRole || '').toUpperCase().replace(/\s+/g, '_');
    if (!companyId && normalizedActor !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Verified company context is required');
    }
    if (currentUserId && id === currentUserId) {
      throw new BadRequestException('You cannot delete your own currently logged-in account');
    }
    const visibility = await this.buildActorVisibilityWhere(companyId, currentUserId, actorRole);
    const idAndCompanyFilter: Prisma.UserWhereInput = companyId ? { id, companyId } : { id };
    const existing = await this.prisma.user.findFirst({
      where: visibility ? { AND: [idAndCompanyFilter, visibility] } : idAndCompanyFilter,
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }
    this.assertCanManageTargetRole(actorRole, existing.role);
    await this.prisma.user.delete({ where: { id } });
    return { id, deleted: true };
  }
}
