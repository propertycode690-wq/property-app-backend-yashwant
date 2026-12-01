import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class CompanyScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: { role?: string; companyId?: string | null };
      params?: Record<string, string | undefined>;
      body?: Record<string, unknown>;
      query?: Record<string, unknown>;
    }>();

    const user = request?.user;
    if (!user) {
      throw new UnauthorizedException('Authentication context is missing');
    }

    const normalizedRole = (user.role || '').toUpperCase().replace(/\s+/g, '_');
    if (normalizedRole === 'SUPER_ADMIN') {
      return true;
    }

    if (!user.companyId) {
      throw new ForbiddenException(
        'Access denied: User does not belong to an authorized company.',
      );
    }

    const requestedCompanyId =
      request.params?.companyId ||
      (typeof request.body?.companyId === 'string' ? request.body.companyId : undefined) ||
      (typeof request.query?.companyId === 'string' ? request.query.companyId : undefined);

    if (requestedCompanyId && requestedCompanyId !== user.companyId) {
      throw new ForbiddenException(
        'Access denied: You cannot access or modify resources belonging to another company.',
      );
    }

    return true;
  }
}
