import { Controller, Get, Put, Body, Query, UseGuards } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  @Get()
  getSettings(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.settingsService.getForCompany(this.resolveCompanyId(user, companyId));
  }

  @Put()
  updateSettings(
    @Body()
    body: {
      lateFeeType?: string;
      lateFeeAmount?: number;
      gracePeriodDays?: number;
      mgmtFeePct?: number;
    },
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.settingsService.updateForCompany(this.resolveCompanyId(user, companyId), body);
  }
}
