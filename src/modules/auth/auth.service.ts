import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../../database/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UserRole } from '@prisma/client';

const ALLOWED_PUBLIC_REGISTRATION_ROLES = new Set<UserRole>([
  UserRole.PROPERTY_MANAGER,
  UserRole.OWNER,
  UserRole.TENANT,
]);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async validateUser(email: string, pass: string): Promise<any> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      return null;
    }

    const isMatch = await bcrypt.compare(pass, user.passwordHash);
    if (isMatch) {
      if (!user.isVerified) {
        throw new UnauthorizedException('Account is suspended or inactive');
      }
      const { passwordHash: _passwordHash, ...result } = user;
      return result;
    }
    return null;
  }

  async login(loginDto: LoginDto) {
    const user = await this.validateUser(loginDto.email, loginDto.password);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Update last active timestamp
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    }).catch(() => {});

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        companyId: user.companyId,
        avatar: user.avatar,
        phone: user.phone,
      },
    };
  }

  async register(registerDto: RegisterDto) {
    const requestedRole = registerDto.role ?? UserRole.PROPERTY_MANAGER;
    if (!ALLOWED_PUBLIC_REGISTRATION_ROLES.has(requestedRole)) {
      throw new ForbiddenException(
        'Self-registration is not permitted for privileged or internal roles.',
      );
    }

    const existing = await this.usersService.findByEmail(registerDto.email);
    if (existing) {
      throw new ConflictException('An account with this email address already exists');
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(registerDto.password, saltRounds);

    let companyId: string | undefined;

    // If companyName is provided, create or link company
    if (registerDto.companyName) {
      const company = await this.prisma.company.create({
        data: {
          name: registerDto.companyName,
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
      companyId = company.id;
    }

    const user = await this.usersService.create({
      email: registerDto.email,
      passwordHash,
      fullName: registerDto.fullName,
      phone: registerDto.phone,
      role: requestedRole,
      companyId,
    });

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        companyId: user.companyId,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User profile not found');
    }
    return user;
  }

  async updateProfile(
    userId: string,
    dto: {
      fullName?: string;
      phone?: string;
      email?: string;
      entityName?: string;
      taxId?: string;
      payoutBankAccount?: string;
    },
  ) {
    return this.usersService.updateProfile(userId, dto);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (!currentPassword || !newPassword) {
      throw new BadRequestException('Current password and new password are required');
    }
    if (newPassword.trim().length < 8) {
      throw new BadRequestException('New password must be at least 8 characters');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User account not found');
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return { success: true, message: 'Password updated successfully' };
  }
}
