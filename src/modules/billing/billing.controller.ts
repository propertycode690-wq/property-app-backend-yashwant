import { Controller, Get, Post, Patch, Delete, Body, Query, Param, UseGuards } from '@nestjs/common';
import { PaymentMethod, PaymentStatus } from '@prisma/client';
import { BillingService } from './billing.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'OWNER', 'TENANT')
  @Get('invoices')
  findAllInvoices(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.findAllInvoices(
      this.resolveCompanyId(user, companyId),
      tenantUserId,
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Post('invoices')
  createInvoice(
    @Body() body: { leaseId: string; invoiceNo?: string; amount: number; dueDate: string },
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.billingService.createInvoice(body, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Get('invoices/:id/late-fee-preview')
  previewLateFee(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.billingService.previewLateFee(id, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'OWNER', 'TENANT')
  @Get('payments')
  findAllPayments(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.findAllPayments(
      this.resolveCompanyId(user, companyId),
      tenantUserId,
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'TENANT')
  @Post('payments/quote')
  quotePayment(@Body() body: { amount: number; method?: PaymentMethod }) {
    return this.billingService.quotePayment(body.amount, body.method);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Post('payments')
  recordPayment(
    @Body()
    body: {
      tenantId: string;
      invoiceId?: string;
      amount: number;
      method?: PaymentMethod;
      referenceNo?: string;
    },
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.billingService.recordPayment(
      body,
      this.resolveCompanyId(user),
      tenantUserId,
      managerId,
      role,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get('billing/owner-summary')
  getOwnerSummary(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const ownerId = user?.role?.toUpperCase() === 'OWNER' ? user?.id : undefined;
    return this.billingService.getOwnerFinancialSummary(
      this.resolveCompanyId(user, companyId),
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get('billing/dashboard')
  getDashboardStats(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.getDashboardStats(
      this.resolveCompanyId(user, companyId),
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN')
  @Get('billing/superadmin-summary')
  getSuperAdminSummary(@CurrentUser() user?: { role?: string }) {
    return this.billingService.getSuperAdminSummary(user?.role);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get('billing/audit-ledger')
  getAuditLedger(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.getAuditLedger(
      this.resolveCompanyId(user, companyId),
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get('billing/monthly-rent')
  getMonthlyRentSummary(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.getMonthlyRentSummary(
      this.resolveCompanyId(user, companyId),
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get('billing/monthly-expenses')
  getMonthlyExpensesSummary(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.billingService.getMonthlyExpensesSummary(this.resolveCompanyId(user, companyId));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'OWNER', 'TENANT')
  @Get('invoices/:id')
  getInvoice(
    @Param('id') id: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.getInvoice(
      id,
      this.resolveCompanyId(user, companyId),
      tenantUserId,
      managerId,
      ownerId,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Patch('invoices/:id')
  updateInvoice(
    @Param('id') id: string,
    @Body() body: { amount?: number; dueDate?: string; status?: PaymentStatus },
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.billingService.updateInvoice(id, body, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete('invoices/:id')
  deleteInvoice(
    @Param('id') id: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const managerId = user?.role?.toUpperCase() === 'PROPERTY_MANAGER' ? user?.id : undefined;
    return this.billingService.deleteInvoice(id, this.resolveCompanyId(user), managerId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'OWNER', 'TENANT')
  @Get('payments/:id')
  getPayment(
    @Param('id') id: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const role = user?.role?.toUpperCase();
    const tenantUserId = role === 'TENANT' ? user?.id : undefined;
    const managerId = role === 'PROPERTY_MANAGER' ? user?.id : undefined;
    const ownerId = role === 'OWNER' ? user?.id : undefined;
    return this.billingService.getPayment(
      id,
      this.resolveCompanyId(user, companyId),
      tenantUserId,
      managerId,
      ownerId,
    );
  }
}
