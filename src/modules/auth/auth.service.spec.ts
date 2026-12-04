jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn(),
}));

import { ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../../database/prisma.service';

describe('AuthService (Registration Security)', () => {
  let authService: AuthService;
  let usersServiceMock: { findByEmail: jest.Mock; create: jest.Mock };
  let jwtServiceMock: { sign: jest.Mock };
  let prismaMock: { company: { create: jest.Mock }; user: { update: jest.Mock } };

  beforeEach(() => {
    usersServiceMock = {
      findByEmail: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (data) => ({
        id: 'user-1',
        ...data,
        avatar: null,
      })),
    };
    jwtServiceMock = { sign: jest.fn().mockReturnValue('signed-jwt') };
    prismaMock = {
      company: { create: jest.fn().mockResolvedValue({ id: 'comp-1' }) },
      user: { update: jest.fn() },
    };

    authService = new AuthService(
      usersServiceMock as unknown as UsersService,
      jwtServiceMock as unknown as JwtService,
      prismaMock as unknown as PrismaService,
    );
  });

  it('rejects public registration for privileged or internal roles (SUPER_ADMIN, OWNER, PROPERTY_MANAGER, STAFF, ADMIN)', async () => {
    for (const role of [
      UserRole.SUPER_ADMIN,
      UserRole.OWNER,
      UserRole.PROPERTY_MANAGER,
      UserRole.STAFF,
      'ADMIN' as any,
    ]) {
      await expect(
        authService.register({
          email: 'attacker@example.com',
          password: 'password123',
          fullName: 'Attacker',
          role,
        }),
      ).rejects.toThrow(ForbiddenException);
    }
    expect(usersServiceMock.create).not.toHaveBeenCalled();
    expect(prismaMock.company.create).not.toHaveBeenCalled();
  });

  it('assigns TENANT by default when role is omitted without creating a company', async () => {
    const res = await authService.register({
      email: 'resident@example.com',
      password: 'password123',
      fullName: 'Resident User',
    });

    expect(usersServiceMock.create).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.TENANT, companyId: undefined }),
    );
    expect(prismaMock.company.create).not.toHaveBeenCalled();
    expect(res.user.role).toBe(UserRole.TENANT);
  });

  it('allows legitimate TENANT self-registration only', async () => {
    const tenantRes = await authService.register({
      email: 'tenant@example.com',
      password: 'password123',
      fullName: 'Tenant User',
      role: UserRole.TENANT,
    });
    expect(tenantRes.user.role).toBe(UserRole.TENANT);
    expect(prismaMock.company.create).not.toHaveBeenCalled();
  });
});
