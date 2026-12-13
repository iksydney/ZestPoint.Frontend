import type { OrderDto } from './models/ops.model';
import { percentOf2, sum2 } from './offline/order-calc';

/**
 * When a discount needs somebody's approval, worked out the way the server works it out (OrderService.SetDiscountAsync), so the till can ask for the approver's details BEFORE it sends the
 * discount: above the company's limit (a percentage of what the discount applies to; 0 or nothing means no limit) a person who does not hold the approve right needs a supervisor, who types
 * their own details for this discount. The server stays the judge: a discount the till thought was under the limit and the server finds over it is refused there, with the same sentence.
 */

/** What a discount on the whole bill is taken from: the active lines that allow a discount, as they now stand (the server's own basis). */
export function discountBasis(order: Pick<OrderDto, 'lines'>): number {
  return sum2(...order.lines.filter((l) => l.status === 'Active' && !l.blockDiscount).map((l) => l.lineTotal));
}

/** The amount a typed percentage comes to on this basis, rounded as the server rounds it. */
export function discountAmountOf(basis: number, percent: number): number {
  return percentOf2(basis, percent);
}

/**
 * True when `amount` is MORE than `limit` percent of `basis` (exactly the limit is not). Whole hundredths on both sides, so no fraction is lost: amount x 100 / basis > limit, as
 * amount x 10,000 > limit x 100 x basis (all in hundredths).
 */
export function discountExceedsLimit(basis: number, amount: number, limit: number | null | undefined): boolean {
  if (!limit || !(limit > 0) || !(amount > 0) || !(basis > 0)) return false;
  const hundredths = (x: number): bigint => BigInt(Math.round(x * 100));
  return hundredths(amount) * 10000n > hundredths(limit) * hundredths(basis);
}
