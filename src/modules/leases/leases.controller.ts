import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { LeaseStatus } from '@prisma/client';
import { LeasesService } from './leases.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('leases')
export class LeasesController {
  constructor(private readonly leasesService: LeasesService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION', 'TENANT')
  @Get()
  findAll(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const tenantUserId = user?.role?.toUpperCase() === 'TENANT' ? user.id : undefined;
    return this.leasesService.findAll(this.resolveCompanyId(user, companyId), tenantUserId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post()
  create(
    @Body()
    body: {
      unitId: string;
      tenantId: string;
      startDate: string;
      endDate: string;
      monthlyRent: number;
      securityDeposit?: number;
    },
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.leasesService.create(body, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Patch(':id')
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: LeaseStatus,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.leasesService.updateStatus(id, status, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.leasesService.remove(id, this.resolveCompanyId(user));
  }
}
