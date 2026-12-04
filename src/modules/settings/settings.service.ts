import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getForCompany(companyId?: string) {
    if (!companyId) {
      throw new ForbiddenException('Verified company context is required');
    }

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { settings: true },
    });
    if (!company) throw new NotFoundException('Company not found');

    return {
      companyId: company.id,
      companyName: company.name,
      plan: company.plan,
      status: company.status,
      lateFeeType: company.settings?.lateFeeType || 'PERCENTAGE',
      lateFeeAmount: company.settings ? Number(company.settings.lateFeeAmount) : 5.0,
      gracePeriodDays: company.settings?.gracePeriodDays ?? 5,
      mgmtFeePct: company.settings ? Number(company.settings.mgmtFeePct) : 8.0,
    };
  }

  async updateForCompany(
    companyId: string | undefined,
    dto: {
      companyName?: string;
      lateFeeType?: string;
      lateFeeAmount?: number;
      gracePeriodDays?: number;
      mgmtFeePct?: number;
    },
  ) {
    if (!companyId) {
      throw new ForbiddenException('Verified company context is required');
    }

    const trimmedName = typeof dto.companyName === 'string' ? dto.companyName.trim() : '';
    if (trimmedName) {
      await this.prisma.company.update({
        where: { id: companyId },
        data: { name: trimmedName },
      });
    }

    const normalizedFeeType = dto.lateFeeType
      ? dto.lateFeeType.toUpperCase() === 'FLAT'
        ? 'FIXED'
        : dto.lateFeeType.toUpperCase()
      : undefined;

    const updated = await this.prisma.companySetting.upsert({
      where: { companyId },
      create: {
        companyId,
        lateFeeType: normalizedFeeType || 'PERCENTAGE',
        lateFeeAmount: dto.lateFeeAmount ?? 5.0,
        gracePeriodDays: dto.gracePeriodDays ?? 5,
        mgmtFeePct: dto.mgmtFeePct ?? 8.0,
      },
      update: {
        ...(normalizedFeeType !== undefined ? { lateFeeType: normalizedFeeType } : {}),
        ...(dto.lateFeeAmount !== undefined ? { lateFeeAmount: dto.lateFeeAmount } : {}),
        ...(dto.gracePeriodDays !== undefined ? { gracePeriodDays: dto.gracePeriodDays } : {}),
        ...(dto.mgmtFeePct !== undefined ? { mgmtFeePct: dto.mgmtFeePct } : {}),
      },
    });

    return {
      ...updated,
      ...(trimmedName ? { companyName: trimmedName } : {}),
    };
  }
}
