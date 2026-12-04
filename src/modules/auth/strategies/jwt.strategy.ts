import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';

const ACTIVE_USER_ROLES = new Set<string>([
  'SUPER_ADMIN',
  'OWNER',
  'PROPERTY_MANAGER',
  'STAFF',
  'TENANT',
]);

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  companyId?: string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    const secret = configService.getOrThrow<string>('app.jwt.secret');
    if (!secret) {
      throw new Error('JWT secret is not configured');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    const user =
      typeof this.usersService.findAuthUserById === 'function'
        ? await this.usersService.findAuthUserById(payload.sub)
        : await this.usersService.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }
    if (!user.isVerified) {
      throw new UnauthorizedException('Account is suspended or inactive');
    }
    const normalizedRole = String(user.role || '').toUpperCase().replace(/\s+/g, '_');
    if (!ACTIVE_USER_ROLES.has(normalizedRole)) {
      throw new UnauthorizedException('User role is no longer supported; please contact a Super Admin');
    }
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      companyId: user.companyId,
    };
  }
}
