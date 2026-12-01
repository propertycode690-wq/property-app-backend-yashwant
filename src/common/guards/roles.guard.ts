import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: { role?: string } }>();
    const user = request?.user;

    if (!user || !user.role) {
      throw new UnauthorizedException('Authentication context is missing');
    }

    const normalizedUserRole = user.role.toUpperCase().replace(/\s+/g, '_');

    if (normalizedUserRole === 'SUPER_ADMIN') {
      return true;
    }

    const hasRole = requiredRoles.some(
      (role) => role.toUpperCase().replace(/\s+/g, '_') === normalizedUserRole,
    );

    if (!hasRole) {
      throw new ForbiddenException('You do not have permission to access this resource');
    }

    return true;
  }
}
