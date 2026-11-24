import { ORDER_TAKING_PERMISSIONS, OWN_SHIFT_PERMISSIONS } from './models/rbac.model';

/**
 * The shift rights of a role that takes orders (pure, no Angular). The Point of Sale holds anyone who sells or takes orders at "Start your shift"
 * (owner's rule, 2026-11-24), so a role that can take orders must also hold the person's own-shift rights or its people are stopped there with
 * "You need the right to start a shift before you can sell". The role editor uses these to say so and to tick the rights; it is guidance only,
 * the server stays the authority on what a role may hold.
 */

/** The role can create orders or take a payment. */
export const takesOrders = (permissions: readonly string[]): boolean => ORDER_TAKING_PERMISSIONS.some((k) => permissions.includes(k));

/** The own-shift rights the role does not hold (never `pos.day.review`, which is a supervisor's right over everybody's shifts). */
export const missingShiftRights = (permissions: readonly string[]): string[] => OWN_SHIFT_PERMISSIONS.filter((k) => !permissions.includes(k));

/**
 * What the role holds after a change made by hand. When the change is the one that makes the role take orders (it did not before and does now), the
 * own-shift rights it lacks are added as well, as many as `canGrant` allows (the person editing can only grant what they hold themselves); `added`
 * names them. Any other change is returned as it is: a role that already takes orders keeps whatever shift rights its manager chose, so a right they
 * unticked stays unticked, and unticking the order rights does not take the shift rights away.
 *
 * It looks at the whole before and after, not at one checkbox, so a group tick or a select-all that includes an order right is covered by the same call.
 */
export function afterEdit(before: readonly string[], after: readonly string[], canGrant: (key: string) => boolean): { permissions: string[]; added: string[] } {
  if (takesOrders(before) || !takesOrders(after)) return { permissions: [...after], added: [] };
  const added = missingShiftRights(after).filter(canGrant);
  return { permissions: [...after, ...added], added };
}
