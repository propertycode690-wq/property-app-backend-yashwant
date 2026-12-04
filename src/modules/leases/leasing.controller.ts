import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { LeasingService } from './leasing.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreateLeadDto,
  CreateLeaseApplicationDto,
  CreateTenantScreeningDto,
  ReviewApplicationDto,
  UpdateLeadDto,
  UpdateLeaseApplicationDto,
  UpdateTenantScreeningDto,
} from './dto/leasing-pipeline.dto';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('leasing')
export class LeasingController {
  constructor(private readonly leasingService: LeasingService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  // ── Leads Pipeline ──

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER')
  @Get('leads')
  listLeads(
    @Query('search') search?: string,
    @Query('stage') stage?: string,
    @Query('status') status?: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.leasingService.listLeads(
      this.resolveCompanyId(user, companyId),
      search,
      stage,
      status,
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER')
  @Get('leads/:id')
  getLead(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.leasingService.getLead(id, this.resolveCompanyId(user), managerId, ownerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Post('leads')
  createLead(
    @Body() dto: CreateLeadDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.createLead(dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Patch('leads/:id')
  updateLead(
    @Param('id') id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.updateLead(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Delete('leads/:id')
  deleteLead(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.deleteLead(id, this.resolveCompanyId(user), managerId);
  }

  // ── Lease Applications ──

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER')
  @Get('applications')
  listApplications(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.leasingService.listApplications(
      this.resolveCompanyId(user, companyId),
      status,
      search,
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER')
  @Get('applications/:id')
  getApplication(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.leasingService.getApplication(id, this.resolveCompanyId(user), managerId, ownerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Post('applications')
  createApplication(
    @Body() dto: CreateLeaseApplicationDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.createApplication(dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Patch('applications/:id')
  updateApplication(
    @Param('id') id: string,
    @Body() dto: UpdateLeaseApplicationDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.updateApplication(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Post('applications/:id/approve')
  approveApplication(
    @Param('id') id: string,
    @Body() dto: ReviewApplicationDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.approveApplication(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Post('applications/:id/reject')
  rejectApplication(
    @Param('id') id: string,
    @Body() dto: ReviewApplicationDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.rejectApplication(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Delete('applications/:id')
  deleteApplication(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.deleteApplication(id, this.resolveCompanyId(user), managerId);
  }

  // ── Tenant Screening ──

  @Roles('PROPERTY_MANAGER')
  @Get('screenings')
  listScreenings(
    @Query('status') status?: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.listScreenings(
      this.resolveCompanyId(user, companyId),
      status,
      managerId,
    );
  }

  @Roles('PROPERTY_MANAGER')
  @Get('screenings/:id')
  getScreening(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.getScreening(id, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Post('screenings')
  createScreening(
    @Body() dto: CreateTenantScreeningDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.createScreening(dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Patch('screenings/:id')
  updateScreening(
    @Param('id') id: string,
    @Body() dto: UpdateTenantScreeningDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.updateScreening(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('PROPERTY_MANAGER')
  @Delete('screenings/:id')
  deleteScreening(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.leasingService.deleteScreening(id, this.resolveCompanyId(user), managerId);
  }
}
