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

  async getSuperAdminSummary(actorRole?: string) {
    if (actorRole && actorRole.toUpperCase().replace(/\s+/g, '_') !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only SUPER_ADMIN can access platform-wide billing summaries');
    }
    const [
      activeCompanies,
      totalCompanies,
      activeUsers,
      totalProperties,
      totalUnits,
      occupiedUnits,
      totalManagers,
      totalOwners,
      totalTenants,
      openMaintenance,
      pendingInvoicesCount,
      leaseAgg,
      paymentAgg,
      companies,
      roleGroups,
      recentProperties,
    ] = await Promise.all([
      this.prisma.company.count({ where: { status: 'ACTIVE' } }),
      this.prisma.company.count(),
      this.prisma.user.count({ where: { isVerified: true } }),
      this.prisma.property.count(),
      this.prisma.propertyUnit.count(),
      this.prisma.propertyUnit.count({ where: { status: 'OCCUPIED' } }),
      this.prisma.user.count({ where: { role: 'PROPERTY_MANAGER' } }),
      this.prisma.user.count({ where: { role: 'OWNER' } }),
      this.prisma.tenant.count(),
      this.prisma.workOrder.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'SCHEDULED'] } } }),
      this.prisma.rentInvoice.count({ where: { status: { in: ['PENDING', 'OVERDUE'] } } }),
      this.prisma.lease.aggregate({
        _sum: { monthlyRent: true },
        where: { status: 'ACTIVE' },
      }),
      this.prisma.rentPayment.aggregate({
        _sum: { amount: true },
        where: { status: 'PAID' },
      }),
      this.prisma.company.findMany({ select: { plan: true } }),
      this.prisma.user.groupBy({ by: ['role'], _count: true }),
      this.prisma.property.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          city: true,
          status: true,
          _count: { select: { units: true } },
        },
      }),
    ]);

    const mrr = Number(leaseAgg._sum.monthlyRent || 0);
    const arr = mrr * 12;
    const totalCollected = Number(paymentAgg._sum.amount || 0);

    const roleMap: Record<string, number> = {};
    roleGroups.forEach((g) => {
      roleMap[String(g.role)] = g._count;
    });

    const total = companies.length || 1;
    const proCount = companies.filter((c) => (c.plan || '').toUpperCase().includes('PRO')).length;
    const entCount = companies.filter((c) => (c.plan || '').toUpperCase().includes('ENTERPRISE')).length;
    const starterCount = Math.max(0, companies.length - proCount - entCount);

    return {
      activeCompanies,
      totalCompanies,
      activeUsers,
      totalProperties,
      totalUnits,
      occupiedUnits,
      totalManagers,
      totalOwners,
      totalTenants,
      openMaintenance,
      pendingInvoicesCount,
      mrr,
      arr,
      totalCollected,
      roleCounts: {
        superAdmins: roleMap['SUPER_ADMIN'] || 0,
        managers: roleMap['PROPERTY_MANAGER'] || 0,
        owners: roleMap['OWNER'] || 0,
        tenants: roleMap['TENANT'] || 0,
        staff: roleMap['STAFF'] || 0,
      },
      recentProperties: recentProperties.map((p) => ({
        id: p.id,
        name: p.name,
        city: p.city || 'On file',
        status: p.status,
        unitCount: p._count.units,
      })),
      planDistribution: {
        proPct: Math.round((proCount / total) * 100),
        enterprisePct: Math.round((entCount / total) * 100),
        starterPct: Math.round((starterCount / total) * 100),
      },
    };
  }

  async findAllInvoices(
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.RentInvoiceWhereInput = {};
    if (companyId || managerId || ownerId) {
      where.lease = {
        unit: {
          property: {
            ...(companyId ? { companyId } : {}),
            ...(managerId ? { managerId } : {}),
            ...(ownerId ? { ownerId } : {}),
          },
        },
      };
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
    managerId?: string,
  ) {
    if (dto.amount <= 0) {
      throw new BadRequestException('Invoice amount must be greater than zero');
    }

    const lease = await this.prisma.lease.findFirst({
      where:
        companyId || managerId
          ? {
              id: dto.leaseId,
              unit: {
                property: {
                  ...(companyId ? { companyId } : {}),
                  ...(managerId ? { managerId } : {}),
                },
              },
            }
          : { id: dto.leaseId },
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

  async findAllPayments(
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.RentPaymentWhereInput = {};
    if (managerId || ownerId) {
      where.tenant = {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                ...(managerId ? { managerId } : {}),
                ...(ownerId ? { ownerId } : {}),
              },
            },
          },
        },
      };
    } else if (companyId) {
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
    managerId?: string,
    actorRole?: string,
  ) {
    if (actorRole && actorRole.toUpperCase().replace(/\s+/g, '_') === 'TENANT') {
      throw new ForbiddenException(
        'Tenants cannot directly settle invoices without verified payment gateway confirmation',
      );
    }
    if (dto.amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    const normalizedAmount = fromCents(toCents(dto.amount));
    const method = dto.method || PaymentMethod.ACH_BANK_TRANSFER;
    const convenienceFee = calculateConvenienceFee(normalizedAmount, method);

    return this.prisma.$transaction(async (tx) => {
      const tenantWhere: Prisma.TenantWhereInput = { id: dto.tenantId };
      if (managerId) {
        tenantWhere.leases = {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                managerId,
              },
            },
          },
        };
      } else if (companyId) {
        tenantWhere.OR = [
          { companyId },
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
              ...(companyId || managerId
                ? {
                    unit: {
                      property: {
                        ...(companyId ? { companyId } : {}),
                        ...(managerId ? { managerId } : {}),
                      },
                    },
                  }
                : {}),
            },
          },
          include: { payments: true },
        });
        if (!ownedInvoice) {
          throw new NotFoundException('Invoice not found');
        }
        if (ownedInvoice.status === PaymentStatus.PAID) {
          throw new BadRequestException('Invoice is already paid');
        }
        const alreadyPaidCents = ownedInvoice.payments.reduce(
          (s, p) => s + toCents(Number(p.amount)),
          0,
        );
        const remainingCents = Math.max(0, toCents(Number(ownedInvoice.amount)) - alreadyPaidCents);
        if (remainingCents > 0 && toCents(normalizedAmount) > remainingCents) {
          throw new BadRequestException('Payment amount exceeds remaining invoice balance');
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

  async previewLateFee(invoiceId: string, companyId?: string, managerId?: string) {
    const invoice = await this.prisma.rentInvoice.findFirst({
      where:
        companyId || managerId
          ? {
              id: invoiceId,
              lease: {
                unit: {
                  property: {
                    ...(companyId ? { companyId } : {}),
                    ...(managerId ? { managerId } : {}),
                  },
                },
              },
            }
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

  async getOwnerFinancialSummary(companyId?: string, ownerId?: string) {
    if (!companyId) {
      throw new ForbiddenException('Verified company context is required');
    }

    const propWhere = { companyId, ...(ownerId ? { ownerId } : {}) };

    const [payments, workOrders, settings] = await Promise.all([
      this.prisma.rentPayment.findMany({
        where: {
          status: PaymentStatus.PAID,
          tenant: { leases: { some: { unit: { property: propWhere } } } },
        },
      }),
      this.prisma.workOrder.findMany({
        where: { request: { property: propWhere } },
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

  async getInvoice(
    id: string,
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.RentInvoiceWhereInput = { id };
    if (companyId || managerId || ownerId) {
      where.lease = {
        unit: {
          property: {
            ...(companyId ? { companyId } : {}),
            ...(managerId ? { managerId } : {}),
            ...(ownerId ? { ownerId } : {}),
          },
        },
      };
    }
    if (tenantUserId) {
      where.lease = {
        ...(where.lease as Prisma.LeaseWhereInput | undefined),
        tenant: { userId: tenantUserId },
      };
    }
    const invoice = await this.prisma.rentInvoice.findFirst({
      where,
      include: {
        lease: { include: { tenant: true, unit: { include: { property: true } } } },
        payments: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  async updateInvoice(
    id: string,
    dto: { amount?: number; dueDate?: string; status?: PaymentStatus },
    companyId?: string,
    managerId?: string,
  ) {
    await this.getInvoice(id, companyId, undefined, managerId);
    if (dto.amount !== undefined && dto.amount <= 0) {
      throw new BadRequestException('Invoice amount must be greater than zero');
    }
    return this.prisma.rentInvoice.update({
      where: { id },
      data: {
        ...(dto.amount !== undefined ? { amount: fromCents(toCents(dto.amount)) } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: new Date(dto.dueDate) } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });
  }

  async deleteInvoice(id: string, companyId?: string, managerId?: string) {
    const invoice = await this.getInvoice(id, companyId, undefined, managerId);
    if (invoice.payments.some((p) => p.status === PaymentStatus.PAID)) {
      throw new BadRequestException('Cannot delete an invoice with recorded paid payments');
    }
    await this.prisma.rentInvoice.delete({ where: { id } });
    return { deleted: true, id };
  }

  async getPayment(
    id: string,
    companyId?: string,
    tenantUserId?: string,
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.RentPaymentWhereInput = { id };
    if (managerId || ownerId) {
      where.tenant = {
        leases: {
          some: {
            unit: {
              property: {
                ...(companyId ? { companyId } : {}),
                ...(managerId ? { managerId } : {}),
                ...(ownerId ? { ownerId } : {}),
              },
            },
          },
        },
      };
    } else if (companyId) {
      where.tenant = {
        OR: [
          { companyId },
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
    const payment = await this.prisma.rentPayment.findFirst({
      where,
      include: {
        tenant: true,
        invoice: { include: { lease: { include: { unit: { include: { property: true } } } } } },
      },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async getDashboardStats(companyId?: string, managerId?: string, ownerId?: string) {
    const propScope =
      companyId || managerId || ownerId
        ? {
            ...(companyId ? { companyId } : {}),
            ...(managerId ? { managerId } : {}),
            ...(ownerId ? { ownerId } : {}),
          }
        : undefined;

    const invWhere: Prisma.RentInvoiceWhereInput = propScope
      ? { lease: { unit: { property: propScope } } }
      : {};
    const payWhere: Prisma.RentPaymentWhereInput =
      managerId || ownerId
        ? { tenant: { leases: { some: { unit: { property: propScope } } } } }
        : companyId
        ? {
            tenant: {
              OR: [
                { companyId },
                { user: { companyId } },
                { leases: { some: { unit: { property: { companyId } } } } },
              ],
            },
          }
        : {};

    const [invoices, payments] = await Promise.all([
      this.prisma.rentInvoice.findMany({ where: invWhere }),
      this.prisma.rentPayment.findMany({ where: payWhere }),
    ]);

    const totalBilledCents = invoices.reduce((s, i) => s + toCents(Number(i.amount)), 0);
    const totalCollectedCents = payments
      .filter((p) => p.status === PaymentStatus.PAID)
      .reduce((s, p) => s + toCents(Number(p.amount)), 0);
    const pendingCents = invoices
      .filter((i) => i.status === PaymentStatus.PENDING)
      .reduce((s, i) => s + toCents(Number(i.amount)), 0);
    const overdueCents = invoices
      .filter((i) => i.status === PaymentStatus.OVERDUE)
      .reduce((s, i) => s + toCents(Number(i.amount)), 0);

    return {
      totalBilled: fromCents(totalBilledCents),
      totalCollected: fromCents(totalCollectedCents),
      pendingAmount: fromCents(pendingCents),
      overdueAmount: fromCents(overdueCents),
      outstandingAmount: fromCents(Math.max(0, totalBilledCents - totalCollectedCents)),
      invoiceCount: invoices.length,
      paymentCount: payments.length,
    };
  }

  async getAuditLedger(companyId?: string, managerId?: string, ownerId?: string) {
    const [invoices, payments] = await Promise.all([
      this.findAllInvoices(companyId, undefined, managerId, ownerId),
      this.findAllPayments(companyId, undefined, managerId, ownerId),
    ]);

    const entries = [
      ...invoices.map((inv) => ({
        id: `DEBIT-${inv.id}`,
        date: inv.dueDate,
        type: 'DEBIT',
        account: 'Accounts Receivable',
        reference: inv.invoiceNo,
        tenantName: inv.tenantName,
        description: `Rent Invoice ${inv.invoiceNo} (${inv.propertyName} • ${inv.unitNumber})`,
        debit: inv.amount,
        credit: 0,
        status: inv.status,
      })),
      ...payments.map((p) => ({
        id: `CREDIT-${p.id}`,
        date: p.paidDate,
        type: 'CREDIT',
        account: 'Cash / Operating Account',
        reference: p.referenceNo || p.id.slice(0, 8),
        tenantName: p.tenantName,
        description: `Rent Payment (${p.method})`,
        debit: 0,
        credit: p.amount,
        status: p.status,
      })),
    ];

    return entries.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  async getMonthlyRentSummary(companyId?: string, managerId?: string, ownerId?: string) {
    const propScope =
      companyId || managerId || ownerId
        ? {
            ...(companyId ? { companyId } : {}),
            ...(managerId ? { managerId } : {}),
            ...(ownerId ? { ownerId } : {}),
          }
        : undefined;
    const leaseWhere: Prisma.LeaseWhereInput = { status: 'ACTIVE' };
    if (propScope) {
      leaseWhere.unit = { property: propScope };
    }

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const paymentWhere: Prisma.RentPaymentWhereInput = {
      paidDate: { gte: monthStart, lt: monthEnd },
    };
    if (managerId || ownerId) {
      paymentWhere.tenant = {
        leases: { some: { unit: { property: propScope } } },
      };
    } else if (companyId) {
      paymentWhere.tenant = {
        OR: [
          { companyId },
          { user: { companyId } },
          { leases: { some: { unit: { property: { companyId } } } } },
        ],
      };
    }

    const [activeLeases, monthPayments] = await Promise.all([
      this.prisma.lease.findMany({
        where: leaseWhere,
        include: {
          tenant: { select: { id: true, name: true } },
          unit: {
            select: {
              id: true,
              unitNumber: true,
              property: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.rentPayment.findMany({
        where: paymentWhere,
        include: {
          tenant: { select: { id: true, name: true } },
          invoice: {
            include: {
              lease: {
                include: {
                  unit: {
                    include: { property: { select: { id: true, name: true } } },
                  },
                },
              },
            },
          },
        },
        orderBy: { paidDate: 'desc' },
      }),
    ]);

    const contractualCents = activeLeases.reduce(
      (sum, l) => sum + toCents(Number(l.monthlyRent || 0)),
      0,
    );
    const collectedCents = monthPayments
      .filter((p) => p.status === PaymentStatus.PAID)
      .reduce((sum, p) => sum + toCents(Number(p.amount || 0)), 0);

    const contractualMonthlyRent = fromCents(contractualCents);
    const rentCollected = fromCents(collectedCents);
    const outstandingRent = fromCents(Math.max(0, contractualCents - collectedCents));

    const records = monthPayments.map((p) => ({
      id: p.id,
      tenantName: p.tenant?.name || 'Resident',
      unitNumber: p.invoice?.lease?.unit?.unitNumber || 'N/A',
      propertyName: p.invoice?.lease?.unit?.property?.name || 'Property',
      rentAmount: p.invoice?.lease?.monthlyRent
        ? Number(p.invoice.lease.monthlyRent)
        : Number(p.amount || 0),
      paymentAmount: Number(p.amount || 0),
      paidDate: p.paidDate.toISOString().split('T')[0],
      method: p.method,
      status: p.status,
    }));

    return {
      contractualMonthlyRent,
      rentCollected,
      outstandingRent,
      activeLeaseCount: activeLeases.length,
      paymentCount: monthPayments.length,
      activeLeases: activeLeases.map((l) => ({
        id: l.id,
        tenantName: l.tenant?.name || 'Resident',
        propertyName: l.unit?.property?.name || 'Property',
        unitNumber: l.unit?.unitNumber || 'N/A',
        monthlyRent: Number(l.monthlyRent || 0),
        status: l.status,
        startDate: l.startDate.toISOString().split('T')[0],
        endDate: l.endDate.toISOString().split('T')[0],
      })),
      records,
    };
  }

  async getMonthlyExpensesSummary(companyId?: string) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const expenseWhere: Prisma.ExpenseWhereInput = {
      paymentStatus: { not: 'CANCELLED' },
      expenseDate: { gte: monthStart, lt: monthEnd },
    };
    if (companyId) {
      expenseWhere.companyId = companyId;
    }

    const woWhere: Prisma.WorkOrderWhereInput = {
      status: 'COMPLETED',
      completedDate: { gte: monthStart, lt: monthEnd },
      actualCost: { gt: 0 },
    };
    if (companyId) {
      woWhere.request = { property: { companyId } };
    }

    const [expenses, workOrders] = await Promise.all([
      this.prisma.expense.findMany({
        where: expenseWhere,
        include: { property: { select: { id: true, name: true } } },
        orderBy: { expenseDate: 'desc' },
      }),
      this.prisma.workOrder.findMany({
        where: woWhere,
        include: {
          assignedUser: { select: { id: true, fullName: true } },
          request: {
            include: {
              property: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { completedDate: 'desc' },
      }),
    ]);

    const convertedWorkOrderIds = new Set(
      expenses.map((e) => e.workOrderId).filter((id): id is string => Boolean(id)),
    );
    const unlinkedWorkOrders = workOrders.filter((w) => !convertedWorkOrderIds.has(w.id));

    let totalIncurredCents = 0;
    let totalPaidCents = 0;
    const byCategory: Record<string, number> = {};

    const expenseRecords = expenses.map((e) => {
      const amount = Number(e.amount || 0);
      const paidAmount = Number(e.paidAmount || 0);
      totalIncurredCents += toCents(amount);
      totalPaidCents += toCents(paidAmount);
      byCategory[e.category] = fromCents(toCents(byCategory[e.category] || 0) + toCents(amount));
      return {
        id: e.id,
        category: e.category,
        propertyName: e.property?.name || 'Property',
        vendor: e.vendorName,
        description: e.description,
        amount,
        paidAmount,
        outstandingAmount: fromCents(Math.max(0, toCents(amount) - toCents(paidAmount))),
        expenseDate: e.expenseDate.toISOString().split('T')[0],
        status: e.paymentStatus,
        paymentMethod: e.paymentMethod || null,
      };
    });

    const woRecords = unlinkedWorkOrders.map((w) => {
      const category = w.request?.category || 'MAINTENANCE';
      const amount = Number(w.actualCost || 0);
      totalIncurredCents += toCents(amount);
      byCategory[category] = fromCents(toCents(byCategory[category] || 0) + toCents(amount));
      return {
        id: w.id,
        category,
        propertyName: w.request?.property?.name || 'Property',
        vendor: w.assignedUser?.fullName || 'Assigned Technician',
        description: w.request?.title || w.instructions || 'Maintenance Work Order',
        amount,
        paidAmount: 0,
        outstandingAmount: amount,
        expenseDate: w.completedDate ? w.completedDate.toISOString().split('T')[0] : '',
        status: w.status,
        paymentMethod: null,
      };
    });

    const records = [...expenseRecords, ...woRecords];

    return {
      totalMonthlyExpenses: fromCents(totalIncurredCents),
      totalIncurred: fromCents(totalIncurredCents),
      totalPaid: fromCents(totalPaidCents),
      outstandingExpenses: fromCents(Math.max(0, totalIncurredCents - totalPaidCents)),
      expenseCount: records.length,
      byCategory,
      records,
    };
  }
}
