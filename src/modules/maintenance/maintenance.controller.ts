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
import { MaintenanceService } from './maintenance.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreateMaintenanceDto,
  CreateWorkOrderDto,
  UpdateMaintenanceStatusDto,
  UpdateWorkOrderDto,
} from './dto/maintenance.dto';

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
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.maintenanceService.findAll(
      this.resolveCompanyId(user, companyId),
      tenantUserId,
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'STAFF')
  @Get('overview')
  getOverview(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.getOverview(this.resolveCompanyId(user, companyId));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER')
  @Get('staff')
  listStaff(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.listStaff(this.resolveCompanyId(user, companyId));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post('staff')
  createStaff(
    @Body() body: { fullName: string; email: string; phone?: string },
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.createStaff(body, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'STAFF')
  @Get('inspections')
  listInspections(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    const staffUserId = role === 'STAFF' ? user?.id : undefined;
    return this.maintenanceService.listInspections(
      this.resolveCompanyId(user, companyId),
      managerId,
      ownerId,
      staffUserId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post('inspections')
  createInspection(
    @Body()
    body: {
      propertyId: string;
      unitId?: string;
      inspectorId?: string;
      scheduledDate: string;
      notes?: string;
    },
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.maintenanceService.createInspection(body, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'STAFF')
  @Patch('inspections/:id')
  updateInspection(
    @Param('id') id: string,
    @Body() body: { status?: string; notes?: string; findings?: string; scheduledDate?: string },
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const staffUserId = role === 'STAFF' ? user?.id : undefined;
    return this.maintenanceService.updateInspection(
      id,
      body,
      this.resolveCompanyId(user),
      staffUserId,
      managerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete('inspections/:id')
  removeInspection(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.maintenanceService.removeInspection(id, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'STAFF')
  @Get('work-orders')
  listWorkOrders(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const staffUserId = user?.role?.toUpperCase() === 'STAFF' ? user.id : undefined;
    return this.maintenanceService.listWorkOrders(
      this.resolveCompanyId(user, companyId),
      staffUserId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'STAFF')
  @Patch('work-orders/:workOrderId')
  updateWorkOrder(
    @Param('workOrderId') workOrderId: string,
    @Body() body: UpdateWorkOrderDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const staffUserId = role === 'STAFF' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.maintenanceService.updateWorkOrder(
      workOrderId,
      body,
      this.resolveCompanyId(user),
      staffUserId,
      managerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete('work-orders/:workOrderId')
  removeWorkOrder(
    @Param('workOrderId') workOrderId: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.maintenanceService.removeWorkOrder(
      workOrderId,
      this.resolveCompanyId(user),
      managerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'STAFF', 'TENANT')
  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    const staffUserId = role === 'STAFF' ? user?.id : undefined;
    return this.maintenanceService.findOne(
      id,
      this.resolveCompanyId(user),
      tenantUserId,
      managerId,
      ownerId,
      staffUserId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.maintenanceService.remove(id, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'TENANT')
  @Post()
  create(
    @Body() body: CreateMaintenanceDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.create(body, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'STAFF')
  @Patch(':id')
  updateStatus(
    @Param('id') id: string,
    @Body() body: UpdateMaintenanceStatusDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const staffUserId = role === 'STAFF' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.maintenanceService.updateStatus(
      id,
      body.status,
      this.resolveCompanyId(user),
      staffUserId,
      managerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post(':id/work-orders')
  dispatchWorkOrder(
    @Param('id') id: string,
    @Body() body: CreateWorkOrderDto,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.maintenanceService.dispatchWorkOrder(id, body, this.resolveCompanyId(user));
  }
}
