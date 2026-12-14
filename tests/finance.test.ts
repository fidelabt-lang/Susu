import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateBasisPointsFeeMinor,
  computeContributionBreakdown,
  computeEligibleRefund,
  formatCurrencyMinor,
  toMinorUnits,
} from '../src/lib/finance.ts';

test('integer basis-point math prevents floating point drift', () => {
  // 1.50% of 500,000 santim (5,000.00 ETB) = 7,500 santim (75.00 ETB)
  assert.equal(calculateBasisPointsFeeMinor(500000, 150), 7500);
  // 0.33% of 1000 minor units = 3.3 -> rounds half-up to 3
  assert.equal(calculateBasisPointsFeeMinor(1000, 33), 3);
  // 0.35% of 1000 minor units = 3.5 -> rounds half-up to 4
  assert.equal(calculateBasisPointsFeeMinor(1000, 35), 4);
  // Classic IEEE-754 hazard: 19.99 * 100 = 1999 minor units, 150 bps = 29.985 -> 30
  assert.equal(calculateBasisPointsFeeMinor(1999, 150), 30);
});

test('contribution breakdown supports fixed and percentage fees cleanly', () => {
  const breakdown = computeContributionBreakdown(
    500000, // 5,000.00 ETB
    { type: 'percentage', value: 150 }, // 1.5% = 75.00 ETB (7500)
    { type: 'fixed', value: 5000 }, // 50.00 ETB (5000)
  );
  assert.equal(breakdown.grossAmountMinor, 500000);
  assert.equal(breakdown.platformFeeMinor, 7500);
  assert.equal(breakdown.managementFeeMinor, 5000);
  assert.equal(breakdown.netGroupFundMinor, 487500);
  assert.equal(
    breakdown.platformFeeMinor + breakdown.managementFeeMinor + breakdown.netGroupFundMinor,
    breakdown.grossAmountMinor,
  );
});

test('rejects fees that exceed or equal gross contribution', () => {
  assert.throws(() =>
    computeContributionBreakdown(
      1000,
      { type: 'fixed', value: 600 },
      { type: 'fixed', value: 400 },
    ),
  );
});

test('refund calculation protects group pool when member already won payout', () => {
  // Contributed 20,000 minor net, never won, 500 penalty -> 19,500 refund
  const unwithdrawn = computeEligibleRefund(20000, 0, 500);
  assert.equal(unwithdrawn.eligibleRefundMinor, 20000);
  assert.equal(unwithdrawn.netRefundMinor, 19500);

  // Contributed 20,000 minor net, already received 100,000 payout -> 0 eligible refund
  const alreadyWon = computeEligibleRefund(20000, 100000, 500);
  assert.equal(alreadyWon.eligibleRefundMinor, 0);
  assert.equal(alreadyWon.netRefundMinor, 0);
});

test('currency conversion and formatting handle ETB and international currencies', () => {
  assert.equal(toMinorUnits('5000.25'), 500025);
  assert.equal(formatCurrencyMinor(500025, 'ETB'), '5,000.25 ETB');
  assert.equal(formatCurrencyMinor(25000, 'USD'), '$250.00');
  assert.equal(formatCurrencyMinor(12345, 'EUR'), '€123.45');
});
