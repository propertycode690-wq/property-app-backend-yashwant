jest.mock('../common/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: class JwtAuthGuard {},
}));

import 'reflect-metadata';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../common/guards/roles.guard';
import { SettingsController } from './settings/settings.controller';
import { SettingsService } from './settings/settings.service';

function createRolesContext(
  handler: any,
  ctrl: any,
  user: { id: string; role: string; companyId?: string | null },
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => ctrl,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('Phase 3.1 Settings Authorization & Company Isolation', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);

  it('GET /settings permits SUPER_ADMIN, OWNER, PROPERTY_MANAGER and denies STAFF, TENANT, ADMIN', () => {
    const allowedRoles = ['SUPER_ADMIN', 'OWNER', 'PROPERTY_MANAGER'];
    for (const role of allowedRoles) {
      expect(
        guard.canActivate(
          createRolesContext(
            SettingsController.prototype.getSettings,
            SettingsController,
            { id: `u-${role}`, role, companyId: 'comp-1' },
          ),
        ),
      ).toBe(true);
    }

    for (const role of ['STAFF', 'TENANT', 'ADMIN']) {
      expect(() =>
        guard.canActivate(
          createRolesContext(
            SettingsController.prototype.getSettings,
            SettingsController,
            { id: `u-${role}`, role, companyId: 'comp-1' },
          ),
        ),
      ).toThrow(ForbiddenException);
    }
  });

  it('PUT /settings blocks SUPER_ADMIN, STAFF, TENANT, ADMIN and permits company admins (OWNER, PROPERTY_MANAGER)', () => {
    for (const role of ['OWNER', 'PROPERTY_MANAGER']) {
      expect(
        guard.canActivate(
          createRolesContext(
            SettingsController.prototype.updateSettings,
            SettingsController,
            { id: `u-${role}`, role, companyId: 'comp-1' },
          ),
        ),
      ).toBe(true);
    }

    for (const role of ['SUPER_ADMIN', 'STAFF', 'TENANT', 'ADMIN']) {
      expect(() =>
        guard.canActivate(
          createRolesContext(
            SettingsController.prototype.updateSettings,
            SettingsController,
            { id: `u-${role}`, role, companyId: null },
          ),
        ),
      ).toThrow(ForbiddenException);
    }
  });

  it('SettingsController.updateSettings ignores ?companyId query override for OWNER and PROPERTY_MANAGER', async () => {
    const mockSettingsService = {
      updateForCompany: jest.fn().mockResolvedValue({ companyId: 'comp-own' }),
    } as unknown as SettingsService;
    const ctrl = new SettingsController(mockSettingsService);

    await ctrl.updateSettings(
      { companyName: 'Updated Co' },
      'comp-victim',
      { role: 'PROPERTY_MANAGER', companyId: 'comp-own' },
    );
    expect(mockSettingsService.updateForCompany).toHaveBeenCalledWith(
      'comp-own',
      { companyName: 'Updated Co' },
    );

    await ctrl.updateSettings(
      { companyName: 'Owner Update' },
      'comp-victim',
      { role: 'OWNER', companyId: 'comp-owner-1' },
    );
    expect(mockSettingsService.updateForCompany).toHaveBeenCalledWith(
      'comp-owner-1',
      { companyName: 'Owner Update' },
    );
  });

  it('SettingsController.getSettings rejects non-SUPER_ADMIN users without a companyId via SettingsService', async () => {
    const prisma = {} as any;
    const svc = new SettingsService(prisma);
    const ctrl = new SettingsController(svc);

    await expect(
      ctrl.getSettings('comp-other', { role: 'OWNER', companyId: null }),
    ).rejects.toThrow(ForbiddenException);
  });
});
