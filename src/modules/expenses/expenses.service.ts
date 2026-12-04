import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateExpenseDto,
  RecordExpensePaymentDto,
  UpdateExpenseDto,
} from './dto/expense.dto';

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    companyId?: string,
    filters?: {
      propertyId?: string;
      unitId?: string;
      category?: string;
      paymentStatus?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
    managerId?: string,
    ownerId?: string,
  ) {
    const where: Prisma.ExpenseWhereInput = {};
    if (companyId) where.companyId = companyId;
    if (managerId || ownerId) {
      where.property = {
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      };
    }
    if (filters?.propertyId) where.propertyId = filters.propertyId;
    if (filters?.unitId) where.unitId = filters.unitId;
    if (filters?.category) where.category = filters.category;
    if (filters?.paymentStatus) where.paymentStatus = filters.paymentStatus;
    if (filters?.startDate || filters?.endDate) {
      let startDateObj: Date | undefined;
      let endDateObj: Date | undefined;
      if (filters.startDate) {
        startDateObj = new Date(filters.startDate);
        if (Number.isNaN(startDateObj.getTime())) {
          throw new BadRequestException('Invalid startDate parameter');
        }
      }
      if (filters.endDate) {
        endDateObj = new Date(filters.endDate);
        if (Number.isNaN(endDateObj.getTime())) {
          throw new BadRequestException('Invalid endDate parameter');
        }
      }
      where.expenseDate = {
        ...(startDateObj ? { gte: startDateObj } : {}),
        ...(endDateObj ? { lte: endDateObj } : {}),
      };
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { description: { contains: q } },
        { vendorName: { contains: q } },
      ];
    }

    const rawPage = Number(filters?.page ?? 1);
    const rawLimit = Number(filters?.limit ?? 50);
    const page = Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 50;

    const [items, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        include: { property: { select: { id: true, name: true } } },
        orderBy: { expenseDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.expense.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async findOne(id: string, companyId?: string, managerId?: string, ownerId?: string) {
    const where: Prisma.ExpenseWhereInput = { id };
    if (companyId) where.companyId = companyId;
    if (managerId || ownerId) {
      where.property = {
        ...(companyId ? { companyId } : {}),
        ...(managerId ? { managerId } : {}),
        ...(ownerId ? { ownerId } : {}),
      };
    }
    const expense = await this.prisma.expense.findFirst({
      where,
      include: { property: { select: { id: true, name: true } } },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    return expense;
  }

  async create(dto: CreateExpenseDto, companyId?: string, managerId?: string) {
    if (!companyId) throw new ForbiddenException('Verified company context is required');
    const property = await this.prisma.property.findFirst({
      where: {
        id: dto.propertyId,
        companyId,
        ...(managerId ? { managerId } : {}),
      },
    });
    if (!property) throw new NotFoundException('Property not found');

    if (dto.unitId) {
      const unit = await this.prisma.propertyUnit.findFirst({
        where: { id: dto.unitId, propertyId: dto.propertyId, property: { companyId } },
        select: { id: true },
      });
      if (!unit) throw new NotFoundException('Unit not found on referenced property');
    }

    if (dto.workOrderId) {
      const wo = await this.prisma.workOrder.findFirst({
        where: {
          id: dto.workOrderId,
          request: {
            propertyId: dto.propertyId,
            property: {
              companyId,
              ...(managerId ? { managerId } : {}),
            },
          },
        },
        select: { id: true },
      });
      if (!wo) throw new NotFoundException('Work order not found on referenced property');
    }

    const paidAmount = dto.paidAmount ?? 0;
    if (paidAmount > dto.amount) {
      throw new BadRequestException('paidAmount cannot exceed total expense amount');
    }

    let paymentStatus = dto.paymentStatus || 'UNPAID';
    if (paymentStatus !== 'CANCELLED') {
      if (paidAmount >= dto.amount) paymentStatus = 'PAID';
      else if (paidAmount > 0) paymentStatus = 'PARTIAL';
      else paymentStatus = 'UNPAID';
    }

    return this.prisma.expense.create({
      data: {
        companyId,
        propertyId: dto.propertyId,
        unitId: dto.unitId || null,
        workOrderId: dto.workOrderId || null,
        category: dto.category,
        vendorName: dto.vendorName,
        description: dto.description,
        amount: dto.amount,
        paidAmount,
        expenseDate: new Date(dto.expenseDate),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        paymentStatus,
        paymentMethod: dto.paymentMethod || null,
        isRecurring: dto.isRecurring ?? false,
      },
    });
  }

  async update(id: string, dto: UpdateExpenseDto, companyId?: string, managerId?: string) {
    const existing = await this.findOne(id, companyId, managerId);
    const nextAmount = dto.amount ?? Number(existing.amount);
    if (Number(existing.paidAmount) > nextAmount) {
      throw new BadRequestException('amount cannot be less than already paidAmount');
    }

    return this.prisma.expense.update({
      where: { id },
      data: {
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.vendorName !== undefined ? { vendorName: dto.vendorName } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.expenseDate !== undefined ? { expenseDate: new Date(dto.expenseDate) } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: new Date(dto.dueDate) } : {}),
        ...(dto.paymentStatus !== undefined ? { paymentStatus: dto.paymentStatus } : {}),
        ...(dto.paymentMethod !== undefined ? { paymentMethod: dto.paymentMethod } : {}),
        ...(dto.isRecurring !== undefined ? { isRecurring: dto.isRecurring } : {}),
      },
    });
  }

  async recordPayment(
    id: string,
    dto: RecordExpensePaymentDto,
    companyId?: string,
    managerId?: string,
  ) {
    const existing = await this.findOne(id, companyId, managerId);
    if (existing.paymentStatus === 'CANCELLED') {
      throw new BadRequestException('Cannot record payment on a cancelled expense');
    }
    const nextPaid = Number(existing.paidAmount) + dto.amount;
    const total = Number(existing.amount);
    if (nextPaid > total) {
      throw new BadRequestException('Payment exceeds remaining expense balance');
    }
    const nextStatus = nextPaid >= total ? 'PAID' : 'PARTIAL';

    return this.prisma.expense.update({
      where: { id },
      data: {
        paidAmount: nextPaid,
        paymentStatus: nextStatus,
        ...(dto.paymentMethod ? { paymentMethod: dto.paymentMethod } : {}),
      },
    });
  }

  async remove(id: string, companyId?: string, managerId?: string) {
    await this.findOne(id, companyId, managerId);
    await this.prisma.expense.delete({ where: { id } });
    return { deleted: true, id };
  }
}
