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
import { ExpensesService } from './expenses.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreateExpenseDto,
  RecordExpensePaymentDto,
  UpdateExpenseDto,
} from './dto/expense.dto';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get()
  findAll(
    @Query('companyId') companyId?: string,
    @Query('propertyId') propertyId?: string,
    @Query('unitId') unitId?: string,
    @Query('category') category?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('search') search?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.expensesService.findAll(
      this.resolveCompanyId(user, companyId),
      {
        propertyId,
        unitId,
        category,
        paymentStatus,
        search,
        startDate,
        endDate,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 50,
      },
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.expensesService.findOne(id, this.resolveCompanyId(user), managerId, ownerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post()
  create(
    @Body() dto: CreateExpenseDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.expensesService.create(dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.expensesService.update(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Post(':id/payments')
  recordPayment(
    @Param('id') id: string,
    @Body() dto: RecordExpensePaymentDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.expensesService.recordPayment(id, dto, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.expensesService.remove(id, this.resolveCompanyId(user), managerId);
  }
}
