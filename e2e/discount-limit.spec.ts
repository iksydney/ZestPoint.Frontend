import { expect, test } from '@playwright/test';
import { discountAmountOf, discountBasis, discountExceedsLimit } from '../src/app/core/discount-limit';

/**
 * When a discount needs a supervisor, worked out the way the server works it out (no browser). Money is in whole hundredths on both sides of the comparison, so exactly the limit is within it and one
 * hundredth more is not, whatever the figures (a comparison in floating point can be wrong by a hair at the very limit).
 */
test.describe('discountExceedsLimit', () => {
  test('exactly the limit is within it and one hundredth more is not', () => {
    expect(discountExceedsLimit(1000, 100, 10)).toBe(false);
    expect(discountExceedsLimit(1000, 100.01, 10)).toBe(true);
    expect(discountExceedsLimit(0.7, 0.07, 10)).toBe(false);
    expect(discountExceedsLimit(0.7, 0.08, 10)).toBe(true);
    expect(discountExceedsLimit(33.33, 3.33, 10)).toBe(false);                      // 9.99 percent
    expect(discountExceedsLimit(33.33, 3.34, 10)).toBe(true);                       // 10.02 percent
    expect(discountExceedsLimit(1234567.9, 123456.79, 10)).toBe(false);             // exactly 10 percent
    expect(discountExceedsLimit(1234567.89, 123456.78, 10)).toBe(false);            // a little under
    expect(discountExceedsLimit(1234567.89, 123456.79, 10)).toBe(true);             // 10.0000008 percent: one hundredth too many
  });

  test('no limit, nothing to discount or nothing to take it from asks nobody', () => {
    expect(discountExceedsLimit(1000, 900, 0)).toBe(false);
    expect(discountExceedsLimit(1000, 900, null)).toBe(false);
    expect(discountExceedsLimit(1000, 900, undefined)).toBe(false);
    expect(discountExceedsLimit(1000, 0, 10)).toBe(false);
    expect(discountExceedsLimit(0, 5, 10)).toBe(false);
    expect(discountExceedsLimit(1000, -5, 10)).toBe(false);
  });

  test('a limit that is not a whole percent is compared exactly too', () => {
    expect(discountExceedsLimit(1000, 125, 12.5)).toBe(false);
    expect(discountExceedsLimit(1000, 125.01, 12.5)).toBe(true);
    expect(discountExceedsLimit(200, 100, 50)).toBe(false);
    expect(discountExceedsLimit(200, 100.01, 50)).toBe(true);
  });
});

test.describe('what a discount is taken from', () => {
  const line = (lineTotal: number, status = 'Active', blockDiscount = false) => ({ lineTotal, status, blockDiscount });

  test('only the active lines that allow a discount count, added exactly', () => {
    const order = { lines: [line(0.1), line(0.2), line(500, 'Voided'), line(300, 'Active', true), line(19.99)] } as unknown as Parameters<typeof discountBasis>[0];
    expect(discountBasis(order)).toBe(20.29);
  });

  test('a percentage is worked out in whole hundredths as the server does', () => {
    expect(discountAmountOf(1000, 10)).toBe(100);
    expect(discountAmountOf(33.33, 10)).toBe(3.33);
    expect(discountAmountOf(0.7, 10)).toBe(0.07);
  });
});
