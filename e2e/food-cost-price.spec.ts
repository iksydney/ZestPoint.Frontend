import { expect, test } from '@playwright/test';
import { priceForTarget } from '../src/app/core/food-cost-price';

/**
 * The price for a food cost target, as pure arithmetic (FND-169): the Food cost screen shows this figure while a person types, and it must be the figure the
 * server gives after saving. The server works in decimals and rounds with `Math.Round(x, 2)`, which sends a figure that falls exactly half way between two
 * cents to the EVEN cent (0.225 to 0.22, 0.175 to 0.18). The page used to round half up in floating point (0.225 to 0.23). Each row is a sum whose exact answer
 * is worked by hand below, so the table does not depend on the code it checks.
 */

// cost, target %, tax factor, expected price
const CASES: readonly (readonly [number, number, number, number])[] = [
  // Exactly half way: the even cent.
  [0.09, 40, 1, 0.22],        // 0.09 / 0.40 = 0.225
  [0.07, 40, 1, 0.18],        // 0.175
  [0.11, 40, 1, 0.28],        // 0.275
  [0.13, 40, 1, 0.32],        // 0.325
  [1.2, 40, 1.075, 3.22],     // 3.00 * 1.075 = 3.225: with tax put back
  [0.45, 40, 1, 1.12],        // 1.125
  [0.2, 80, 1, 0.25],         // 0.25, not a tie at all
  // Not half way: the nearer cent, as ever.
  [20, 30, 1, 66.67],         // 66.666...
  [20, 30, 1.1, 73.33],       // 73.333...
  [50, 30, 1, 166.67],
  [60, 30, 1, 200],
  [1.2345, 25, 1, 4.94],      // 4.938
  [0.0001, 30, 1, 0],         // a price under half a cent is 0.00, as the server's would be
  [100, 50, 1.2, 240]
];

test.describe('The price for a food cost target (pure checks, no browser)', () => {
  for (const [cost, target, factor, expected] of CASES) {
    test(`cost ${cost} at ${target}% with tax factor ${factor} is ${expected}`, () => {
      expect(priceForTarget(cost, target, factor)).toBe(expected);
    });
  }

  test('nothing to work from gives no figure', () => {
    for (const bad of [[0, 30, 1], [-1, 30, 1], [10, 0, 1], [10, 30, 0], [Number.NaN, 30, 1], [10, Number.NaN, 1], [10, 30, Number.POSITIVE_INFINITY]] as const) {
      expect(Number.isNaN(priceForTarget(bad[0], bad[1], bad[2])), `cost ${bad[0]}, target ${bad[1]}, factor ${bad[2]}`).toBe(true);
    }
  });
});
