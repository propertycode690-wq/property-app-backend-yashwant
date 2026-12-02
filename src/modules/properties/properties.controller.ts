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
import { PropertiesService } from './properties.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { CreateUnitDto } from './dto/create-unit.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('properties')
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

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

  private resolveOwnerId(user?: { id?: string; role?: string }): string | undefined {
    return user?.role?.toUpperCase() === 'OWNER' ? user.id : undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get()
  async findAll(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.findAll(
      this.resolveCompanyId(user, companyId),
      this.resolveManagerId(user),
      this.resolveOwnerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() createPropertyDto: CreatePropertyDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const scopedCompanyId = this.resolveCompanyId(user, createPropertyDto.companyId);
    return this.propertiesService.create(
      createPropertyDto,
      scopedCompanyId,
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Patch('units/:unitId')
  async updateUnit(
    @Param('unitId') unitId: string,
    @Body() updateUnitDto: Partial<CreateUnitDto>,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.updateUnit(
      unitId,
      updateUnitDto,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete('units/:unitId')
  async deleteUnit(
    @Param('unitId') unitId: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.deleteUnit(
      unitId,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get(':id/units')
  async getUnits(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.getUnits(
      id,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
      this.resolveOwnerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post(':id/units')
  @HttpCode(HttpStatus.CREATED)
  async createUnit(
    @Param('id') id: string,
    @Body() createUnitDto: CreateUnitDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.createUnit(
      id,
      createUnitDto,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.findOne(
      id,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
      this.resolveOwnerId(user),
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updateDto: Partial<CreatePropertyDto>,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.propertiesService.update(
      id,
      updateDto,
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
    return this.propertiesService.delete(
      id,
      this.resolveCompanyId(user),
      this.resolveManagerId(user),
    );
  }
}
