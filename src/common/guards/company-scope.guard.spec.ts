import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CompanyScopeGuard } from './company-scope.guard';

describe('CompanyScopeGuard', () => {
  let reflector: Reflector;
  let guard: CompanyScopeGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new CompanyScopeGuard(reflector);
  });

  function mockContext(
    req: {
      user?: { role?: string; companyId?: string | null };
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: Record<string, unknown>;
    },
    isPublic = false,
  ): ExecutionContext {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(isPublic);
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as unknown as ExecutionContext;
  }

  it('allows public routes without user context', () => {
    expect(guard.canActivate(mockContext({}, true))).toBe(true);
  });

  it('rejects missing user context on protected routes', () => {
    expect(() => guard.canActivate(mockContext({}))).toThrow(UnauthorizedException);
  });

  it('rejects non-SUPER_ADMIN users with missing companyId', () => {
    expect(() =>
      guard.canActivate(mockContext({ user: { role: 'PROPERTY_MANAGER', companyId: null } })),
    ).toThrow(ForbiddenException);
  });

  it('rejects cross-company access via query, params, or body', () => {
    const user = { role: 'PROPERTY_MANAGER', companyId: 'comp-a' };

    expect(() =>
      guard.canActivate(mockContext({ user, query: { companyId: 'comp-b' } })),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(mockContext({ user, params: { companyId: 'comp-b' } })),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(mockContext({ user, body: { companyId: 'comp-b' } })),
    ).toThrow(ForbiddenException);
  });

  it('allows same-company requests and SUPER_ADMIN requests', () => {
    expect(
      guard.canActivate(
        mockContext({
          user: { role: 'PROPERTY_MANAGER', companyId: 'comp-a' },
          query: { companyId: 'comp-a' },
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        mockContext({
          user: { role: 'SUPER_ADMIN', companyId: null },
          query: { companyId: 'comp-b' },
        }),
      ),
    ).toBe(true);
  });
});
