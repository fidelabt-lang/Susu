export type SupportedCurrency = 'ETB' | 'USD' | 'EUR' | 'GBP';
export type FeeType = 'fixed' | 'percentage';

export interface FeeConfig {
  type: FeeType;
  /**
   * When type === 'fixed': integer minor units (e.g. 5000 = 50.00 ETB).
   * When type === 'percentage': integer basis points (e.g. 150 = 1.50%).
   */
  value: number;
}

export interface ContributionBreakdown {
  grossAmountMinor: number;
  platformFeeMinor: number;
  managementFeeMinor: number;
  netGroupFundMinor: number;
}

export interface RefundCalculation {
  totalContributedNetMinor: number;
  totalPayoutReceivedMinor: number;
  eligibleRefundMinor: number;
  penaltyMinor: number;
  netRefundMinor: number;
}

export const CURRENCY_META: Record<
  SupportedCurrency,
  { code: SupportedCurrency; symbol: string; decimals: number; label: string; labelAm: string }
> = {
  ETB: { code: 'ETB', symbol: 'Br', decimals: 2, label: 'Ethiopian Birr', labelAm: 'የኢትዮጵያ ብር' },
  USD: { code: 'USD', symbol: '$', decimals: 2, label: 'US Dollar', labelAm: 'የአሜሪካ ዶላር' },
  EUR: { code: 'EUR', symbol: '€', decimals: 2, label: 'Euro', labelAm: 'ዩሮ' },
  GBP: { code: 'GBP', symbol: '£', decimals: 2, label: 'British Pound', labelAm: 'የብሪታንያ ፓውንድ' },
};

/**
 * Deterministic half-up integer basis-point calculation using BigInt.
 * Prevents IEEE-754 floating point rounding drift on currency amounts.
 */
export function calculateBasisPointsFeeMinor(amountMinor: number, basisPoints: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new Error('Amount in minor units must be a non-negative integer.');
  }
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) {
    throw new Error('Basis points must be an integer between 0 and 10000.');
  }
  const bigAmount = BigInt(amountMinor);
  const bigBps = BigInt(basisPoints);
  const fee = (bigAmount * bigBps + 5000n) / 10000n;
  return Number(fee);
}

export function computeSingleFeeMinor(grossAmountMinor: number, config: FeeConfig): number {
  if (!Number.isInteger(config.value) || config.value < 0) {
    throw new Error('Fee value must be a non-negative integer.');
  }
  if (config.type === 'fixed') {
    return config.value;
  }
  return calculateBasisPointsFeeMinor(grossAmountMinor, config.value);
}

export function computeContributionBreakdown(
  grossAmountMinor: number,
  platformFee: FeeConfig,
  managementFee: FeeConfig,
): ContributionBreakdown {
  if (!Number.isInteger(grossAmountMinor) || grossAmountMinor <= 0) {
    throw new Error('Contribution gross amount must be a positive integer in minor units.');
  }
  const platformFeeMinor = computeSingleFeeMinor(grossAmountMinor, platformFee);
  const managementFeeMinor = computeSingleFeeMinor(grossAmountMinor, managementFee);
  const totalFees = platformFeeMinor + managementFeeMinor;

  if (totalFees >= grossAmountMinor) {
    throw new Error('Combined platform and management fees must be less than gross contribution.');
  }

  return {
    grossAmountMinor,
    platformFeeMinor,
    managementFeeMinor,
    netGroupFundMinor: grossAmountMinor - totalFees,
  };
}

export function computeEligibleRefund(
  totalContributedNetMinor: number,
  totalPayoutReceivedMinor: number,
  penaltyMinor = 0,
): RefundCalculation {
  if (
    !Number.isInteger(totalContributedNetMinor) ||
    !Number.isInteger(totalPayoutReceivedMinor) ||
    !Number.isInteger(penaltyMinor)
  ) {
    throw new Error('Refund inputs must be integer minor units.');
  }
  if (penaltyMinor < 0) {
    throw new Error('Penalty cannot be negative.');
  }

  // If a member already received a payout exceeding their net contributions,
  // they are not eligible for a cash refund (must settle cycle obligation).
  const rawEligible = Math.max(0, totalContributedNetMinor - totalPayoutReceivedMinor);
  const appliedPenalty = Math.min(rawEligible, penaltyMinor);
  const netRefundMinor = Math.max(0, rawEligible - appliedPenalty);

  return {
    totalContributedNetMinor,
    totalPayoutReceivedMinor,
    eligibleRefundMinor: rawEligible,
    penaltyMinor: appliedPenalty,
    netRefundMinor,
  };
}

export function toMinorUnits(majorAmount: number | string): number {
  const str = String(majorAmount).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error('Invalid decimal currency string.');
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  return Number(BigInt(whole) * 100n + BigInt(paddedFrac));
}

export function formatCurrencyMinor(
  amountMinor: number,
  currency: SupportedCurrency | string = 'ETB',
): string {
  const safeMinor = Number.isFinite(amountMinor) ? Math.trunc(amountMinor) : 0;
  const sign = safeMinor < 0 ? '-' : '';
  const abs = Math.abs(safeMinor);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const cents = String(abs % 100).padStart(2, '0');
  const code = (currency in CURRENCY_META ? currency : 'ETB') as SupportedCurrency;
  if (code === 'ETB') {
    return `${sign}${whole}.${cents} ETB`;
  }
  return `${sign}${CURRENCY_META[code].symbol}${whole}.${cents}`;
}
