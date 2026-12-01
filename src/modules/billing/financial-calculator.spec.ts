import { PaymentMethod } from '@prisma/client';
import {
  calculateConvenienceFee,
  calculateLateFee,
  calculateMoveOutSettlement,
  calculateOwnerStatement,
  calculatePaymentAllocation,
  fromCents,
  toCents,
} from './financial-calculator';

describe('FinancialCalculator (Integer-Cents Arithmetic)', () => {
  it('avoids floating-point drift when converting dollars and cents', () => {
    const sum = fromCents(toCents(0.1) + toCents(0.2));
    expect(sum).toBe(0.3);

    const diff = fromCents(toCents(1200.55) - toCents(200.15));
    expect(diff).toBe(1000.4);
  });

  it('applies grace period and calculates FLAT or PERCENTAGE late fees', () => {
    const due = new Date('2026-11-01T00:00:00Z');
    const withinGrace = new Date('2026-11-06T00:00:00Z'); // 5 days
    const pastGrace = new Date('2026-11-07T00:00:00Z'); // 6 days

    expect(
      calculateLateFee(1850, due, withinGrace, {
        lateFeeType: 'FLAT',
        lateFeeAmount: 50,
        gracePeriodDays: 5,
      }),
    ).toEqual({ isOverdue: false, daysPastDue: 5, feeAmount: 0 });

    expect(
      calculateLateFee(1850, due, pastGrace, {
        lateFeeType: 'FLAT',
        lateFeeAmount: 50,
        gracePeriodDays: 5,
      }),
    ).toEqual({ isOverdue: true, daysPastDue: 6, feeAmount: 50 });

    expect(
      calculateLateFee(1850, due, pastGrace, {
        lateFeeType: 'PERCENTAGE',
        lateFeeAmount: 5,
        gracePeriodDays: 5,
      }),
    ).toEqual({ isOverdue: true, daysPastDue: 6, feeAmount: 92.5 });
  });

  it('computes credit card convenience fee (2.9%) and $0 for ACH', () => {
    expect(calculateConvenienceFee(1000, PaymentMethod.ACH_BANK_TRANSFER)).toBe(0);
    expect(calculateConvenienceFee(1000, PaymentMethod.CREDIT_CARD)).toBe(29);
  });

  it('tracks overpayments as tenant credit instead of discarding', () => {
    expect(calculatePaymentAllocation(1200, 1500)).toEqual({
      appliedToBalance: 1200,
      nextBalance: 0,
      creditBalance: 300,
    });
  });

  it('computes owner payout using actual expenses and management fee %', () => {
    expect(calculateOwnerStatement(10000, 450.25, 8)).toEqual({
      grossCollected: 10000,
      actualExpenses: 450.25,
      mgmtFeePct: 8,
      mgmtFee: 800,
      netPayout: 8749.75,
    });
  });

  it('computes move-out deposit refund or tenant deficit due', () => {
    expect(calculateMoveOutSettlement(1500, 300, 0)).toEqual({
      refundToTenant: 1200,
      tenantDeficitDue: 0,
    });
    expect(calculateMoveOutSettlement(1500, 1200, 600)).toEqual({
      refundToTenant: 0,
      tenantDeficitDue: 300,
    });
  });
});
