import { Controller, Get, Post, Body, Query, Param, UseGuards } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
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
    const tenantUserId = user?.role?.toUpperCase() === 'TENANT' ? user.id : undefined;
    return this.billingService.findAllInvoices(this.resolveCompanyId(user, companyId), tenantUserId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Post('invoices')
  createInvoice(
    @Body() body: { leaseId: string; invoiceNo?: string; amount: number; dueDate: string },
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.billingService.createInvoice(body, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')
  @Get('invoices/:id/late-fee-preview')
  previewLateFee(
    @Param('id') id: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.billingService.previewLateFee(id, this.resolveCompanyId(user));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'OWNER', 'TENANT')
  @Get('payments')
  findAllPayments(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const tenantUserId = user?.role?.toUpperCase() === 'TENANT' ? user.id : undefined;
    return this.billingService.findAllPayments(this.resolveCompanyId(user, companyId), tenantUserId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'TENANT')
  @Post('payments/quote')
  quotePayment(@Body() body: { amount: number; method?: PaymentMethod }) {
    return this.billingService.quotePayment(body.amount, body.method);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION', 'TENANT')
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
    const tenantUserId = user?.role?.toUpperCase() === 'TENANT' ? user.id : undefined;
    return this.billingService.recordPayment(body, this.resolveCompanyId(user), tenantUserId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'COLLECTION')
  @Get('billing/owner-summary')
  getOwnerSummary(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.billingService.getOwnerFinancialSummary(this.resolveCompanyId(user, companyId));
  }
}
