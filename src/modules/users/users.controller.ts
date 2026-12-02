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
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId || user?.companyId || undefined;
    }
    return user?.companyId || undefined;
  }

  @Get()
  listUsers(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.usersService.listForCompany(this.resolveCompanyId(user, companyId));
  }

  @Post()
  createUser(
    @Body()
    body: {
      fullName: string;
      email: string;
      phone?: string;
      role?: string;
      password?: string;
    },
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.usersService.createForCompany(
      this.resolveCompanyId(user, companyId),
      body,
      user?.role,
    );
  }

  @Patch(':id')
  updateUser(
    @Param('id') id: string,
    @Body()
    body: {
      fullName?: string;
      email?: string;
      phone?: string;
      role?: string;
    },
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.usersService.updateForCompany(
      this.resolveCompanyId(user, companyId),
      id,
      body,
      user?.id,
      user?.role,
    );
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: 'Active' | 'Suspended' | 'Revoked' },
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.usersService.updateStatusForCompany(
      this.resolveCompanyId(user, companyId),
      id,
      body.status,
      user?.id,
      user?.role,
    );
  }

  @Delete(':id')
  deleteUser(
    @Param('id') id: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.usersService.deleteForCompany(
      this.resolveCompanyId(user, companyId),
      id,
      user?.id,
      user?.role,
    );
  }
}
