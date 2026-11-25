/**
 * The price that reaches a food cost target, worked out the way the server works it out (`FoodCostService`: `cost / (target / 100)` in decimals, times the tax
 * factor, `Math.Round(x, 2)`). It exists so that the figure the Food cost screen shows while a person types is the figure the server gives after saving.
 *
 * The two used to differ by a cent in the rare case that the exact answer lies half way between two cents: the page rounded half up, the server rounds half to
 * even (C# decimal `Math.Round` default: 0.225 becomes 0.22, 0.175 becomes 0.18), and floating point could not tell 0.225 from 0.22499999999999998 either (FND-169).
 * Here the sum is done on whole numbers (BigInt) from the figures the server sends, which have at most six decimal places (cost four, target and tax factor fewer),
 * so a half way answer is recognised exactly and goes to the even cent. Pure: no Angular, no browser.
 */

/** Figures with up to six decimal places become whole numbers of millionths: exact for what the server sends (money has four places at most). */
const MILLIONTHS = 1_000_000;
const fixed = (n: number): bigint => BigInt(Math.round(n * MILLIONTHS));

/** `numerator / denominator` rounded to a whole number, a tie going to the even one (banker's rounding), for positive figures. */
function divideHalfToEven(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const twiceRemainder = (numerator % denominator) * 2n;
  if (twiceRemainder > denominator) return quotient + 1n;
  if (twiceRemainder < denominator) return quotient;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

/**
 * The selling price, in the currency's own units to two decimals, at which `cost` is `targetPercent` of the price without tax; `taxFactor` is 1 for a price
 * without tax in it and 1 + rate / 100 for a price with the tax included. NaN when there is nothing to work from (no cost, no target).
 */
export function priceForTarget(cost: number, targetPercent: number, taxFactor: number): number {
  if (!Number.isFinite(cost) || !Number.isFinite(targetPercent) || !Number.isFinite(taxFactor) || cost <= 0 || targetPercent <= 0 || taxFactor <= 0) return Number.NaN;
  // price = cost / (target / 100) * factor; in cents: cost * factor * 10^4 / target. With every figure in millionths that is (C * F) / (T * 100).
  const cents = divideHalfToEven(fixed(cost) * fixed(taxFactor), fixed(targetPercent) * 100n);
  return Number(cents) / 100;
}
