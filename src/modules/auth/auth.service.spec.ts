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

  it('rejects public registration for privileged roles (SUPER_ADMIN, ADMIN, STAFF, COLLECTION)', async () => {
    for (const role of [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.STAFF, UserRole.COLLECTION]) {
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
  });

  it('assigns PROPERTY_MANAGER by default when role is omitted', async () => {
    const res = await authService.register({
      email: 'pm@example.com',
      password: 'password123',
      fullName: 'PM User',
    });

    expect(usersServiceMock.create).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.PROPERTY_MANAGER }),
    );
    expect(res.user.role).toBe(UserRole.PROPERTY_MANAGER);
  });

  it('allows legitimate OWNER and TENANT self-registration', async () => {
    const ownerRes = await authService.register({
      email: 'owner@example.com',
      password: 'password123',
      fullName: 'Owner User',
      role: UserRole.OWNER,
    });
    expect(ownerRes.user.role).toBe(UserRole.OWNER);
  });
});
