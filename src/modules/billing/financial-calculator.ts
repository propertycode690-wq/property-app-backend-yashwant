import { PaymentMethod } from '@prisma/client';

/**
 * Converts a dollar amount (number or string) to integer cents to avoid
 * JavaScript IEEE-754 floating-point rounding drift.
 */
export function toCents(amount: number | string): number {
  const numeric = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(numeric)) {
    throw new Error(`Invalid monetary amount: ${amount}`);
  }
  return Math.round(numeric * 100);
}

/**
 * Converts integer cents back to a 2-decimal dollar number.
 */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export interface LateFeePolicy {
  lateFeeType: string; // 'FLAT' | 'PERCENTAGE'
  lateFeeAmount: number;
  gracePeriodDays: number;
}

export interface LateFeeResult {
  isOverdue: boolean;
  daysPastDue: number;
  feeAmount: number;
}

/**
 * Calculates late fee based on CompanySetting policy in integer cents.
 */
export function calculateLateFee(
  baseRentAmount: number,
  dueDate: Date,
  asOfDate: Date,
  policy: LateFeePolicy,
): LateFeeResult {
  const msPerDay = 1000 * 60 * 60 * 24;
  const dueUtc = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const asOfUtc = Date.UTC(asOfDate.getUTCFullYear(), asOfDate.getUTCMonth(), asOfDate.getUTCDate());
  const daysPastDue = Math.floor((asOfUtc - dueUtc) / msPerDay);

  if (daysPastDue <= policy.gracePeriodDays) {
    return { isOverdue: false, daysPastDue: Math.max(0, daysPastDue), feeAmount: 0 };
  }

  const rentCents = toCents(baseRentAmount);
  const feeType = (policy.lateFeeType || '').toUpperCase();
  const feeCents =
    feeType === 'FLAT' || feeType === 'FIXED'
      ? toCents(policy.lateFeeAmount)
      : Math.round((rentCents * toCents(policy.lateFeeAmount)) / 10000);

  return {
    isOverdue: true,
    daysPastDue,
    feeAmount: fromCents(Math.max(0, feeCents)),
  };
}

/**
 * Calculates payment gateway convenience fee in integer cents.
 */
export function calculateConvenienceFee(amount: number, method: PaymentMethod): number {
  const amountCents = toCents(amount);
  if (amountCents <= 0) return 0;

  if (method === PaymentMethod.CREDIT_CARD) {
    // 2.9% credit card processing fee
    return fromCents(Math.round((amountCents * 290) / 10000));
  }

  return 0;
}

/**
 * Applies a payment to a balance in integer cents without silently discarding overpayments.
 */
export function calculatePaymentAllocation(
  currentBalance: number,
  paymentAmount: number,
): { appliedToBalance: number; nextBalance: number; creditBalance: number } {
  const balanceCents = Math.max(0, toCents(currentBalance));
  const paymentCents = Math.max(0, toCents(paymentAmount));

  const appliedCents = Math.min(balanceCents, paymentCents);
  const nextBalanceCents = balanceCents - appliedCents;
  const creditCents = Math.max(0, paymentCents - balanceCents);

  return {
    appliedToBalance: fromCents(appliedCents),
    nextBalance: fromCents(nextBalanceCents),
    creditBalance: fromCents(creditCents),
  };
}

/**
 * Calculates Owner net payout using actual expenses and configured management fee %
 * (replaces hardcoded 12% frontend estimate).
 */
export function calculateOwnerStatement(
  grossCollected: number,
  actualExpenses: number,
  mgmtFeePct: number,
): {
  grossCollected: number;
  actualExpenses: number;
  mgmtFeePct: number;
  mgmtFee: number;
  netPayout: number;
} {
  const grossCents = toCents(grossCollected);
  const expensesCents = toCents(actualExpenses);
  const mgmtFeeCents = Math.round((grossCents * toCents(mgmtFeePct)) / 10000);
  const netCents = grossCents - expensesCents - mgmtFeeCents;

  return {
    grossCollected: fromCents(grossCents),
    actualExpenses: fromCents(expensesCents),
    mgmtFeePct,
    mgmtFee: fromCents(mgmtFeeCents),
    netPayout: fromCents(netCents),
  };
}

/**
 * Calculates move-out security deposit refund or tenant deficit due.
 */
export function calculateMoveOutSettlement(
  securityDeposit: number,
  damagesAmount: number,
  unpaidRent: number,
): { refundToTenant: number; tenantDeficitDue: number } {
  const depositCents = toCents(securityDeposit);
  const deductionsCents = toCents(damagesAmount) + toCents(unpaidRent);
  const diffCents = depositCents - deductionsCents;

  return {
    refundToTenant: diffCents > 0 ? fromCents(diffCents) : 0,
    tenantDeficitDue: diffCents < 0 ? fromCents(Math.abs(diffCents)) : 0,
  };
}
