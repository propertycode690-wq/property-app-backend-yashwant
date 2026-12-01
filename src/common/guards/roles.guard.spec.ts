import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function mockContext(user?: { role?: string }): ExecutionContext {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  it('allows access when no @Roles metadata is set', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(mockContext({ role: 'TENANT' }))).toBe(true);
  });

  it('rejects with 401 when user context is missing on a role-protected route', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['PROPERTY_MANAGER']);
    expect(() => guard.canActivate(mockContext(undefined))).toThrow(UnauthorizedException);
  });

  it('allows authorized role and multiple allowed roles', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['OWNER', 'PROPERTY_MANAGER']);
    expect(guard.canActivate(mockContext({ role: 'PROPERTY_MANAGER' }))).toBe(true);
    expect(guard.canActivate(mockContext({ role: 'OWNER' }))).toBe(true);
  });

  it('rejects unauthorized role with 403 ForbiddenException', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['ADMIN', 'PROPERTY_MANAGER']);
    expect(() => guard.canActivate(mockContext({ role: 'TENANT' }))).toThrow(ForbiddenException);
  });

  it('allows SUPER_ADMIN access to role-protected routes', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['PROPERTY_MANAGER']);
    expect(guard.canActivate(mockContext({ role: 'SUPER_ADMIN' }))).toBe(true);
  });
});
