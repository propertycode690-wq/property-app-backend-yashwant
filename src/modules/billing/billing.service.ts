import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  calculateConvenienceFee,
  calculateLateFee,
  calculateOwnerStatement,
  calculatePaymentAllocation,
  fromCents,
  toCents,
} from './financial-calculator';

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllInvoices(companyId?: string, tenantUserId?: string) {
    const where: Prisma.RentInvoiceWhereInput = {};
    if (companyId) {
      where.lease = { unit: { property: { companyId } } };
    }
    if (tenantUserId) {
      where.lease = {
        ...(where.lease as Prisma.LeaseWhereInput | undefined),
        tenant: { userId: tenantUserId },
      };
    }

    const invoices = await this.prisma.rentInvoice.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        lease: {
          include: {
            tenant: true,
            unit: { include: { property: true } },
          },
        },
        payments: true,
      },
      orderBy: { dueDate: 'desc' },
    });

    return invoices.map((inv) => {
      const paidCents = inv.payments.reduce((sum, p) => sum + toCents(Number(p.amount)), 0);
      const amountCents = toCents(Number(inv.amount));
      return {
        id: inv.id,
        invoiceNo: inv.invoiceNo,
        leaseId: inv.leaseId,
        tenantId: inv.lease.tenantId,
        tenantName: inv.lease.tenant.name,
        propertyName: inv.lease.unit.property.name,
        unitNumber: inv.lease.unit.unitNumber,
        amount: fromCents(amountCents),
        dueDate: inv.dueDate.toISOString().split('T')[0],
        status: inv.status,
        paidAmount: fromCents(paidCents),
        balanceDue: fromCents(Math.max(0, amountCents - paidCents)),
      };
    });
  }

  async createInvoice(
    dto: {
      leaseId: string;
      invoiceNo?: string;
      amount: number;
      dueDate: string;
    },
    companyId?: string,
  ) {
    if (dto.amount <= 0) {
      throw new BadRequestException('Invoice amount must be greater than zero');
    }

    const lease = await this.prisma.lease.findFirst({
      where: companyId ? { id: dto.leaseId, unit: { property: { companyId } } } : { id: dto.leaseId },
    });
    if (!lease) throw new NotFoundException('Lease not found');

    const invoiceNo = dto.invoiceNo || `INV-${Date.now().toString().slice(-6)}`;

    return this.prisma.rentInvoice.create({
      data: {
        leaseId: dto.leaseId,
        invoiceNo,
        amount: fromCents(toCents(dto.amount)),
        dueDate: new Date(dto.dueDate),
        status: PaymentStatus.PENDING,
      },
    });
  }

  async findAllPayments(companyId?: string, tenantUserId?: string) {
    const where: Prisma.RentPaymentWhereInput = {};
    if (companyId) {
      where.tenant = {
        OR: [
          { user: { companyId } },
          { leases: { some: { unit: { property: { companyId } } } } },
        ],
      };
    }
    if (tenantUserId) {
      where.tenant = {
        ...(where.tenant as Prisma.TenantWhereInput | undefined),
        userId: tenantUserId,
      };
    }

    const payments = await this.prisma.rentPayment.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        tenant: true,
        invoice: true,
      },
      orderBy: { paidDate: 'desc' },
    });

    return payments.map((p) => ({
      id: p.id,
      invoiceId: p.invoiceId,
      invoiceNo: p.invoice?.invoiceNo || null,
      tenantId: p.tenantId,
      tenantName: p.tenant.name,
      amount: Number(p.amount),
      paidDate: p.paidDate.toISOString().split('T')[0],
      status: p.status,
      method: p.method,
      referenceNo: p.referenceNo,
    }));
  }

  quotePayment(amount: number, method: PaymentMethod = PaymentMethod.ACH_BANK_TRANSFER) {
    if (amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }
    const convenienceFee = calculateConvenienceFee(amount, method);
    const totalCharged = fromCents(toCents(amount) + toCents(convenienceFee));
    return {
      amount: fromCents(toCents(amount)),
      method,
      convenienceFee,
      totalCharged,
    };
  }

  async recordPayment(
    dto: {
      tenantId: string;
      invoiceId?: string;
      amount: number;
      method?: PaymentMethod;
      referenceNo?: string;
    },
    companyId?: string,
    tenantUserId?: string,
  ) {
    if (dto.amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    const normalizedAmount = fromCents(toCents(dto.amount));
    const method = dto.method || PaymentMethod.ACH_BANK_TRANSFER;
    const convenienceFee = calculateConvenienceFee(normalizedAmount, method);

    return this.prisma.$transaction(async (tx) => {
      const tenantWhere: Prisma.TenantWhereInput = { id: dto.tenantId };
      if (companyId) {
        tenantWhere.OR = [
          { user: { companyId } },
          { leases: { some: { unit: { property: { companyId } } } } },
        ];
      }
      if (tenantUserId) {
        tenantWhere.userId = tenantUserId;
      }

      const tenant = await tx.tenant.findFirst({ where: tenantWhere });
      if (!tenant) throw new NotFoundException('Tenant not found');

      if (dto.invoiceId) {
        const ownedInvoice = await tx.rentInvoice.findFirst({
          where: {
            id: dto.invoiceId,
            lease: {
              tenantId: tenant.id,
              ...(companyId ? { unit: { property: { companyId } } } : {}),
            },
          },
        });
        if (!ownedInvoice) {
          throw new NotFoundException('Invoice not found');
        }
      }

      const payment = await tx.rentPayment.create({
        data: {
          tenantId: dto.tenantId,
          invoiceId: dto.invoiceId || null,
          amount: normalizedAmount,
          status: PaymentStatus.PAID,
          method,
          referenceNo: dto.referenceNo || `TXN-${Date.now().toString().slice(-6)}`,
        },
      });

      if (dto.invoiceId) {
        const invoice = await tx.rentInvoice.findUnique({
          where: { id: dto.invoiceId },
          include: { payments: true },
        });
        if (invoice) {
          const totalPaidCents = invoice.payments.reduce(
            (s, p) => s + toCents(Number(p.amount)),
            0,
          );
          if (totalPaidCents >= toCents(Number(invoice.amount))) {
            await tx.rentInvoice.update({
              where: { id: invoice.id },
              data: { status: PaymentStatus.PAID },
            });
          }
        }
      }

      const allocation = calculatePaymentAllocation(Number(tenant.balance), normalizedAmount);
      await tx.tenant.update({
        where: { id: tenant.id },
        data: { balance: allocation.nextBalance },
      });

      return {
        payment,
        convenienceFee,
        totalCharged: fromCents(toCents(normalizedAmount) + toCents(convenienceFee)),
        appliedToBalance: allocation.appliedToBalance,
        creditBalance: allocation.creditBalance,
      };
    });
  }

  async previewLateFee(invoiceId: string, companyId?: string) {
    const invoice = await this.prisma.rentInvoice.findFirst({
      where: companyId
        ? { id: invoiceId, lease: { unit: { property: { companyId } } } }
        : { id: invoiceId },
      include: { lease: { include: { unit: { include: { property: true } } } } },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const targetCompanyId = companyId || invoice.lease.unit.property.companyId;
    const settings = await this.prisma.companySetting.findUnique({
      where: { companyId: targetCompanyId },
    });

    const policy = {
      lateFeeType: settings?.lateFeeType || 'PERCENTAGE',
      lateFeeAmount: settings ? Number(settings.lateFeeAmount) : 5.0,
      gracePeriodDays: settings?.gracePeriodDays ?? 5,
    };

    return {
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      policy,
      ...calculateLateFee(Number(invoice.amount), invoice.dueDate, new Date(), policy),
    };
  }

  async getOwnerFinancialSummary(companyId?: string) {
    if (!companyId) {
      throw new ForbiddenException('Verified company context is required');
    }

    const [payments, workOrders, settings] = await Promise.all([
      this.prisma.rentPayment.findMany({
        where: {
          status: PaymentStatus.PAID,
          tenant: { leases: { some: { unit: { property: { companyId } } } } },
        },
      }),
      this.prisma.workOrder.findMany({
        where: { request: { property: { companyId } } },
      }),
      this.prisma.companySetting.findUnique({ where: { companyId } }),
    ]);

    const grossCents = payments.reduce((sum, p) => sum + toCents(Number(p.amount)), 0);
    const expenseCents = workOrders.reduce(
      (sum, w) => sum + (w.actualCost ? toCents(Number(w.actualCost)) : 0),
      0,
    );
    const mgmtFeePct = settings ? Number(settings.mgmtFeePct) : 8.0;

    return calculateOwnerStatement(fromCents(grossCents), fromCents(expenseCents), mgmtFeePct);
  }
}
