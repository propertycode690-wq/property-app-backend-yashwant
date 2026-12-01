import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { MaintenanceCategory, MaintenanceStatus, PriorityLevel } from '@prisma/client';
import { MaintenanceService } from './maintenance.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenanceService: MaintenanceService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'STAFF', 'TENANT')
  @Get()
  findAll(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const tenantUserId = user?.role?.toUpperCase() === 'TENANT' ? user.id : undefined;
    return this.maintenanceService.findAll(this.resolveCompanyId(user, companyId), tenantUserId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'TENANT')
  @Post()
  create(
    @Body()
    body: {
      propertyId: string;
      tenantId?: string;
      title: string;
      category?: MaintenanceCategory;
      priority?: PriorityLevel;
      estimatedCost?: number;
      description: string;
    },
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.create(body, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'STAFF')
  @Patch(':id')
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: MaintenanceStatus,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.updateStatus(id, status, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post(':id/work-orders')
  dispatchWorkOrder(
    @Param('id') id: string,
    @Body() body: { assignedUserId?: string; instructions?: string; scheduledDate?: string },
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.dispatchWorkOrder(id, body, this.resolveCompanyId(user));
  }
}
