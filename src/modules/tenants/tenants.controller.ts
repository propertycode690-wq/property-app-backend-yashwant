import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import {
  CreatePackageDeliveryDto,
  CreateVisitorPassDto,
  UpdatePackageDeliveryDto,
  UpdateVisitorPassDto,
} from './dto/tenant-services.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  private resolveManagerId(user?: { id?: string; role?: string }): string | undefined {
    return user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user.id : undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Get()
  async findAll(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.findAll(
      this.resolveCompanyId(user, companyId),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() createTenantDto: CreateTenantDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.create(
      createTenantDto,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'TENANT')
  @Get('me')
  async getMyProfile(@CurrentUser() user?: { id?: string }) {
    return this.tenantsService.findMe(user?.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'TENANT')
  @Get('services/gate-passes')
  async listGatePasses(
    @Query('tenantId') tenantId?: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.listGatePasses(this.resolveCompanyId(user, companyId), user, tenantId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'TENANT')
  @Post('services/gate-passes')
  @HttpCode(HttpStatus.CREATED)
  async createGatePass(
    @Body() dto: CreateVisitorPassDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.createGatePass(dto, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'TENANT')
  @Patch('services/gate-passes/:id')
  async updateGatePass(
    @Param('id') id: string,
    @Body() dto: UpdateVisitorPassDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.updateGatePass(id, dto, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'TENANT')
  @Delete('services/gate-passes/:id')
  async deleteGatePass(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.deleteGatePass(id, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'TENANT')
  @Get('services/packages')
  async listPackages(
    @Query('tenantId') tenantId?: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.listPackages(this.resolveCompanyId(user, companyId), user, tenantId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'STAFF')
  @Post('services/packages')
  @HttpCode(HttpStatus.CREATED)
  async createPackage(
    @Body() dto: CreatePackageDeliveryDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.createPackage(dto, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'STAFF', 'TENANT')
  @Patch('services/packages/:id')
  async updatePackage(
    @Param('id') id: string,
    @Body() dto: UpdatePackageDeliveryDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.updatePackage(id, dto, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete('services/packages/:id')
  async deletePackage(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.deletePackage(id, this.resolveCompanyId(user), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.findOne(
      id,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updateTenantDto: UpdateTenantDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.update(
      id,
      updateTenantDto,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete(':id')
  async delete(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.tenantsService.delete(
      id,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }
}
